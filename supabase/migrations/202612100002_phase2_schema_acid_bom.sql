-- ============================================================================
-- PHASE 2 (P0): CHUẨN HÓA CSDL, KHÓA NGOẠI (FK), TIMESTAMPTZ, KHO_LEDGER,
--               GIAO DỊCH ACID TRỪ KHO BOM (pos_pay_order) & HỦY ĐƠN HOÀN KHO (pos_cancel_invoice)
-- Target: Supabase DB Đồ án (exp/thesis-perfect — Ref: qhvgvoisewsssoouuinq)
-- Rollback: supabase/rollbacks/202612100002_phase2_schema_acid_bom.down.sql
-- ============================================================================

BEGIN;

-- ============================================================================
-- 2.2 HELPER CHUYỂN ĐỔI NGÀY TEXT SANG TIMESTAMPTZ AN TOÀN
-- ============================================================================
CREATE OR REPLACE FUNCTION public.h2_parse_flexible_timestamptz(p_raw text)
RETURNS timestamptz
LANGUAGE plpgsql
IMMUTABLE
AS $$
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
$$;

-- ============================================================================
-- 2.2 BỔ SUNG CỘT created_at TIMESTAMPTZ + BACKFILL + INDEX
-- ============================================================================
ALTER TABLE public."HOADON" ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public."NHAPXUATKHO" ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public."KIEMKEKHO" ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public."KHACHHANG" ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

UPDATE public."HOADON"
SET created_at = coalesce(public.h2_parse_flexible_timestamptz("Ngày"), created_at)
WHERE "Ngày" IS NOT NULL AND trim("Ngày") <> '';

UPDATE public."NHAPXUATKHO"
SET created_at = coalesce(public.h2_parse_flexible_timestamptz("NgayGiaoDich"), created_at)
WHERE "NgayGiaoDich" IS NOT NULL AND trim("NgayGiaoDich") <> '';

UPDATE public."KIEMKEKHO"
SET created_at = coalesce(public.h2_parse_flexible_timestamptz("NgayKiemKe"), created_at)
WHERE "NgayKiemKe" IS NOT NULL AND trim("NgayKiemKe") <> '';

UPDATE public."KHACHHANG"
SET created_at = coalesce(public.h2_parse_flexible_timestamptz("Ngày tạo"), created_at)
WHERE "Ngày tạo" IS NOT NULL AND trim("Ngày tạo") <> '';

