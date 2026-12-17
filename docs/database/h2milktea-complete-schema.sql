-- ============================================================================
-- H2 MILKTEA POS & MANAGEMENT SYSTEM — COMPLETE POSTGRESQL SCHEMA (19 TABLES)
-- Nguồn trích xuất: Supabase PostgreSQL Schema `public` (Project: qhvgvoisewsssoouuinq)
-- Ngày xuất: 2026-12-17 | Phục vụ Báo cáo Thực tập & Đồ án Tốt nghiệp
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SEQUENCE IF NOT EXISTS public."KHO_LEDGER_id_seq";

-- ----------------------------------------------------------------------------
-- 1. BẢNG DỮ LIỆU (19 TABLES)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public."DSNV" (
  "_RowNumber" text,
  username text NOT NULL,
  password text,
  "Họ và Tên" text NOT NULL,
  "Chức vụ" text,
  "Phòng" text,
  "Phân quyền" text DEFAULT 'Nhân viên'::text,
  "Email" text,
  "Image" text,
  "Quyền View" text,
  "Số điện thoại" text,
  "Địa chỉ" text,
  "Ngày sinh" text,
  "Ngày vào làm" text,
  "Ghi chú" text,
  CONSTRAINT "DSNV_pkey" PRIMARY KEY (username)
);

CREATE TABLE IF NOT EXISTS public."DSBAN" (
  "_RowNumber" text,
  "IDBAN" text NOT NULL,
  "Tên bàn" text NOT NULL,
  "Khu vực" text,
  "Sức chứa tối đa" numeric DEFAULT 4,
  "Trạng thái" text DEFAULT 'Trống'::text,
  "Lịch sử  bàn" jsonb,
  "Lịch sử bàn" text,
  CONSTRAINT "DSBAN_pkey" PRIMARY KEY ("IDBAN")
);

CREATE TABLE IF NOT EXISTS public."DMHH" (
  "_RowNumber" text,
  "IDSP" text NOT NULL,
  "Tên sản phẩm" text NOT NULL,
  "Hình ảnh" text,
  "Loại sản phẩm" text,
  "Đơn vị tính" text,
  "Giá vốn" numeric,
  "Đơn giá" numeric DEFAULT 0 NOT NULL,
  "Mô tả" text,
  "Trạng thái" text DEFAULT 'Hoạt động'::text,
  "Lịch sử bán" jsonb,
  CONSTRAINT "DMHH_pkey" PRIMARY KEY ("IDSP")
);

CREATE TABLE IF NOT EXISTS public."KHACHHANG" (
  "_RowNumber" text,
  "IDKHACHHANG" text NOT NULL,
  "Tên khách hàng" text NOT NULL,
  "Số điện thoại" text,
  "Email" text,
  "Địa chỉ" text,
  "Ngày sinh" text,
  "Giới tính" text,
  "Loại khách hàng" text DEFAULT 'Thường'::text,
  "Điểm tích lũy" numeric DEFAULT 0,
  "Tổng chi tiêu" numeric DEFAULT 0,
  "Lần mua cuối" text,
  "Ghi chú" text,
  "Trạng thái" text DEFAULT 'Hoạt động'::text,
  "Ngày tạo" text,
  "Ngày cập nhật" text,
  "Hóa đơn liên quan" jsonb,
  "Ưu đãi hiện tại" jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  "Công nợ" numeric DEFAULT 0 NOT NULL,
  "Lịch sử mua hàng" text,
  CONSTRAINT "KHACHHANG_pkey" PRIMARY KEY ("IDKHACHHANG")
);

CREATE TABLE IF NOT EXISTS public."NHACUNGCAP" (
  "IDNhaCungCap" text NOT NULL,
  "TenNhaCungCap" text NOT NULL,
  "MaSoThue" text,
  "DiaChi" text,
  "SoDienThoai" text,
  "Email" text,
  "NguoiDaiDien" text,
  "SoDienThoaiLienHe" text,
  "EmailLienHe" text,
  "NgayHopTac" text,
  "TrangThai" text DEFAULT 'Đang hợp tác'::text,
  "GhiChu" text,
  "DanhGia" numeric DEFAULT 5,
  "ThoiGianGiaoHang" text,
  "PhuongThucThanhToan" text,
  "LichSuDatHang" jsonb,
  CONSTRAINT "NHACUNGCAP_pkey" PRIMARY KEY ("IDNhaCungCap")
);

CREATE TABLE IF NOT EXISTS public."NGUYENLIEU" (
  "_RowNumber" text,
  "IDNguyenLieu" text NOT NULL,
  "Tên nguyên liệu" text NOT NULL,
  "Đơn vị tính" text,
  "Ghi chú" text,
  "Số lượng cảnh báo" numeric DEFAULT 10,
  "Đơn vị cơ sở" text,
  "Hệ số quy đổi" numeric DEFAULT 1,
  "Số lượng tồn" numeric DEFAULT 0 NOT NULL,
  "Đơn giá nhập gần nhất" numeric DEFAULT 0 NOT NULL,
  CONSTRAINT "NGUYENLIEU_pkey" PRIMARY KEY ("IDNguyenLieu")
);

