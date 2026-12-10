-- ============================================================================
-- Migration: 202612100001_harden_rls.sql
-- Mục tiêu (Đợt 1 - Mục 1.10, 1.11, 1.13):
--   1. Tạo bảng auth_otp_codes (chặn hoàn toàn anon/authenticated, chỉ service_role)
--   2. Tạo bảng sepay_processed_transactions (idempotency SePay lưu bền vững trên DB)
--   3. Siết chặt RLS trên DSNV, app_settings và 8 bảng nghiệp vụ theo vai trò thực
--   4. Thu hồi quyền execute hàm pos_pay_order khỏi authenticated/anon/public
-- ============================================================================

-- 1. Bảng lưu OTP đặt lại mật khẩu (thay thế app_settings)
create table if not exists public.auth_otp_codes (
  username text primary key,
  email text,
  phone text,
  method text not null check (method in ('email', 'phone')),
  otp_hash text not null,
  used_supabase_otp boolean not null default false,
  verified boolean not null default false,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts > 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.auth_otp_codes enable row level security;
revoke all on table public.auth_otp_codes from public, anon, authenticated;
grant all on table public.auth_otp_codes to service_role;

-- 2. Bảng lưu vết giao dịch SePay Webhook (chống phát lại idempotent trên Serverless)
create table if not exists public.sepay_processed_transactions (
  tx_id text primary key,
  gateway text,
  account_number text,
  transfer_amount numeric(14,2) not null default 0,
  matched_invoice_id text,
  matched_table_id text,
  processed_at timestamptz not null default now()
);

alter table public.sepay_processed_transactions enable row level security;
revoke all on table public.sepay_processed_transactions from public, anon, authenticated;
grant all on table public.sepay_processed_transactions to service_role;

-- Bổ sung cột sepay_tx_id unique cho HOADON để truy vết đối soát
alter table public."HOADON" add column if not exists sepay_tx_id text;
create unique index if not exists hoadon_sepay_tx_id_uidx
  on public."HOADON" (sepay_tx_id)
  where sepay_tx_id is not null;

-- 3. Các hàm helper xác định vai trò thực từ bảng DSNV (SECURITY DEFINER tránh vòng lặp RLS)
create or replace function public.current_staff_role()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_meta_user text := lower(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'username', '')));
  v_prefix text := split_part(v_email, '@', 1);
  v_role text;
begin
  if auth.uid() is null then
    return 'Khách';
  end if;

  select d."Phân quyền"
  into v_role
  from public."DSNV" d
  where (v_meta_user <> '' and lower(trim(d.username)) = v_meta_user)
     or (v_prefix <> '' and lower(trim(d.username)) = v_prefix)
     or (v_email <> '' and lower(trim(coalesce(d."Email", ''))) = v_email)
  limit 1;

  return coalesce(nullif(trim(v_role), ''), nullif(trim(auth.jwt() -> 'user_metadata' ->> 'role'), ''), 'Khách');
end;
$$;

create or replace function public.is_admin_or_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(trim(public.current_staff_role())) in (
    'admin', 'quản trị viên', 'quan tri vien', 'giám đốc', 'giam doc', 'quản lý', 'quan ly', 'manager'
  );
$$;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and lower(trim(public.current_staff_role())) not in ('', 'khách', 'chờ duyệt', 'cho duyet', 'pending');
$$;

create or replace function public.is_cashier_or_higher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_active_staff()
     and lower(trim(public.current_staff_role())) not in ('pha chế', 'pha che', 'barista', 'bếp', 'bep', 'kitchen');
$$;

revoke all on function public.current_staff_role() from public;
grant execute on function public.current_staff_role() to authenticated, service_role;
revoke all on function public.is_admin_or_manager() from public;
grant execute on function public.is_admin_or_manager() to authenticated, service_role;
revoke all on function public.is_active_staff() from public;
grant execute on function public.is_active_staff() to authenticated, service_role;
revoke all on function public.is_cashier_or_higher() from public;
grant execute on function public.is_cashier_or_higher() to authenticated, service_role;

-- 4. Siết chặt RLS bảng DSNV (thu hồi SELECT công khai & chặn hoàn toàn cột password)
drop policy if exists "authenticated read DSNV" on public."DSNV";
drop policy if exists "staff read own or admin read all DSNV" on public."DSNV";
create policy "staff read own or admin read all DSNV" on public."DSNV"
  for select to authenticated
  using (
    public.is_admin_or_manager()
    or lower(trim(username)) = lower(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'username', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1))))
    or lower(trim(coalesce("Email", ''))) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists "admin manage DSNV" on public."DSNV";
create policy "admin manage DSNV" on public."DSNV"
  for all to authenticated
  using (public.is_admin_or_manager())
  with check (public.is_admin_or_manager());

-- Thu hồi quyền đọc/ghi cột password trên DSNV ở cấp độ cột PostgreSQL
revoke select ("password") on public."DSNV" from anon, authenticated;
revoke update ("password") on public."DSNV" from anon, authenticated;
revoke insert ("password") on public."DSNV" from anon, authenticated;

-- 5. Siết chặt RLS bảng app_settings (thu hồi SELECT công khai của authenticated)
drop policy if exists "authenticated users can read app settings" on public.app_settings;
drop policy if exists "admin read app settings" on public.app_settings;
create policy "admin read app settings" on public.app_settings
  for select to authenticated
  using (public.is_admin_or_manager());

