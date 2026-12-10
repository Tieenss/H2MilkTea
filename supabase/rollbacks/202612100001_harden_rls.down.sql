-- ============================================================================
-- Rollback: 202612100001_harden_rls.down.sql
-- Cảnh báo: Chỉ sử dụng khi cần khẩn cấp khôi phục trạng thái trước migration 202612100001.
-- ============================================================================

-- 1. Khôi phục quyền execute pos_pay_order
grant execute on function public.pos_pay_order(jsonb) to authenticated;
grant execute on function public.pos_pay_order(jsonb) to service_role;

-- 2. Khôi phục policy cũ cho pos_orders & pos_cart_drafts
drop policy if exists "staff can read pos orders" on public.pos_orders;
create policy "staff can read pos orders" on public.pos_orders
  for select to authenticated using (auth.uid() is not null);

drop policy if exists "staff can update pos orders" on public.pos_orders;
create policy "staff can update pos orders" on public.pos_orders
  for update to authenticated using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "staff can read cart drafts" on public.pos_cart_drafts;
create policy "staff can read cart drafts" on public.pos_cart_drafts
  for select to authenticated using (auth.uid() is not null);

drop policy if exists "staff can write cart drafts" on public.pos_cart_drafts;
create policy "staff can write cart drafts" on public.pos_cart_drafts
  for insert to authenticated with check (auth.uid() is not null);

drop policy if exists "staff can update cart drafts" on public.pos_cart_drafts;
create policy "staff can update cart drafts" on public.pos_cart_drafts
  for update to authenticated using (auth.uid() is not null) with check (auth.uid() is not null);

-- 3. Khôi phục policy trên 8 bảng nghiệp vụ
drop policy if exists "rbac select HOADON" on public."HOADON";
drop policy if exists "rbac admin manage HOADON" on public."HOADON";
create policy "authenticated all HOADON" on public."HOADON" for all to authenticated using (true) with check (true);

drop policy if exists "rbac select HOADONDETAIL" on public."HOADONDETAIL";
drop policy if exists "rbac admin manage HOADONDETAIL" on public."HOADONDETAIL";
create policy "authenticated all HOADONDETAIL" on public."HOADONDETAIL" for all to authenticated using (true) with check (true);

drop policy if exists "rbac select KHACHHANG" on public."KHACHHANG";
drop policy if exists "rbac admin manage KHACHHANG" on public."KHACHHANG";
create policy "authenticated all KHACHHANG" on public."KHACHHANG" for all to authenticated using (true) with check (true);

drop policy if exists "rbac select NGUYENLIEU" on public."NGUYENLIEU";
drop policy if exists "rbac manage NGUYENLIEU" on public."NGUYENLIEU";
create policy "authenticated all NGUYENLIEU" on public."NGUYENLIEU" for all to authenticated using (true) with check (true);

drop policy if exists "rbac select CAUHINH" on public."CAUHINH";
drop policy if exists "rbac manage CAUHINH" on public."CAUHINH";
create policy "authenticated all CAUHINH" on public."CAUHINH" for all to authenticated using (true) with check (true);

drop policy if exists "rbac manage KIEMKEKHO" on public."KIEMKEKHO";
create policy "authenticated all KIEMKEKHO" on public."KIEMKEKHO" for all to authenticated using (true) with check (true);

drop policy if exists "rbac manage NHACUNGCAP" on public."NHACUNGCAP";
create policy "authenticated all NHACUNGCAP" on public."NHACUNGCAP" for all to authenticated using (true) with check (true);

drop policy if exists "rbac manage NHAPXUATKHO" on public."NHAPXUATKHO";
create policy "authenticated all NHAPXUATKHO" on public."NHAPXUATKHO" for all to authenticated using (true) with check (true);

-- 4. Khôi phục app_settings & DSNV
drop policy if exists "admin read app settings" on public.app_settings;
drop policy if exists "admin write app settings" on public.app_settings;
create policy "authenticated users can read app settings" on public.app_settings
  for select to authenticated using (auth.uid() is not null);

drop policy if exists "staff read own or admin read all DSNV" on public."DSNV";
drop policy if exists "admin manage DSNV" on public."DSNV";
create policy "authenticated read DSNV" on public."DSNV" for select to authenticated using (true);
grant select ("password"), update ("password"), insert ("password") on public."DSNV" to authenticated;

-- 5. Gỡ bỏ các hàm helper và bảng mới
drop function if exists public.is_cashier_or_higher();
drop function if exists public.is_active_staff();
drop function if exists public.is_admin_or_manager();
drop function if exists public.current_staff_role();

drop index if exists public.hoadon_sepay_tx_id_uidx;
alter table public."HOADON" drop column if exists sepay_tx_id;
drop table if exists public.sepay_processed_transactions;
drop table if exists public.auth_otp_codes;
