-- ============================================================================
-- Migration: Siết ràng buộc NOT NULL cho các cột khóa ngoại bắt buộc
-- Target: CHỈ chạy trên DB thí nghiệm / báo cáo (Ref: qhvgvoisewsssoouuinq)
-- ============================================================================

BEGIN;

DELETE FROM public."HOADONDETAIL" WHERE "IDHOADON" IS NULL;
DELETE FROM public."CAUHINH" WHERE "IDSP" IS NULL OR "IDNguyenLieu" IS NULL;

ALTER TABLE public."HOADONDETAIL"
  ALTER COLUMN "IDHOADON" SET NOT NULL;

ALTER TABLE public."CAUHINH"
  ALTER COLUMN "IDSP" SET NOT NULL,
  ALTER COLUMN "IDNguyenLieu" SET NOT NULL;

COMMIT;
