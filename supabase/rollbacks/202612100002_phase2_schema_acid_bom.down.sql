-- ============================================================================
-- ROLLBACK FOR 202612100002_phase2_schema_acid_bom.sql
-- ============================================================================

BEGIN;

-- 1. Xóa RPC hủy hóa đơn & hàm helper parse timestamp
DROP FUNCTION IF EXISTS public.pos_cancel_invoice(text, text, text);
DROP FUNCTION IF EXISTS public.h2_parse_flexible_timestamptz(text);

-- 2. Gỡ các ràng buộc Foreign Key đã thêm
ALTER TABLE public."HOADONDETAIL" DROP CONSTRAINT IF EXISTS fk_hoadondetail_hoadon;
ALTER TABLE public."HOADONDETAIL" DROP CONSTRAINT IF EXISTS fk_hoadondetail_dmhh;
ALTER TABLE public."CAUHINH" DROP CONSTRAINT IF EXISTS fk_cauhinh_dmhh;
ALTER TABLE public."CAUHINH" DROP CONSTRAINT IF EXISTS fk_cauhinh_nguyenlieu;
ALTER TABLE public.pos_orders DROP CONSTRAINT IF EXISTS fk_pos_orders_dsban;
ALTER TABLE public."KHO_LEDGER" DROP CONSTRAINT IF EXISTS fk_kho_ledger_nguyenlieu;

-- 3. Khôi phục giá trị Tổng tiền = Tạm tính (nếu cần hoàn nguyên về cấu trúc cũ)
UPDATE public."HOADON"
SET "Tổng tiền" = "Tạm tính"
WHERE "Tạm tính" IS NOT NULL;

-- 4. Xóa bảng sổ cái KHO_LEDGER & các index created_at
DROP TABLE IF EXISTS public."KHO_LEDGER";
DROP INDEX IF EXISTS public.idx_hoadon_created_at;
DROP INDEX IF EXISTS public.idx_nhapxuatkho_created_at;
DROP INDEX IF EXISTS public.idx_kiemkekho_created_at;
DROP INDEX IF EXISTS public.idx_khachhang_created_at;

-- 5. Gỡ các cột bổ sung (chỉ gỡ cột mới thêm ở Đợt 2)
ALTER TABLE public."HOADON"
  DROP COLUMN IF EXISTS "Tạm tính",
  DROP COLUMN IF EXISTS "Mã khách hàng",
  DROP COLUMN IF EXISTS "Tiền nợ",
  DROP COLUMN IF EXISTS "Trạng thái sử dụng bàn",
  DROP COLUMN IF EXISTS "Lý do hủy",
  DROP COLUMN IF EXISTS "Người hủy",
  DROP COLUMN IF EXISTS "Thời gian hủy",
  DROP COLUMN IF EXISTS created_at;

ALTER TABLE public."NGUYENLIEU"
  DROP COLUMN IF EXISTS "Số lượng tồn",
  DROP COLUMN IF EXISTS "Đơn giá nhập gần nhất";

ALTER TABLE public."DSBAN"
  DROP COLUMN IF EXISTS "Lịch sử bàn";

ALTER TABLE public."NHAPXUATKHO" DROP COLUMN IF EXISTS created_at;
ALTER TABLE public."KIEMKEKHO" DROP COLUMN IF EXISTS created_at;
ALTER TABLE public."KHACHHANG" DROP COLUMN IF EXISTS created_at;

COMMIT;