CREATE TABLE IF NOT EXISTS public."CAUHINH" (
  "_RowNumber" text,
  "IDCauHinh" text NOT NULL,
  "IDSP" text NOT NULL,
  "IDNguyenLieu" text NOT NULL,
  "Tên sản phẩm" text,
  "Tên nguyên liệu" text,
  "Số lượng cần" numeric DEFAULT 0,
  "Đơn vị sử dụng" text,
  "Đơn vị gốc" text,
  "Hệ số quy đổi" numeric DEFAULT 1,
  "Số lượng quy đổi" numeric DEFAULT 0,
  "Ghi chú" text,
  "Trạng thái" text DEFAULT 'Hoạt động'::text,
  "Ngày tạo" text,
  "Ngày cập nhật" text,
  "Loại cấu hình" text,
  CONSTRAINT "CAUHINH_pkey" PRIMARY KEY ("IDCauHinh"),
  CONSTRAINT fk_cauhinh_dmhh FOREIGN KEY ("IDSP") REFERENCES public."DMHH"("IDSP") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_cauhinh_nguyenlieu FOREIGN KEY ("IDNguyenLieu") REFERENCES public."NGUYENLIEU"("IDNguyenLieu") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public."HOADON" (
  "_RowNumber" text,
  "IDHOADON" text NOT NULL,
  "IDBAN" text,
  "Nhân viên" text,
  "Khách hàng" text,
  "Ngày" text,
  "Tổng tiền" numeric DEFAULT 0,
  "VAT" numeric DEFAULT 0,
  "Giảm giá" numeric DEFAULT 0,
  "Khách trả" numeric DEFAULT 0,
  "Tiền thừa" numeric DEFAULT 0,
  "Ghi chú" text,
  "Trạng thái" text DEFAULT 'Hoàn thành'::text,
  "Trạng thái sự dụng bàn" text,
  "Loại thanh toán" text,
  "Hóa đơn chi tiết" jsonb,
  idempotency_key text,
  sepay_tx_id text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  "Tạm tính" numeric,
  "Mã khách hàng" text,
  "Tiền nợ" numeric DEFAULT 0 NOT NULL,
  "Trạng thái sử dụng bàn" text,
  "Lý do hủy" text,
  "Người hủy" text,
  "Thời gian hủy" timestamp with time zone,
  CONSTRAINT "HOADON_pkey" PRIMARY KEY ("IDHOADON")
);

CREATE TABLE IF NOT EXISTS public."HOADONDETAIL" (
  "_RowNumber" text,
  "IDHOADONDETAIL" text NOT NULL,
  "IDHOADON" text NOT NULL,
  "IDSP" text,
  "Tên sản phẩm" text,
  "Đơn vị tính" text,
  "Đơn giá" numeric DEFAULT 0,
  "Số lượng" numeric DEFAULT 1,
  "Thành tiền" numeric DEFAULT 0,
  "Ghi chú" text,
  CONSTRAINT "HOADONDETAIL_pkey" PRIMARY KEY ("IDHOADONDETAIL"),
  CONSTRAINT fk_hoadondetail_hoadon FOREIGN KEY ("IDHOADON") REFERENCES public."HOADON"("IDHOADON") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_hoadondetail_dmhh FOREIGN KEY ("IDSP") REFERENCES public."DMHH"("IDSP") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public."NHAPXUATKHO" (
  "IDGiaoDich" text NOT NULL,
  "LoaiGiaoDich" text,
  "NgayGiaoDich" text,
  "NhaCungCap" text,
  "NhanVienThucHien" text,
  "GhiChu" text,
  "TongTien" numeric DEFAULT 0,
  "TrangThai" text,
  "ChiTiet" jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "NHAPXUATKHO_pkey" PRIMARY KEY ("IDGiaoDich")
);

CREATE TABLE IF NOT EXISTS public."KIEMKEKHO" (
  "IDKiemKe" text NOT NULL,
  "NgayKiemKe" text,
  "LoaiKiemKe" text,
  "NhanVienThucHien" text,
  "TrangThai" text,
  "GhiChu" text,
  "TongMatHang" numeric DEFAULT 0,
  "TongGiaTri" numeric DEFAULT 0,
  "ChiTiet" jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "KIEMKEKHO_pkey" PRIMARY KEY ("IDKiemKe")
);

CREATE TABLE IF NOT EXISTS public."KHO_LEDGER" (
  id bigint DEFAULT nextval('"KHO_LEDGER_id_seq"'::regclass) NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id_nguyen_lieu text NOT NULL,
  loai_bien_dong text NOT NULL,
  so_luong_thay_doi numeric NOT NULL,
  ton_truoc numeric DEFAULT 0 NOT NULL,
  ton_sau numeric DEFAULT 0 NOT NULL,
  don_gia numeric DEFAULT 0 NOT NULL,
  ref_type text,
  ref_id text,
  ghi_chu text,
  nhan_vien text,
  CONSTRAINT "KHO_LEDGER_pkey" PRIMARY KEY (id),
  CONSTRAINT "KHO_LEDGER_loai_bien_dong_check" CHECK (loai_bien_dong = ANY (ARRAY['BAN_HANG_BOM'::text, 'HOAN_KHO_HUY_DON'::text, 'NHAP_KHO'::text, 'XUAT_KHO'::text, 'KIEM_KE'::text, 'DIEU_CHINH'::text])),
  CONSTRAINT fk_kho_ledger_nguyenlieu FOREIGN KEY (id_nguyen_lieu) REFERENCES public."NGUYENLIEU"("IDNguyenLieu") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.pos_orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  source text NOT NULL,
  table_id text,
  table_name text NOT NULL,
  employee text,
  items jsonb NOT NULL,
  subtotal numeric DEFAULT 0 NOT NULL,
  vat_amount numeric DEFAULT 0 NOT NULL,
  total_amount numeric DEFAULT 0 NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  order_status text NOT NULL,
  kitchen_status text NOT NULL,
  payment_status text DEFAULT 'unpaid'::text NOT NULL,
  payment_method text,
  invoice_id text,
  tracking_token text,
  idempotency_key text NOT NULL,
  rejection_reason text,
  accepted_by text,
  status_version integer DEFAULT 1 NOT NULL,
  expires_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT pos_orders_pkey PRIMARY KEY (id),
  CONSTRAINT pos_orders_items_check CHECK (jsonb_typeof(items) = 'array'::text AND jsonb_array_length(items) > 0),
  CONSTRAINT pos_orders_kitchen_status_check CHECK (kitchen_status = ANY (ARRAY['queued'::text, 'preparing'::text, 'ready'::text, 'served'::text])),
  CONSTRAINT pos_orders_order_status_check CHECK (order_status = ANY (ARRAY['awaiting_confirmation'::text, 'accepted'::text, 'rejected'::text, 'completed'::text, 'cancelled'::text, 'expired'::text, 'cancelled_by_customer'::text])),
  CONSTRAINT pos_orders_payment_status_check CHECK (payment_status = ANY (ARRAY['unpaid'::text, 'paid'::text, 'refunded'::text])),
  CONSTRAINT pos_orders_source_check CHECK (source = ANY (ARRAY['POS_COUNTER'::text, 'QR_TABLE'::text])),
  CONSTRAINT pos_orders_subtotal_check CHECK (subtotal >= 0::numeric),
  CONSTRAINT pos_orders_vat_amount_check CHECK (vat_amount >= 0::numeric),
  CONSTRAINT pos_orders_total_amount_check CHECK (total_amount >= 0::numeric),
  CONSTRAINT pos_orders_idempotency_key_key UNIQUE (idempotency_key),
  CONSTRAINT pos_orders_tracking_token_key UNIQUE (tracking_token),
  CONSTRAINT fk_pos_orders_dsban FOREIGN KEY (table_id) REFERENCES public."DSBAN"("IDBAN") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.pos_cart_drafts (
  table_id text NOT NULL,
  cart jsonb DEFAULT '[]'::jsonb NOT NULL,
  selected_customer jsonb,
  version bigint DEFAULT 1 NOT NULL,
  updated_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT pos_cart_drafts_pkey PRIMARY KEY (table_id),
  CONSTRAINT pos_cart_drafts_cart_check CHECK (jsonb_typeof(cart) = 'array'::text),
  CONSTRAINT pos_cart_drafts_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id)
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT app_settings_pkey PRIMARY KEY (key),
  CONSTRAINT app_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id)
);

CREATE TABLE IF NOT EXISTS public.ai_audit_logs (
  id text DEFAULT (gen_random_uuid())::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  staff_id text,
  staff_name text,
  staff_role text,
  raw_message text NOT NULL,
  parsed_action jsonb DEFAULT '{}'::jsonb NOT NULL,
  source text NOT NULL,
  status text NOT NULL,
  blocked_reason text,
  latency_ms integer DEFAULT 0,
  model_name text,
  prompt_version text,
  CONSTRAINT ai_audit_logs_pkey PRIMARY KEY (id),
  CONSTRAINT ai_audit_logs_source_check CHECK (source = ANY (ARRAY['rule'::text, 'llm'::text, 'fallback'::text])),
  CONSTRAINT ai_audit_logs_status_check CHECK (status = ANY (ARRAY['previewed'::text, 'confirmed'::text, 'rejected'::text, 'blocked'::text]))
);

CREATE TABLE IF NOT EXISTS public.support_feedbacks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_code text NOT NULL,
  username text NOT NULL,
  user_role text NOT NULL,
  route text NOT NULL,
  category text NOT NULL,
  severity text DEFAULT 'medium'::text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  title text NOT NULL,
  user_message text NOT NULL,
  device_info jsonb DEFAULT '{}'::jsonb NOT NULL,
  diagnostics jsonb DEFAULT '{}'::jsonb NOT NULL,
  recent_errors jsonb DEFAULT '[]'::jsonb NOT NULL,
  chat_context jsonb DEFAULT '[]'::jsonb NOT NULL,
  ai_meta jsonb DEFAULT '{}'::jsonb NOT NULL,
  admin_note text,
  resolved_by text,
  resolved_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT support_feedbacks_pkey PRIMARY KEY (id),
  CONSTRAINT support_feedbacks_category_check CHECK (category = ANY (ARRAY['api_error'::text, 'runtime_crash'::text, 'ux_confusion'::text, 'feature_request'::text, 'other'::text])),
  CONSTRAINT support_feedbacks_severity_check CHECK (severity = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text])),
  CONSTRAINT support_feedbacks_status_check CHECK (status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text])),
  CONSTRAINT support_feedbacks_ticket_code_key UNIQUE (ticket_code)
);

