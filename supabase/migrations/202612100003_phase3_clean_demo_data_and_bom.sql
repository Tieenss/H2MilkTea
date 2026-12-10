-- ============================================================================
-- PHASE 3 (P0): LÀM SẠCH DỮ LIỆU WEB DEMO ĐỒ ÁN, PHỦ BOM & ĐỒNG BỘ KHÁCH HÀNG
-- Target: CHỈ CHẠY TRÊN SUPABASE DB ĐỒ ÁN (Ref: qhvgvoisewsssoouuinq)
-- Tuyệt đối KHÔNG chạy trên DB Production của quán thực tế!
-- ============================================================================

BEGIN;

-- 1. (3.9) Dọn sạch tài khoản QA / test rác trong DSNV (giữ lại các vai trò vận hành chuẩn)
DELETE FROM public."DSNV"
WHERE lower(username) LIKE 'qa_subagent_%'
   OR lower(username) LIKE 'test_%'
   OR lower(username) IN ('android', 'ios', 'linux', 'tiengame2k5', 'probe_user', 'probe_reg_999');

-- 2. (3.6) Dọn các đơn bếp mẫu cũ tồn đọng (> 7 ngày) đang kẹt trạng thái queued/preparing
UPDATE public.pos_orders
SET kitchen_status = 'served',
    order_status = 'completed',
    updated_at = now()
WHERE created_at < now() - interval '7 days'
  AND kitchen_status IN ('queued', 'preparing', 'ready')
  AND order_status NOT IN ('cancelled', 'rejected');

-- 3. (3.8) Chuẩn hóa đơn vị tính trên DMHH (Hướng dương -> Đĩa; đồ uống -> Ly)
UPDATE public."DMHH"
SET "Đơn vị tính" = 'Đĩa'
WHERE lower(coalesce("Tên sản phẩm", '')) LIKE '%hướng dương%';

UPDATE public."DMHH"
SET "Đơn vị tính" = 'Ly'
WHERE lower(coalesce("Loại sản phẩm", '')) NOT IN ('ăn vặt', 'bánh ngọt', 'đồ ăn', 'món ăn vặt', 'bánh')
  AND lower(coalesce("Đơn vị tính", '')) IN ('', 'cái', 'chiếc', 'cốc');

-- 4. (3.2 & 3.3) Đảm bảo nguyên liệu có đơn giá nhập gần nhất & tồn kho khởi tạo hợp lý (chỉ bổ sung nếu đang = 0)
UPDATE public."NGUYENLIEU"
SET "Đơn giá nhập gần nhất" = CASE
    WHEN lower(coalesce("Đơn vị tính", '')) LIKE '%kg%' THEN 85000
    WHEN lower(coalesce("Đơn vị tính", '')) LIKE '%lít%' OR lower(coalesce("Đơn vị tính", '')) = 'l' THEN 38000
    WHEN lower(coalesce("Đơn vị tính", '')) LIKE '%hộp%' THEN 32000
    WHEN lower(coalesce("Đơn vị tính", '')) LIKE '%chai%' THEN 45000
    ELSE 25000
  END
WHERE coalesce("Đơn giá nhập gần nhất", 0) = 0;

UPDATE public."NGUYENLIEU"
SET "Số lượng tồn" = greatest(coalesce("Số lượng cảnh báo", 5) * 3, 15)
WHERE coalesce("Số lượng tồn", 0) = 0;

-- 5. (3.2) Bổ sung định mức BOM cơ bản cho các món đồ uống đang hoạt động chưa có BOM trong CAUHINH
-- Sử dụng trực tiếp các mã nguyên liệu đang tồn tại trong NGUYENLIEU để đảm bảo 100% thỏa mãn FK
DO $$
DECLARE
  v_tra_id text;
  v_tra_name text;
  v_tra_unit text;
  v_duong_id text;
  v_duong_name text;
  v_duong_unit text;
  v_sua_id text;
  v_sua_name text;
  v_sua_unit text;
  v_prod record;