CREATE INDEX IF NOT EXISTS idx_hoadon_created_at ON public."HOADON" (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nhapxuatkho_created_at ON public."NHAPXUATKHO" (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kiemkekho_created_at ON public."KIEMKEKHO" (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_khachhang_created_at ON public."KHACHHANG" (created_at DESC);

-- ============================================================================
-- 2.3 CHUẨN HÓA TỒN KHO NGUYENLIEU & TẠO SỔ CÁI KHO_LEDGER
-- ============================================================================
ALTER TABLE public."NGUYENLIEU"
  ADD COLUMN IF NOT EXISTS "Số lượng tồn" numeric(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "Đơn giá nhập gần nhất" numeric(12,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public."KHO_LEDGER" (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  id_nguyen_lieu text NOT NULL,
  loai_bien_dong text NOT NULL CHECK (
    loai_bien_dong IN ('BAN_HANG_BOM', 'HOAN_KHO_HUY_DON', 'NHAP_KHO', 'XUAT_KHO', 'KIEM_KE', 'DIEU_CHINH')
  ),
  so_luong_thay_doi numeric(12,3) NOT NULL,
  ton_truoc numeric(12,3) NOT NULL DEFAULT 0,
  ton_sau numeric(12,3) NOT NULL DEFAULT 0,
  don_gia numeric(12,2) NOT NULL DEFAULT 0,
  ref_type text,
  ref_id text,
  ghi_chu text,
  nhan_vien text
);

CREATE INDEX IF NOT EXISTS idx_kho_ledger_nvl_created
  ON public."KHO_LEDGER" (id_nguyen_lieu, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kho_ledger_ref
  ON public."KHO_LEDGER" (ref_type, ref_id);

ALTER TABLE public."KHO_LEDGER" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kho_ledger_admin_manager_select" ON public."KHO_LEDGER";
CREATE POLICY "kho_ledger_admin_manager_select"
  ON public."KHO_LEDGER"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public."DSNV" nv
      WHERE lower(coalesce(nv."Email", '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
        AND lower(coalesce(nv."Phân quyền", '')) IN (
          'admin', 'quản trị viên', 'quan tri vien', 'giám đốc', 'giam doc',
          'quản lý', 'quan ly', 'manager', 'thủ kho', 'thu kho'
        )
    )
  );

-- ============================================================================
-- 2.4 CHUẨN HÓA TÊN CỘT & TÁCH "Tạm tính" vs "Tổng tiền" (THỰC THU) TRÊN HOADON
-- ============================================================================
ALTER TABLE public."HOADON"
  ADD COLUMN IF NOT EXISTS "Tạm tính" numeric(14,2),
  ADD COLUMN IF NOT EXISTS "Mã khách hàng" text,
  ADD COLUMN IF NOT EXISTS "Tiền nợ" numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "Trạng thái sử dụng bàn" text,
  ADD COLUMN IF NOT EXISTS "Lý do hủy" text,
  ADD COLUMN IF NOT EXISTS "Người hủy" text,
  ADD COLUMN IF NOT EXISTS "Thời gian hủy" timestamptz;

-- Backfill idempotent: chỉ chuyển đổi cho các hóa đơn cũ chưa có "Tạm tính"
UPDATE public."HOADON"
SET
  "Tạm tính" = coalesce("Tổng tiền"::numeric, 0),
  "Tổng tiền" = greatest(0, coalesce("Tổng tiền"::numeric, 0) + coalesce("VAT"::numeric, 0) - coalesce("Giảm giá"::numeric, 0))
WHERE "Tạm tính" IS NULL;

-- Đồng bộ cột chính tả đúng "Trạng thái sử dụng bàn" từ cột cũ "Trạng thái sự dụng bàn"
UPDATE public."HOADON"
SET "Trạng thái sử dụng bàn" = coalesce(nullif(trim("Trạng thái sử dụng bàn"), ''), "Trạng thái sự dụng bàn"::text, 'Đã trả bàn')
WHERE "Trạng thái sử dụng bàn" IS NULL OR trim("Trạng thái sử dụng bàn") = '';

-- Bổ sung cột chính tả đúng "Lịch sử bàn" trên DSBAN (giữ tương thích cột cũ "Lịch sử  bàn" kiểu jsonb/text)
ALTER TABLE public."DSBAN"
  ADD COLUMN IF NOT EXISTS "Lịch sử bàn" text;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'DSBAN' AND column_name = 'Lịch sử  bàn'
  ) THEN
    EXECUTE 'UPDATE public."DSBAN" SET "Lịch sử bàn" = coalesce("Lịch sử bàn", "Lịch sử  bàn"::text) WHERE "Lịch sử bàn" IS NULL';
  END IF;
END $$;

-- Đảm bảo KHACHHANG có cột Công nợ & Lịch sử mua hàng cho giao dịch ACID
ALTER TABLE public."KHACHHANG"
  ADD COLUMN IF NOT EXISTS "Công nợ" numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "Lịch sử mua hàng" text;

-- ============================================================================
-- 2.1 CHUẨN HÓA KHÓA NGOẠI (FOREIGN KEYS) SAU KHI DỌN BẢN GHI MỒ CÔI
-- ============================================================================
-- Đảm bảo các cột đích có UNIQUE/PK trước khi gắn FK
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public."HOADON"'::regclass AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%"IDHOADON"%'
  ) THEN
    ALTER TABLE public."HOADON" ADD CONSTRAINT uq_hoadon_idhoadon UNIQUE ("IDHOADON");
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public."DMHH"'::regclass AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%"IDSP"%'
  ) THEN
    ALTER TABLE public."DMHH" ADD CONSTRAINT uq_dmhh_idsp UNIQUE ("IDSP");
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public."NGUYENLIEU"'::regclass AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%"IDNguyenLieu"%'
  ) THEN
    ALTER TABLE public."NGUYENLIEU" ADD CONSTRAINT uq_nguyenlieu_id UNIQUE ("IDNguyenLieu");
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public."DSBAN"'::regclass AND contype IN ('p', 'u')
      AND pg_get_constraintdef(oid) LIKE '%"IDBAN"%'
  ) THEN
    ALTER TABLE public."DSBAN" ADD CONSTRAINT uq_dsban_idban UNIQUE ("IDBAN");
  END IF;
END $$;

-- 1) Dọn bản ghi mồ côi trên HOADONDETAIL
DELETE FROM public."HOADONDETAIL" d
WHERE d."IDHOADON" IS NULL
   OR NOT EXISTS (SELECT 1 FROM public."HOADON" h WHERE h."IDHOADON" = d."IDHOADON");