CREATE TABLE IF NOT EXISTS public.auth_otp_codes (
  username text NOT NULL,
  email text,
  phone text,
  method text NOT NULL,
  otp_hash text NOT NULL,
  used_supabase_otp boolean DEFAULT false NOT NULL,
  verified boolean DEFAULT false NOT NULL,
  failed_attempts integer DEFAULT 0 NOT NULL,
  max_attempts integer DEFAULT 5 NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT auth_otp_codes_pkey PRIMARY KEY (username),
  CONSTRAINT auth_otp_codes_failed_attempts_check CHECK (failed_attempts >= 0),
  CONSTRAINT auth_otp_codes_max_attempts_check CHECK (max_attempts > 0),
  CONSTRAINT auth_otp_codes_method_check CHECK (method = ANY (ARRAY['email'::text, 'phone'::text]))
);

CREATE TABLE IF NOT EXISTS public.sepay_processed_transactions (
  tx_id text NOT NULL,
  gateway text,
  account_number text,
  transfer_amount numeric DEFAULT 0 NOT NULL,
  matched_invoice_id text,
  matched_table_id text,
  processed_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT sepay_processed_transactions_pkey PRIMARY KEY (tx_id)
);

-- ----------------------------------------------------------------------------
-- 2. CHỈ MỤC TỐI ƯU & CHỐNG TRÙNG LẶP (NON-PK INDEXES)
-- ----------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS hoadon_idempotency_key_idx ON public."HOADON" USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS hoadon_sepay_tx_id_uidx ON public."HOADON" USING btree (sepay_tx_id) WHERE (sepay_tx_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_hoadon_created_at ON public."HOADON" USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_khachhang_created_at ON public."KHACHHANG" USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kho_ledger_nvl_created ON public."KHO_LEDGER" USING btree (id_nguyen_lieu, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kho_ledger_ref ON public."KHO_LEDGER" USING btree (ref_type, ref_id);
CREATE INDEX IF NOT EXISTS idx_kiemkekho_created_at ON public."KIEMKEKHO" USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nhapxuatkho_created_at ON public."NHAPXUATKHO" USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_audit_logs_created_at ON public.ai_audit_logs USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_audit_logs_staff ON public.ai_audit_logs USING btree (staff_id);
CREATE INDEX IF NOT EXISTS idx_ai_audit_logs_status ON public.ai_audit_logs USING btree (status);
CREATE INDEX IF NOT EXISTS pos_orders_expiry_idx ON public.pos_orders USING btree (order_status, created_at) WHERE (order_status = 'awaiting_confirmation'::text);
CREATE INDEX IF NOT EXISTS pos_orders_kitchen_queue_idx ON public.pos_orders USING btree (order_status, kitchen_status, created_at);
CREATE INDEX IF NOT EXISTS pos_orders_table_idx ON public.pos_orders USING btree (table_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_feedbacks_status_created ON public.support_feedbacks USING btree (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_feedbacks_user_created ON public.support_feedbacks USING btree (username, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. STORED PROCEDURES / POSTGRESQL FUNCTIONS (9 FUNCTIONS)
-- ----------------------------------------------------------------------------

-- Function: current_staff_role
CREATE OR REPLACE FUNCTION public.current_staff_role()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

-- Function: expire_stale_qr_orders
CREATE OR REPLACE FUNCTION public.expire_stale_qr_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_count integer;
begin
  update public.pos_orders
  set order_status = 'expired',
      updated_at = now()
  where source = 'QR_TABLE'
    and order_status = 'awaiting_confirmation'
    and (
      (expires_at is not null and expires_at < now())
      or
      (expires_at is null and created_at < now() - interval '15 minutes')
    );
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

-- Function: h2_parse_flexible_timestamptz
CREATE OR REPLACE FUNCTION public.h2_parse_flexible_timestamptz(p_raw text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
DECLARE
  v_clean text;
BEGIN
  v_clean := nullif(trim(coalesce(p_raw, '')), '');
  IF v_clean IS NULL THEN
    RETURN NULL;
  END IF;

  -- ISO 8601 (YYYY-MM-DD...)
  IF v_clean ~ '^\d{4}-\d{2}-\d{2}' THEN
    BEGIN
      RETURN v_clean::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  -- DD/MM/YYYY HH24:MI:SS hoặc MM/DD/YYYY HH24:MI:SS
  IF v_clean ~ '^\d{1,2}/\d{1,2}/\d{4}\s+\d{1,2}:\d{2}(:\d{2})?$' THEN
    -- Thử DD/MM/YYYY trước nếu phần đầu > 12, ngược lại thử MM/DD/YYYY trước rồi fallback DD/MM/YYYY
    IF split_part(v_clean, '/', 1)::int > 12 THEN
      BEGIN
        RETURN to_timestamp(v_clean, 'DD/MM/YYYY HH24:MI:SS') AT TIME ZONE 'Asia/Ho_Chi_Minh';
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    ELSE
      BEGIN
        RETURN to_timestamp(v_clean, 'MM/DD/YYYY HH24:MI:SS') AT TIME ZONE 'Asia/Ho_Chi_Minh';
      EXCEPTION WHEN OTHERS THEN
        BEGIN
          RETURN to_timestamp(v_clean, 'DD/MM/YYYY HH24:MI:SS') AT TIME ZONE 'Asia/Ho_Chi_Minh';
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END;
    END IF;
  END IF;

  -- DD/MM/YYYY hoặc MM/DD/YYYY
  IF v_clean ~ '^\d{1,2}/\d{1,2}/\d{4}$' THEN
    IF split_part(v_clean, '/', 1)::int > 12 THEN
      BEGIN
        RETURN to_timestamp(v_clean, 'DD/MM/YYYY') AT TIME ZONE 'Asia/Ho_Chi_Minh';
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    ELSE
      BEGIN
        RETURN to_timestamp(v_clean, 'MM/DD/YYYY') AT TIME ZONE 'Asia/Ho_Chi_Minh';
      EXCEPTION WHEN OTHERS THEN
        BEGIN
          RETURN to_timestamp(v_clean, 'DD/MM/YYYY') AT TIME ZONE 'Asia/Ho_Chi_Minh';
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END;
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

-- Function: is_active_staff
CREATE OR REPLACE FUNCTION public.is_active_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select auth.uid() is not null
     and lower(trim(public.current_staff_role())) not in ('', 'khách', 'chờ duyệt', 'cho duyet', 'pending');
$function$;

-- Function: is_admin_or_manager
CREATE OR REPLACE FUNCTION public.is_admin_or_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select lower(trim(public.current_staff_role())) in (
    'admin', 'quản trị viên', 'quan tri vien', 'giám đốc', 'giam doc', 'quản lý', 'quan ly', 'manager'
  );
$function$;

-- Function: is_cashier_or_higher
CREATE OR REPLACE FUNCTION public.is_cashier_or_higher()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_active_staff()
     and lower(trim(public.current_staff_role())) not in ('pha chế', 'pha che', 'barista', 'bếp', 'bep', 'kitchen');
$function$;

-- Function: pos_cancel_invoice
CREATE OR REPLACE FUNCTION public.pos_cancel_invoice(p_invoice_id text, p_reason text DEFAULT 'Quản lý yêu cầu hủy hóa đơn'::text, p_staff_name text DEFAULT 'Quản lý'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_invoice_id text := nullif(trim(coalesce(p_invoice_id, '')), '');
  v_reason text := coalesce(nullif(trim(p_reason), ''), 'Quản lý yêu cầu hủy hóa đơn');
  v_staff text := coalesce(nullif(trim(p_staff_name), ''), 'Quản lý');
  v_inv record;
  v_audit_note text;
  v_refund_row record;
  v_mat_row record;
  v_ton_truoc numeric(12,3);
  v_ton_sau numeric(12,3);
  v_refunded_count integer := 0;
  v_has_ledger boolean := false;
  v_net_total numeric(14,2) := 0;
  v_debt_amount numeric(14,2) := 0;
  v_cust_row record;
  v_points_mult numeric := 1.0;
  v_points_deducted integer := 0;
  v_new_points numeric := 0;
  v_new_spending numeric := 0;
  v_new_debt numeric := 0;
  v_new_tier text;
  v_customer_reversed boolean := false;
BEGIN
  IF v_invoice_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Thiếu mã hóa đơn cần hủy.');
  END IF;

  -- 1. Khóa dòng hóa đơn chống hủy trùng 2 lần
  SELECT * INTO v_inv
  FROM public."HOADON"
  WHERE "IDHOADON" = v_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Không tìm thấy hóa đơn ' || v_invoice_id);
  END IF;

  IF coalesce(trim(v_inv."Trạng thái"), '') = 'Đã hủy' THEN
    RETURN jsonb_build_object(
      'success', true,
      'invoice_id', v_invoice_id,
      'already_cancelled', true,
      'message', 'Hóa đơn đã ở trạng thái Đã hủy trước đó.'
    );
  END IF;

  v_audit_note := '[ĐÃ HỦY] ' || v_reason || ' (Bởi: ' || v_staff || ' lúc ' ||
    to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI:SS') || ')';

  -- 2. Đánh dấu HOADON = 'Đã hủy' kèm vết kiểm toán
  UPDATE public."HOADON"
  SET
    "Trạng thái" = 'Đã hủy',
    "Lý do hủy" = v_reason,
    "Người hủy" = v_staff,
    "Thời gian hủy" = now(),
    "Ghi chú" = CASE
      WHEN coalesce(trim("Ghi chú"), '') = '' THEN v_audit_note
      ELSE "Ghi chú" || ' | ' || v_audit_note
    END
  WHERE "IDHOADON" = v_invoice_id;

  -- 3. Hoàn trả nguyên liệu BOM vào kho (ưu tiên đúng lượng đã trừ trong KHO_LEDGER, fallback HOADONDETAIL x CAUHINH)
  SELECT EXISTS (
    SELECT 1 FROM public."KHO_LEDGER"
    WHERE ref_type = 'HOADON' AND ref_id = v_invoice_id AND loai_bien_dong = 'BAN_HANG_BOM'
  ) INTO v_has_ledger;

  IF v_has_ledger THEN
    FOR v_refund_row IN
      SELECT
        id_nguyen_lieu AS id_nvl,
        round(sum(abs(so_luong_thay_doi))::numeric, 3) AS refund_qty
      FROM public."KHO_LEDGER"
      WHERE ref_type = 'HOADON'
        AND ref_id = v_invoice_id
        AND loai_bien_dong = 'BAN_HANG_BOM'
      GROUP BY id_nguyen_lieu
      ORDER BY id_nguyen_lieu
    LOOP
      SELECT "IDNguyenLieu", "Số lượng tồn", "Đơn giá nhập gần nhất"
      INTO v_mat_row
      FROM public."NGUYENLIEU"
      WHERE "IDNguyenLieu" = v_refund_row.id_nvl
      FOR UPDATE;

      IF FOUND AND v_refund_row.refund_qty > 0 THEN
        v_ton_truoc := coalesce(v_mat_row."Số lượng tồn", 0);
        v_ton_sau := round((v_ton_truoc + v_refund_row.refund_qty)::numeric, 3);

        UPDATE public."NGUYENLIEU"
        SET "Số lượng tồn" = v_ton_sau
        WHERE "IDNguyenLieu" = v_refund_row.id_nvl;

        INSERT INTO public."KHO_LEDGER" (
          id_nguyen_lieu, loai_bien_dong, so_luong_thay_doi,
          ton_truoc, ton_sau, don_gia, ref_type, ref_id, ghi_chu, nhan_vien
        ) VALUES (
          v_refund_row.id_nvl, 'HOAN_KHO_HUY_DON', v_refund_row.refund_qty,
          v_ton_truoc, v_ton_sau, coalesce(v_mat_row."Đơn giá nhập gần nhất", 0),
          'HOADON', v_invoice_id, 'Hoàn kho BOM do hủy hóa đơn ' || v_invoice_id || ': ' || v_reason, v_staff
        );

        v_refunded_count := v_refunded_count + 1;
      END IF;
    END LOOP;
  ELSE
    FOR v_refund_row IN
      SELECT
        c."IDNguyenLieu" AS id_nvl,
        round(sum(
          coalesce(d."Số lượng", 0) *
          coalesce(nullif(c."Số lượng quy đổi", 0), nullif(c."Số lượng cần", 0), 0)
        )::numeric, 3) AS refund_qty
      FROM public."HOADONDETAIL" d
      INNER JOIN public."CAUHINH" c
        ON c."IDSP" = d."IDSP"
       AND coalesce(c."Trạng thái", 'Hoạt động') <> 'Ngừng hoạt động'
      WHERE d."IDHOADON" = v_invoice_id
        AND d."IDSP" IS NOT NULL
        AND coalesce(d."Số lượng", 0) > 0
      GROUP BY c."IDNguyenLieu"
      HAVING sum(
        coalesce(d."Số lượng", 0) *
        coalesce(nullif(c."Số lượng quy đổi", 0), nullif(c."Số lượng cần", 0), 0)
      ) > 0
      ORDER BY c."IDNguyenLieu"
    LOOP
      SELECT "IDNguyenLieu", "Số lượng tồn", "Đơn giá nhập gần nhất"
      INTO v_mat_row
      FROM public."NGUYENLIEU"
      WHERE "IDNguyenLieu" = v_refund_row.id_nvl
      FOR UPDATE;

      IF FOUND THEN
        v_ton_truoc := coalesce(v_mat_row."Số lượng tồn", 0);
        v_ton_sau := round((v_ton_truoc + v_refund_row.refund_qty)::numeric, 3);

        UPDATE public."NGUYENLIEU"
        SET "Số lượng tồn" = v_ton_sau
        WHERE "IDNguyenLieu" = v_refund_row.id_nvl;

        INSERT INTO public."KHO_LEDGER" (
          id_nguyen_lieu, loai_bien_dong, so_luong_thay_doi,
          ton_truoc, ton_sau, don_gia, ref_type, ref_id, ghi_chu, nhan_vien
        ) VALUES (
          v_refund_row.id_nvl, 'HOAN_KHO_HUY_DON', v_refund_row.refund_qty,
          v_ton_truoc, v_ton_sau, coalesce(v_mat_row."Đơn giá nhập gần nhất", 0),
          'HOADON', v_invoice_id, 'Hoàn kho BOM do hủy hóa đơn ' || v_invoice_id || ': ' || v_reason, v_staff
        );

        v_refunded_count := v_refunded_count + 1;
      END IF;
    END LOOP;
  END IF;

  -- 4. Hoàn trả (trừ lại) điểm tích lũy, tổng chi tiêu & công nợ khách hàng
  v_net_total := greatest(0, coalesce(v_inv."Tổng tiền", 0));
  v_debt_amount := greatest(0, coalesce(v_inv."Tiền nợ", 0));

  IF nullif(trim(coalesce(v_inv."Mã khách hàng", '')), '') IS NOT NULL
     OR (nullif(trim(coalesce(v_inv."Khách hàng", '')), '') IS NOT NULL AND trim(v_inv."Khách hàng") <> 'Khách lẻ') THEN
    SELECT * INTO v_cust_row
    FROM public."KHACHHANG"
    WHERE (nullif(trim(coalesce(v_inv."Mã khách hàng", '')), '') IS NOT NULL AND "IDKHACHHANG" = trim(v_inv."Mã khách hàng"))
       OR (nullif(trim(coalesce(v_inv."Mã khách hàng", '')), '') IS NULL AND "Tên khách hàng" = trim(v_inv."Khách hàng"))
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      v_points_mult := CASE
        WHEN coalesce(v_cust_row."Loại khách hàng", '') = 'Khách kim cương' THEN 1.5
        WHEN coalesce(v_cust_row."Loại khách hàng", '') = 'Khách VIP' THEN 1.2
        ELSE 1.0
      END;
      v_points_deducted := floor((greatest(0, v_net_total - v_debt_amount) / 10000.0) * v_points_mult)::int;
      v_new_points := greatest(0, coalesce(v_cust_row."Điểm tích lũy", 0) - v_points_deducted);
      v_new_spending := greatest(0, coalesce(v_cust_row."Tổng chi tiêu", 0) - v_net_total);
      v_new_debt := greatest(0, coalesce(v_cust_row."Công nợ", 0) - v_debt_amount);
      v_new_tier := CASE
        WHEN v_new_spending >= 50000000 THEN 'Khách kim cương'
        WHEN v_new_spending >= 20000000 THEN 'Khách VIP'
        ELSE 'Khách thường'
      END;

      UPDATE public."KHACHHANG"
      SET
        "Điểm tích lũy" = v_new_points,
        "Tổng chi tiêu" = v_new_spending,
        "Công nợ" = v_new_debt,
        "Loại khách hàng" = v_new_tier,
        "Ngày cập nhật" = to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI:SS')
      WHERE "IDKHACHHANG" = v_cust_row."IDKHACHHANG";

      v_customer_reversed := true;
    END IF;
  END IF;

  -- 5. Đồng bộ trạng thái pos_orders liên quan (nếu có)
  UPDATE public.pos_orders
  SET payment_status = 'refunded',
      order_status = 'cancelled',
      rejection_reason = left(v_audit_note, 300),
      updated_at = now()
  WHERE invoice_id = v_invoice_id;

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', v_invoice_id,
    'audit_note', v_audit_note,
    'refunded_materials_count', v_refunded_count,
    'customer_reversed', v_customer_reversed,
    'points_deducted', v_points_deducted
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$function$;

-- Function: pos_pay_order
CREATE OR REPLACE FUNCTION public.pos_pay_order(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_idempotency_key text;
  v_invoice jsonb;
  v_details jsonb;
  v_table_id text;
  v_invoice_id text;
  v_existing_id text;
  v_detail record;
  v_linked_orders jsonb;
  v_order_id text;
  v_staff_name text;
  v_subtotal numeric(14,2);
  v_vat numeric(14,2);
  v_discount numeric(14,2);
  v_net_total numeric(14,2);
  v_debt_amount numeric(14,2);
  v_customer_id text;
  v_customer_name text;
  v_table_usage_status text;
  v_bom_row record;
  v_mat_row record;
  v_ton_truoc numeric(12,3);
  v_ton_sau numeric(12,3);
  v_bom_deducted_count integer := 0;
  v_cust_row record;
  v_points_mult numeric := 1.0;
  v_points_added integer := 0;
  v_new_points numeric := 0;
  v_new_spending numeric := 0;
  v_new_debt numeric := 0;
  v_new_tier text;
  v_tier_upgraded boolean := false;
  v_customer_update jsonb := NULL;
BEGIN
  v_idempotency_key := nullif(trim(coalesce(payload->>'idempotency_key', '')), '');
  v_invoice := payload->'invoice';
  v_details := payload->'details';
  v_table_id := nullif(trim(coalesce(payload->>'table_id', '')), '');
  v_linked_orders := payload->'linked_order_ids';

  IF v_invoice IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Thiếu thông tin hóa đơn');
  END IF;

  v_invoice_id := nullif(trim(coalesce(v_invoice->>'IDHOADON', '')), '');
  IF v_invoice_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Thiếu mã hóa đơn IDHOADON');
  END IF;

  -- 1. Kiểm tra Idempotency chống thanh toán trùng lặp
  IF v_idempotency_key IS NOT NULL THEN
    SELECT "IDHOADON" INTO v_existing_id
    FROM public."HOADON"
    WHERE idempotency_key = v_idempotency_key
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true,
        'invoice_id', v_existing_id,
        'idempotent', true,
        'message', 'Hóa đơn đã được xử lý trước đó'
      );
    END IF;
  END IF;

  -- 2. Khóa bàn chống race condition
  IF v_table_id IS NOT NULL AND v_table_id <> 'Khách mua về' THEN
    PERFORM 1 FROM public."DSBAN" WHERE "IDBAN" = v_table_id FOR UPDATE;
  END IF;

  -- 3. Chuẩn hóa số liệu tài chính (Tạm tính vs Tổng tiền thực thu)
  v_staff_name := coalesce(nullif(trim(payload->>'staff_name'), ''), nullif(trim(v_invoice->>'Nhân viên'), ''), 'Thu ngân');
  v_vat := coalesce((v_invoice->>'VAT')::numeric, 0);
  v_discount := coalesce((v_invoice->>'Giảm giá')::numeric, 0);
  v_subtotal := coalesce(
    (v_invoice->>'Tạm tính')::numeric,
    (v_invoice->>'Tổng tiền')::numeric,
    0
  );
  IF v_invoice ? 'Tạm tính' THEN
    v_net_total := greatest(0, coalesce((v_invoice->>'Tổng tiền')::numeric, v_subtotal + v_vat - v_discount));
  ELSE
    v_net_total := greatest(0, v_subtotal + v_vat - v_discount);
  END IF;
  v_debt_amount := greatest(0, coalesce((payload->>'debt_amount')::numeric, (v_invoice->>'Tiền nợ')::numeric, 0));
  v_customer_id := nullif(trim(coalesce(payload->>'customer_id', v_invoice->>'Mã khách hàng', '')), '');
  v_customer_name := coalesce(nullif(trim(v_invoice->>'Khách hàng'), ''), 'Khách lẻ');
  v_table_usage_status := coalesce(
    nullif(trim(v_invoice->>'Trạng thái sử dụng bàn'), ''),
    nullif(trim(v_invoice->>'Trạng thái sự dụng bàn'), ''),
    CASE WHEN v_table_id IS NULL OR v_table_id = 'Khách mua về' THEN 'Mang về' ELSE 'Đã trả bàn' END
  );

  -- 4. Insert hóa đơn chính HOADON
  INSERT INTO public."HOADON" (
    "IDHOADON",
    "IDBAN",
    "Nhân viên",
    "Khách hàng",
    "Mã khách hàng",
    "Ngày",
    "Tạm tính",
    "Tổng tiền",
    "VAT",
    "Giảm giá",
    "Khách trả",
    "Tiền thừa",
    "Tiền nợ",
    "Ghi chú",
    "Trạng thái",
    "Trạng thái sự dụng bàn",
    "Trạng thái sử dụng bàn",
    "Loại thanh toán",
    "Hóa đơn chi tiết",
    idempotency_key,
    created_at
  ) VALUES (
    v_invoice_id,
    coalesce(v_invoice->>'IDBAN', v_table_id, 'Khách mua về'),
    v_staff_name,
    v_customer_name,
    v_customer_id,
    coalesce(v_invoice->>'Ngày', to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'MM/DD/YYYY HH24:MI:SS')),
    v_subtotal,
    v_net_total,
    v_vat,
    v_discount,
    coalesce((v_invoice->>'Khách trả')::numeric, 0),
    coalesce((v_invoice->>'Tiền thừa')::numeric, 0),
    v_debt_amount,
    v_invoice->>'Ghi chú',
    coalesce(v_invoice->>'Trạng thái', CASE WHEN v_debt_amount > 0 THEN 'Ghi nợ' ELSE 'Đã thanh toán' END),
    v_table_usage_status,
    v_table_usage_status,
    coalesce(v_invoice->>'Loại thanh toán', 'Tiền mặt'),
    v_invoice->>'Hóa đơn chi tiết',
    v_idempotency_key,
    now()
  );

  -- 5. Insert chi tiết hóa đơn HOADONDETAIL
  IF v_details IS NOT NULL AND jsonb_typeof(v_details) = 'array' THEN
    FOR v_detail IN
      SELECT * FROM jsonb_to_recordset(v_details) AS x(
        "IDHOADONDETAIL" text,
        "IDSP" text,
        "Tên sản phẩm" text,
        "Đơn vị tính" text,
        "Đơn giá" numeric,
        "Số lượng" numeric,
        "Thành tiền" numeric,
        "Ghi chú" text
      )
    LOOP
      INSERT INTO public."HOADONDETAIL" (
        "IDHOADONDETAIL",
        "IDHOADON",
        "IDSP",
        "Tên sản phẩm",
        "Đơn vị tính",
        "Đơn giá",
        "Số lượng",
        "Thành tiền",
        "Ghi chú"
      ) VALUES (
        coalesce(v_detail."IDHOADONDETAIL", v_invoice_id || '_' || coalesce(v_detail."IDSP", gen_random_uuid()::text)),
        v_invoice_id,
        CASE
          WHEN v_detail."IDSP" IS NOT NULL AND EXISTS (SELECT 1 FROM public."DMHH" p WHERE p."IDSP" = v_detail."IDSP")
          THEN v_detail."IDSP"
          ELSE NULL
        END,
        coalesce(v_detail."Tên sản phẩm", ''),
        coalesce(v_detail."Đơn vị tính", 'Ly'),
        coalesce(v_detail."Đơn giá", 0),
        coalesce(v_detail."Số lượng", 1),
        coalesce(v_detail."Thành tiền", 0),
        v_detail."Ghi chú"
      );
    END LOOP;
  END IF;

  -- 6. Trừ kho BOM nguyên tử (FOR UPDATE theo thứ tự IDNguyenLieu để chống deadlock) & ghi KHO_LEDGER
  FOR v_bom_row IN
    SELECT
      c."IDNguyenLieu" AS id_nvl,
      round(sum(
        coalesce(d."Số lượng", 0) *
        coalesce(nullif(c."Số lượng quy đổi", 0), nullif(c."Số lượng cần", 0), 0)
      )::numeric, 3) AS total_used
    FROM public."HOADONDETAIL" d
    INNER JOIN public."CAUHINH" c
      ON c."IDSP" = d."IDSP"
     AND coalesce(c."Trạng thái", 'Hoạt động') <> 'Ngừng hoạt động'
    WHERE d."IDHOADON" = v_invoice_id
      AND d."IDSP" IS NOT NULL
      AND coalesce(d."Số lượng", 0) > 0
    GROUP BY c."IDNguyenLieu"
    HAVING sum(
      coalesce(d."Số lượng", 0) *
      coalesce(nullif(c."Số lượng quy đổi", 0), nullif(c."Số lượng cần", 0), 0)
    ) > 0
    ORDER BY c."IDNguyenLieu"
  LOOP
    SELECT "IDNguyenLieu", "Số lượng tồn", "Đơn giá nhập gần nhất"
    INTO v_mat_row
    FROM public."NGUYENLIEU"
    WHERE "IDNguyenLieu" = v_bom_row.id_nvl
    FOR UPDATE;

    IF FOUND THEN
      v_ton_truoc := coalesce(v_mat_row."Số lượng tồn", 0);
      v_ton_sau := greatest(0, round((v_ton_truoc - v_bom_row.total_used)::numeric, 3));

      UPDATE public."NGUYENLIEU"
      SET "Số lượng tồn" = v_ton_sau
      WHERE "IDNguyenLieu" = v_bom_row.id_nvl;

      INSERT INTO public."KHO_LEDGER" (
        id_nguyen_lieu,
        loai_bien_dong,
        so_luong_thay_doi,
        ton_truoc,
        ton_sau,
        don_gia,
        ref_type,
        ref_id,
        ghi_chu,
        nhan_vien
      ) VALUES (
        v_bom_row.id_nvl,
        'BAN_HANG_BOM',
        -v_bom_row.total_used,
        v_ton_truoc,
        v_ton_sau,
        coalesce(v_mat_row."Đơn giá nhập gần nhất", 0),
        'HOADON',
        v_invoice_id,
        'Trừ kho BOM tự động theo hóa đơn ' || v_invoice_id,
        v_staff_name
      );

      v_bom_deducted_count := v_bom_deducted_count + 1;
    END IF;
  END LOOP;

  -- 7. Tích điểm, nâng hạng & ghi công nợ khách hàng nguyên tử (FOR UPDATE)
  IF v_customer_id IS NOT NULL OR (v_customer_name IS NOT NULL AND v_customer_name <> 'Khách lẻ') THEN
    SELECT *
    INTO v_cust_row
    FROM public."KHACHHANG"
    WHERE (v_customer_id IS NOT NULL AND "IDKHACHHANG" = v_customer_id)
       OR (v_customer_id IS NULL AND "Tên khách hàng" = v_customer_name)
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      v_points_mult := CASE
        WHEN coalesce(v_cust_row."Loại khách hàng", '') = 'Khách kim cương' THEN 1.5
        WHEN coalesce(v_cust_row."Loại khách hàng", '') = 'Khách VIP' THEN 1.2
        ELSE 1.0
      END;
      -- Chỉ tích điểm trên phần thực thu (không tính nợ chưa trả nếu là ghi nợ toàn phần)
      v_points_added := floor((greatest(0, v_net_total - v_debt_amount) / 10000.0) * v_points_mult)::int;
      v_new_points := coalesce(v_cust_row."Điểm tích lũy", 0) + v_points_added;
      v_new_spending := coalesce(v_cust_row."Tổng chi tiêu", 0) + v_net_total;
      v_new_debt := greatest(0, coalesce(v_cust_row."Công nợ", 0) + v_debt_amount);
      v_new_tier := coalesce(v_cust_row."Loại khách hàng", 'Khách thường');

      IF v_new_spending >= 50000000 AND v_new_tier <> 'Khách kim cương' THEN
        v_new_tier := 'Khách kim cương';
        v_tier_upgraded := true;
      ELSIF v_new_spending >= 20000000 AND v_new_tier = 'Khách thường' THEN
        v_new_tier := 'Khách VIP';
        v_tier_upgraded := true;
      END IF;

      UPDATE public."KHACHHANG"
      SET
        "Điểm tích lũy" = v_new_points,
        "Tổng chi tiêu" = v_new_spending,
        "Công nợ" = v_new_debt,
        "Loại khách hàng" = v_new_tier,
        "Lịch sử mua hàng" = CASE
          WHEN coalesce(trim("Lịch sử mua hàng"), '') = '' THEN v_invoice_id
          ELSE "Lịch sử mua hàng" || ', ' || v_invoice_id
        END,
        "Hóa đơn liên quan" = CASE
          WHEN coalesce(trim("Hóa đơn liên quan"), '') = '' THEN v_invoice_id
          ELSE "Hóa đơn liên quan" || ', ' || v_invoice_id
        END,
        "Lần mua cuối" = to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI:SS'),
        "Ngày cập nhật" = to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI:SS')
      WHERE "IDKHACHHANG" = v_cust_row."IDKHACHHANG";

      -- Cập nhật lại Mã khách hàng trên HOADON nếu trước đó chỉ khớp theo tên
      IF v_customer_id IS NULL THEN
        UPDATE public."HOADON"
        SET "Mã khách hàng" = v_cust_row."IDKHACHHANG"
        WHERE "IDHOADON" = v_invoice_id;
      END IF;

      v_customer_update := jsonb_build_object(
        'customer_id', v_cust_row."IDKHACHHANG",
        'customer_name', v_cust_row."Tên khách hàng",
        'points_added', v_points_added,
        'new_points', v_new_points,
        'new_spending', v_new_spending,
        'new_debt', v_new_debt,
        'new_tier', v_new_tier,
        'tier_upgraded', v_tier_upgraded
      );
    END IF;
  END IF;

  -- 8. Cập nhật trạng thái bàn về 'Trống'
  IF v_table_id IS NOT NULL AND v_table_id <> 'Khách mua về' THEN
    UPDATE public."DSBAN"
    SET "Trạng thái" = 'Trống'
    WHERE "IDBAN" = v_table_id;
  END IF;

  -- 9. Xóa draft giỏ hàng của bàn
  IF v_table_id IS NOT NULL THEN
    DELETE FROM public.pos_cart_drafts
    WHERE table_id = v_table_id;
  END IF;

  -- 10. Đồng bộ đơn bếp/QR sang paid + completed + served
  IF v_linked_orders IS NOT NULL AND jsonb_typeof(v_linked_orders) = 'array' AND jsonb_array_length(v_linked_orders) > 0 THEN
    FOR v_order_id IN SELECT jsonb_array_elements_text(v_linked_orders)
    LOOP
      UPDATE public.pos_orders
      SET payment_status = 'paid',
          order_status = 'completed',
          kitchen_status = 'served',
          payment_method = coalesce(v_invoice->>'Loại thanh toán', 'Tiền mặt'),
          invoice_id = v_invoice_id,
          updated_at = now()
      WHERE id::text = v_order_id OR tracking_token = v_order_id;
    END LOOP;
  ELSIF v_table_id IS NOT NULL AND v_table_id <> 'Khách mua về' THEN
    UPDATE public.pos_orders
    SET payment_status = 'paid',
        order_status = 'completed',
        kitchen_status = 'served',
        payment_method = coalesce(v_invoice->>'Loại thanh toán', 'Tiền mặt'),
        invoice_id = v_invoice_id,
        updated_at = now()
    WHERE table_id = v_table_id
      AND payment_status = 'unpaid'
      AND order_status IN ('awaiting_confirmation', 'accepted');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', v_invoice_id,
    'net_total', v_net_total,
    'bom_deducted_count', v_bom_deducted_count,
    'customer_update', v_customer_update
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$function$;

-- Function: pos_transfer_table_cart
CREATE OR REPLACE FUNCTION public.pos_transfer_table_cart(p_source_table_id text, p_target_table_id text, p_staff_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_source_id text := trim(p_source_table_id);
  v_target_id text := trim(p_target_table_id);
  v_source_draft record;
  v_target_draft record;
  v_merged_cart jsonb;
  v_target_table_name text;
begin
  if v_source_id is null or v_target_id is null or v_source_id = '' or v_target_id = '' then
    return jsonb_build_object('success', false, 'error', 'Mã bàn nguồn và bàn đích không được để trống.');
  end if;

  if v_source_id = v_target_id then
    return jsonb_build_object('success', false, 'error', 'Bàn nguồn và bàn đích phải khác nhau.');
  end if;

  -- Khóa hàng theo thứ tự alphabet cố định để chống deadlock
  if v_source_id < v_target_id then
    perform 1 from public."DSBAN" where "IDBAN" in (v_source_id, v_target_id) order by "IDBAN" for update;
    perform 1 from public.pos_cart_drafts where table_id in (v_source_id, v_target_id) order by table_id for update;
  else
    perform 1 from public."DSBAN" where "IDBAN" in (v_target_id, v_source_id) order by "IDBAN" for update;
    perform 1 from public.pos_cart_drafts where table_id in (v_target_id, v_source_id) order by table_id for update;
  end if;

  select "Tên bàn" into v_target_table_name
  from public."DSBAN"
  where "IDBAN" = v_target_id
  limit 1;

  select * into v_source_draft from public.pos_cart_drafts where table_id = v_source_id;
  select * into v_target_draft from public.pos_cart_drafts where table_id = v_target_id;

  if v_source_draft.table_id is not null then
    if v_target_draft.table_id is null then
      update public.pos_cart_drafts
      set table_id = v_target_id,
          version = version + 1,
          updated_by = coalesce(p_staff_id, updated_by),
          updated_at = now()
      where table_id = v_source_id;
    else
      v_merged_cart := coalesce(v_target_draft.cart, '[]'::jsonb) || coalesce(v_source_draft.cart, '[]'::jsonb);
      update public.pos_cart_drafts
      set cart = v_merged_cart,
          version = greatest(v_target_draft.version, v_source_draft.version) + 1,
          updated_by = coalesce(p_staff_id, updated_by),
          updated_at = now()
      where table_id = v_target_id;

      delete from public.pos_cart_drafts where table_id = v_source_id;
    end if;
  end if;

  if v_source_id <> 'Khách mua về' then
    update public."DSBAN" set "Trạng thái" = 'Trống' where "IDBAN" = v_source_id;
  end if;

  if v_target_id <> 'Khách mua về' then
    update public."DSBAN" set "Trạng thái" = 'Đang sử dụng' where "IDBAN" = v_target_id;
  end if;

  -- R-05: Cập nhật cả table_id lẫn table_name để KDS hiển thị đúng bàn mới
  update public.pos_orders
  set table_id = v_target_id,
      table_name = coalesce(nullif(trim(v_target_table_name), ''), table_name),
      updated_at = now()
  where table_id = v_source_id
    and payment_status = 'unpaid'
    and order_status in ('awaiting_confirmation', 'accepted');

  return jsonb_build_object(
    'success', true,
    'source_table_id', v_source_id,
    'target_table_id', v_target_id,
    'target_table_name', v_target_table_name
  );
exception when others then
  return jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
end;
$function$;

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS ENABLE & POLICIES)
-- ----------------------------------------------------------------------------

ALTER TABLE public."DSNV" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DSBAN" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DMHH" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."KHACHHANG" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."NHACUNGCAP" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."NGUYENLIEU" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CAUHINH" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."HOADON" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."HOADONDETAIL" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."NHAPXUATKHO" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."KIEMKEKHO" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."KHO_LEDGER" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_cart_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_otp_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sepay_processed_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rbac manage CAUHINH" ON public."CAUHINH" FOR ALL TO authenticated USING (is_admin_or_manager()) WITH CHECK (is_admin_or_manager());
CREATE POLICY "rbac select CAUHINH" ON public."CAUHINH" FOR SELECT TO authenticated USING (is_active_staff());
CREATE POLICY "public read DMHH" ON public."DMHH" FOR SELECT TO public USING (true);
CREATE POLICY "public read DSBAN" ON public."DSBAN" FOR SELECT TO public USING (true);
CREATE POLICY "admin manage DSNV" ON public."DSNV" FOR ALL TO authenticated USING (is_admin_or_manager()) WITH CHECK (is_admin_or_manager());
CREATE POLICY "staff read own or admin read all DSNV" ON public."DSNV" FOR SELECT TO authenticated USING ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM username)) = lower(TRIM(BOTH FROM COALESCE(((auth.jwt() -> 'user_metadata'::text) ->> 'username'::text), split_part(COALESCE((auth.jwt() ->> 'email'::text), ''::text), '@'::text, 1))))) OR (lower(TRIM(BOTH FROM COALESCE("Email", ''::text))) = lower(TRIM(BOTH FROM COALESCE((auth.jwt() ->> 'email'::text), ''::text))))));
CREATE POLICY "rbac admin manage HOADON" ON public."HOADON" FOR ALL TO authenticated USING (is_admin_or_manager()) WITH CHECK (is_admin_or_manager());
CREATE POLICY "rbac select HOADON" ON public."HOADON" FOR SELECT TO authenticated USING (is_cashier_or_higher());
CREATE POLICY "rbac admin manage HOADONDETAIL" ON public."HOADONDETAIL" FOR ALL TO authenticated USING (is_admin_or_manager()) WITH CHECK (is_admin_or_manager());
CREATE POLICY "rbac select HOADONDETAIL" ON public."HOADONDETAIL" FOR SELECT TO authenticated USING (is_cashier_or_higher());
CREATE POLICY "rbac admin manage KHACHHANG" ON public."KHACHHANG" FOR ALL TO authenticated USING (is_admin_or_manager()) WITH CHECK (is_admin_or_manager());
CREATE POLICY "rbac select KHACHHANG" ON public."KHACHHANG" FOR SELECT TO authenticated USING (is_cashier_or_higher());
CREATE POLICY "kho_ledger_admin_manager_select" ON public."KHO_LEDGER" FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM "DSNV" nv
  WHERE ((lower(COALESCE(nv."Email", ''::text)) = lower(COALESCE((auth.jwt() ->> 'email'::text), ''::text))) AND (lower(COALESCE(nv."Phân quyền", ''::text)) = ANY (ARRAY['admin'::text, 'quản trị viên'::text, 'quan tri vien'::text, 'giám đốc'::text, 'giam doc'::text, 'quản lý'::text, 'quan ly'::text, 'manager'::text, 'thủ kho'::text, 'thu kho'::text]))))));