BEGIN
  SELECT "IDNguyenLieu", "Tên nguyên liệu", "Đơn vị tính"
  INTO v_tra_id, v_tra_name, v_tra_unit
  FROM public."NGUYENLIEU"
  WHERE lower("Tên nguyên liệu") LIKE '%trà%' OR lower("Tên nguyên liệu") LIKE '%cà phê%'
  ORDER BY "IDNguyenLieu" LIMIT 1;

  SELECT "IDNguyenLieu", "Tên nguyên liệu", "Đơn vị tính"
  INTO v_duong_id, v_duong_name, v_duong_unit
  FROM public."NGUYENLIEU"
  WHERE lower("Tên nguyên liệu") LIKE '%đường%' OR lower("Tên nguyên liệu") LIKE '%siro%'
  ORDER BY "IDNguyenLieu" LIMIT 1;

  SELECT "IDNguyenLieu", "Tên nguyên liệu", "Đơn vị tính"
  INTO v_sua_id, v_sua_name, v_sua_unit
  FROM public."NGUYENLIEU"
  WHERE lower("Tên nguyên liệu") LIKE '%sữa%'
  ORDER BY "IDNguyenLieu" LIMIT 1;

  FOR v_prod IN
    SELECT p."IDSP", p."Tên sản phẩm", p."Loại sản phẩm"
    FROM public."DMHH" p
    WHERE coalesce(p."Trạng thái", 'Hoạt động') = 'Hoạt động'
      AND lower(coalesce(p."Loại sản phẩm", '')) NOT IN ('ăn vặt', 'bánh ngọt', 'đồ ăn', 'món ăn vặt', 'bánh')
      AND NOT EXISTS (
        SELECT 1 FROM public."CAUHINH" c WHERE c."IDSP" = p."IDSP"
      )
  LOOP
    IF v_tra_id IS NOT NULL THEN
      INSERT INTO public."CAUHINH" (
        "IDCauHinh", "IDSP", "IDNguyenLieu", "Tên sản phẩm", "Tên nguyên liệu",
        "Số lượng cần", "Đơn vị sử dụng", "Đơn vị gốc", "Hệ số quy đổi", "Số lượng quy đổi",
        "Ghi chú", "Trạng thái", "Loại cấu hình"
      ) VALUES (
        'BOM_' || v_prod."IDSP" || '_' || v_tra_id,
        v_prod."IDSP", v_tra_id, v_prod."Tên sản phẩm", v_tra_name,
        15, 'g', coalesce(v_tra_unit, 'Kg'), 1000, 0.015,
        'Định mức chuẩn Đợt 3', 'Hoạt động', 'Cơ bản'
      ) ON CONFLICT DO NOTHING;
    END IF;

    IF v_duong_id IS NOT NULL THEN
      INSERT INTO public."CAUHINH" (
        "IDCauHinh", "IDSP", "IDNguyenLieu", "Tên sản phẩm", "Tên nguyên liệu",
        "Số lượng cần", "Đơn vị sử dụng", "Đơn vị gốc", "Hệ số quy đổi", "Số lượng quy đổi",
        "Ghi chú", "Trạng thái", "Loại cấu hình"
      ) VALUES (
        'BOM_' || v_prod."IDSP" || '_' || v_duong_id,
        v_prod."IDSP", v_duong_id, v_prod."Tên sản phẩm", v_duong_name,
        25, 'ml', coalesce(v_duong_unit, 'Lít'), 1000, 0.025,
        'Định mức chuẩn Đợt 3', 'Hoạt động', 'Cơ bản'
      ) ON CONFLICT DO NOTHING;
    END IF;

    IF v_sua_id IS NOT NULL AND (
      lower(coalesce(v_prod."Loại sản phẩm", '')) LIKE '%sữa%'
      OR lower(coalesce(v_prod."Tên sản phẩm", '')) LIKE '%sữa%'
      OR lower(coalesce(v_prod."Tên sản phẩm", '')) LIKE '%bạc xỉu%'
    ) THEN
      INSERT INTO public."CAUHINH" (
        "IDCauHinh", "IDSP", "IDNguyenLieu", "Tên sản phẩm", "Tên nguyên liệu",
        "Số lượng cần", "Đơn vị sử dụng", "Đơn vị gốc", "Hệ số quy đổi", "Số lượng quy đổi",
        "Ghi chú", "Trạng thái", "Loại cấu hình"
      ) VALUES (
        'BOM_' || v_prod."IDSP" || '_' || v_sua_id,
        v_prod."IDSP", v_sua_id, v_prod."Tên sản phẩm", v_sua_name,
        40, 'ml', coalesce(v_sua_unit, 'Hộp'), 1000, 0.040,
        'Định mức chuẩn Đợt 3', 'Hoạt động', 'Cơ bản'
      ) ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END $$;

-- 6. (3.9) Đồng bộ lại Tổng chi tiêu KHACHHANG khớp 100% với tổng thực thu HOADON (không tính đơn Đã hủy)
UPDATE public."KHACHHANG" kh
SET "Tổng chi tiêu" = coalesce((
  SELECT sum(greatest(0, coalesce(hd."Tổng tiền"::numeric, 0)))
  FROM public."HOADON" hd
  WHERE coalesce(trim(hd."Trạng thái"), '') <> 'Đã hủy'
    AND (
      (nullif(trim(coalesce(hd."Mã khách hàng", '')), '') IS NOT NULL AND trim(hd."Mã khách hàng") = kh."IDKHACHHANG")
      OR (nullif(trim(coalesce(hd."Mã khách hàng", '')), '') IS NULL AND trim(coalesce(hd."Khách hàng", '')) = trim(kh."Tên khách hàng"))
    )
), 0);

COMMIT;