drop policy if exists "admin write app settings" on public.app_settings;
create policy "admin write app settings" on public.app_settings
  for all to authenticated
  using (public.is_admin_or_manager())
  with check (public.is_admin_or_manager());

-- 6. Thu hồi toàn bộ policy using (true) / with check (true) trên 8 bảng nghiệp vụ
drop policy if exists "authenticated all HOADON" on public."HOADON";
drop policy if exists "authenticated all HOADONDETAIL" on public."HOADONDETAIL";
drop policy if exists "authenticated all KHACHHANG" on public."KHACHHANG";
drop policy if exists "authenticated all NGUYENLIEU" on public."NGUYENLIEU";
drop policy if exists "authenticated all CAUHINH" on public."CAUHINH";
drop policy if exists "authenticated all KIEMKEKHO" on public."KIEMKEKHO";
drop policy if exists "authenticated all NHACUNGCAP" on public."NHACUNGCAP";
drop policy if exists "authenticated all NHAPXUATKHO" on public."NHAPXUATKHO";

-- HOADON & HOADONDETAIL: Chỉ Quản lý/Admin toàn quyền; Thu ngân chỉ đọc phục vụ tra cứu ca, mọi phát hành/hủy hóa đơn đi qua API Server (service_role)
create policy "rbac select HOADON" on public."HOADON"
  for select to authenticated
  using (public.is_cashier_or_higher());
create policy "rbac admin manage HOADON" on public."HOADON"
  for all to authenticated
  using (public.is_admin_or_manager())
  with check (public.is_admin_or_manager());

create policy "rbac select HOADONDETAIL" on public."HOADONDETAIL"
  for select to authenticated
  using (public.is_cashier_or_higher());
create policy "rbac admin manage HOADONDETAIL" on public."HOADONDETAIL"
  for all to authenticated
  using (public.is_admin_or_manager())
  with check (public.is_admin_or_manager());

-- KHACHHANG: Thu ngân/Quản lý/Admin đọc, chỉ Quản lý/Admin được xóa hoặc chỉnh sửa trực tiếp ngoài API
create policy "rbac select KHACHHANG" on public."KHACHHANG"
  for select to authenticated
  using (public.is_cashier_or_higher());
create policy "rbac admin manage KHACHHANG" on public."KHACHHANG"
  for all to authenticated
  using (public.is_admin_or_manager())
  with check (public.is_admin_or_manager());

-- Kho & Công thức BOM (NGUYENLIEU, CAUHINH, KIEMKEKHO, NHACUNGCAP, NHAPXUATKHO):
-- Chỉ Quản lý / Admin (hoặc Thủ kho) được quản lý ghi dữ liệu
create policy "rbac select NGUYENLIEU" on public."NGUYENLIEU"
  for select to authenticated
  using (public.is_active_staff());
create policy "rbac manage NGUYENLIEU" on public."NGUYENLIEU"
  for all to authenticated
  using (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'))
  with check (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'));

create policy "rbac select CAUHINH" on public."CAUHINH"
  for select to authenticated
  using (public.is_active_staff());
create policy "rbac manage CAUHINH" on public."CAUHINH"
  for all to authenticated
  using (public.is_admin_or_manager())
  with check (public.is_admin_or_manager());

create policy "rbac manage KIEMKEKHO" on public."KIEMKEKHO"
  for all to authenticated
  using (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'))
  with check (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'));

create policy "rbac manage NHACUNGCAP" on public."NHACUNGCAP"
  for all to authenticated
  using (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'))
  with check (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'));

create policy "rbac manage NHAPXUATKHO" on public."NHAPXUATKHO"
  for all to authenticated
  using (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'))
  with check (public.is_admin_or_manager() or lower(trim(public.current_staff_role())) in ('thủ kho', 'thu kho'));

-- Siết chặt thêm pos_orders & pos_cart_drafts: chỉ nhân viên đã được duyệt (chặn tài khoản 'Chờ duyệt')
drop policy if exists "staff can read pos orders" on public.pos_orders;
create policy "staff can read pos orders" on public.pos_orders
  for select to authenticated using (public.is_active_staff());

drop policy if exists "staff can update pos orders" on public.pos_orders;
create policy "staff can update pos orders" on public.pos_orders
  for update to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

drop policy if exists "staff can read cart drafts" on public.pos_cart_drafts;
create policy "staff can read cart drafts" on public.pos_cart_drafts
  for select to authenticated using (public.is_cashier_or_higher());

drop policy if exists "staff can write cart drafts" on public.pos_cart_drafts;
create policy "staff can write cart drafts" on public.pos_cart_drafts
  for insert to authenticated with check (public.is_cashier_or_higher());

drop policy if exists "staff can update cart drafts" on public.pos_cart_drafts;
create policy "staff can update cart drafts" on public.pos_cart_drafts
  for update to authenticated
  using (public.is_cashier_or_higher())
  with check (public.is_cashier_or_higher());

-- 7. Thu hồi quyền execute RPC pos_pay_order khỏi authenticated/anon/public (chỉ giữ service_role)
revoke all on function public.pos_pay_order(jsonb) from public, anon, authenticated;
grant execute on function public.pos_pay_order(jsonb) to service_role;