CREATE POLICY "rbac manage KIEMKEKHO" ON public."KIEMKEKHO" FOR ALL TO authenticated USING ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text])))) WITH CHECK ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text]))));
CREATE POLICY "rbac manage NGUYENLIEU" ON public."NGUYENLIEU" FOR ALL TO authenticated USING ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text])))) WITH CHECK ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text]))));
CREATE POLICY "rbac select NGUYENLIEU" ON public."NGUYENLIEU" FOR SELECT TO authenticated USING (is_active_staff());
CREATE POLICY "rbac manage NHACUNGCAP" ON public."NHACUNGCAP" FOR ALL TO authenticated USING ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text])))) WITH CHECK ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text]))));
CREATE POLICY "rbac manage NHAPXUATKHO" ON public."NHAPXUATKHO" FOR ALL TO authenticated USING ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text])))) WITH CHECK ((is_admin_or_manager() OR (lower(TRIM(BOTH FROM current_staff_role())) = ANY (ARRAY['thủ kho'::text, 'thu kho'::text]))));
CREATE POLICY "authenticated all ai_audit_logs" ON public.ai_audit_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "admin read app settings" ON public.app_settings FOR SELECT TO authenticated USING (is_admin_or_manager());
CREATE POLICY "admin write app settings" ON public.app_settings FOR ALL TO authenticated USING (is_admin_or_manager()) WITH CHECK (is_admin_or_manager());
CREATE POLICY "staff can read cart drafts" ON public.pos_cart_drafts FOR SELECT TO authenticated USING (is_cashier_or_higher());
CREATE POLICY "staff can update cart drafts" ON public.pos_cart_drafts FOR UPDATE TO authenticated USING (is_cashier_or_higher()) WITH CHECK (is_cashier_or_higher());
CREATE POLICY "staff can write cart drafts" ON public.pos_cart_drafts FOR INSERT TO authenticated WITH CHECK (is_cashier_or_higher());
CREATE POLICY "staff can read pos orders" ON public.pos_orders FOR SELECT TO authenticated USING (is_active_staff());
CREATE POLICY "staff can update pos orders" ON public.pos_orders FOR UPDATE TO authenticated USING (is_active_staff()) WITH CHECK (is_active_staff());