ALTER TABLE public."HOADONDETAIL" ALTER COLUMN "IDSP" DROP NOT NULL;
UPDATE public."HOADONDETAIL" d
SET "IDSP" = NULL
WHERE d."IDSP" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public."DMHH" p WHERE p."IDSP" = d."IDSP");

-- 2) Dọn bản ghi mồ côi trên CAUHINH
DELETE FROM public."CAUHINH" c
WHERE c."IDSP" IS NULL
   OR c."IDNguyenLieu" IS NULL
   OR NOT EXISTS (SELECT 1 FROM public."DMHH" p WHERE p."IDSP" = c."IDSP")
   OR NOT EXISTS (SELECT 1 FROM public."NGUYENLIEU" n WHERE n."IDNguyenLieu" = c."IDNguyenLieu");

-- 3) Cho phép pos_orders.table_id nhận NULL (đơn mang về / bàn cũ đã xóa) và dọn mồ côi
ALTER TABLE public.pos_orders ALTER COLUMN table_id DROP NOT NULL;
UPDATE public.pos_orders o
SET table_id = NULL
WHERE o.table_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public."DSBAN" b WHERE b."IDBAN" = o.table_id);

-- 4) Gắn các ràng buộc FOREIGN KEY idempotent
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_hoadondetail_hoadon') THEN
    ALTER TABLE public."HOADONDETAIL"
      ADD CONSTRAINT fk_hoadondetail_hoadon
      FOREIGN KEY ("IDHOADON") REFERENCES public."HOADON"("IDHOADON")
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_hoadondetail_dmhh') THEN
    ALTER TABLE public."HOADONDETAIL"
      ADD CONSTRAINT fk_hoadondetail_dmhh
      FOREIGN KEY ("IDSP") REFERENCES public."DMHH"("IDSP")
      ON UPDATE CASCADE ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_cauhinh_dmhh') THEN
    ALTER TABLE public."CAUHINH"
      ADD CONSTRAINT fk_cauhinh_dmhh
      FOREIGN KEY ("IDSP") REFERENCES public."DMHH"("IDSP")
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_cauhinh_nguyenlieu') THEN
    ALTER TABLE public."CAUHINH"
      ADD CONSTRAINT fk_cauhinh_nguyenlieu
      FOREIGN KEY ("IDNguyenLieu") REFERENCES public."NGUYENLIEU"("IDNguyenLieu")
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_pos_orders_dsban') THEN
    ALTER TABLE public.pos_orders
      ADD CONSTRAINT fk_pos_orders_dsban
      FOREIGN KEY (table_id) REFERENCES public."DSBAN"("IDBAN")
      ON UPDATE CASCADE ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_kho_ledger_nguyenlieu') THEN
    ALTER TABLE public."KHO_LEDGER"
      ADD CONSTRAINT fk_kho_ledger_nguyenlieu
      FOREIGN KEY (id_nguyen_lieu) REFERENCES public."NGUYENLIEU"("IDNguyenLieu")
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;
END $$;

-- ============================================================================
-- 2.5 NÂNG CẤP RPC pos_pay_order: GIAO DỊCH ACID TRỪ KHO BOM + CỘNG ĐIỂM KH + POS_ORDERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.pos_pay_order(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- ============================================================================
-- 2.6 TẠO RPC pos_cancel_invoice: HỦY HÓA ĐƠN + HOÀN KHO BOM + TRỪ LẠI ĐIỂM KH
-- ============================================================================
CREATE OR REPLACE FUNCTION public.pos_cancel_invoice(
  p_invoice_id text,
  p_reason text DEFAULT 'Quản lý yêu cầu hủy hóa đơn',
  p_staff_name text DEFAULT 'Quản lý'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- ============================================================================
-- PHÂN QUYỀN CHẶT (GIỮ NGUYÊN NGUYÊN TẮC ĐỢT 1: CHỈ service_role ĐƯỢC GỌI RPC)
-- ============================================================================
REVOKE ALL ON FUNCTION public.pos_pay_order(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_pay_order(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.pos_cancel_invoice(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_cancel_invoice(text, text, text) TO service_role;

COMMIT;
