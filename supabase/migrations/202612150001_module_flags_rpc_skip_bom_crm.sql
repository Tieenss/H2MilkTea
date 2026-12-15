-- ============================================================================
-- MIGRATION TÙY CHỌN: HỖ TRỢ CỜ skip_bom & skip_crm TRONG RPC pos_pay_order
-- VÀ pos_cancel_invoice PHỤC VỤ CHẾ ĐỘ ĐỒ ÁN TINH GỌN (CORE POS)
-- Lưu ý: Tầng API Next.js đã có sẵn cơ chế ngắt trừ/hoàn kho mà không bắt buộc
-- phải chạy nóng file này. Khi chạy file này trên Supabase thử nghiệm, cả luồng
-- bật/tắt Module Kho/BOM và CRM đều được thực thi nguyên tử 100% trong Postgres.
-- ============================================================================

BEGIN;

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
  v_skip_bom boolean := coalesce((payload->>'skip_bom')::boolean, false);
  v_skip_crm boolean := coalesce((payload->>'skip_crm')::boolean, false);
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

  IF v_table_id IS NOT NULL AND v_table_id <> 'Khách mua về' THEN
    PERFORM 1 FROM public."DSBAN" WHERE "IDBAN" = v_table_id FOR UPDATE;
  END IF;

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

  IF v_skip_crm THEN
    v_debt_amount := 0;
    v_customer_id := NULL;
    v_customer_name := 'Khách lẻ';
  ELSE
    v_debt_amount := greatest(0, coalesce((payload->>'debt_amount')::numeric, (v_invoice->>'Tiền nợ')::numeric, 0));
    v_customer_id := nullif(trim(coalesce(payload->>'customer_id', v_invoice->>'Mã khách hàng', '')), '');
    v_customer_name := coalesce(nullif(trim(v_invoice->>'Khách hàng'), ''), 'Khách lẻ');
  END IF;

  v_table_usage_status := coalesce(
    nullif(trim(v_invoice->>'Trạng thái sử dụng bàn'), ''),
    nullif(trim(v_invoice->>'Trạng thái sự dụng bàn'), ''),
    CASE WHEN v_table_id IS NULL OR v_table_id = 'Khách mua về' THEN 'Mang về' ELSE 'Đã trả bàn' END
  );

  INSERT INTO public."HOADON" (
    "IDHOADON", "IDBAN", "Nhân viên", "Khách hàng", "Mã khách hàng", "Ngày",
    "Tạm tính", "Tổng tiền", "VAT", "Giảm giá", "Khách trả", "Tiền thừa", "Tiền nợ",
    "Ghi chú", "Trạng thái", "Trạng thái sự dụng bàn", "Trạng thái sử dụng bàn",
    "Loại thanh toán", "Hóa đơn chi tiết", idempotency_key, created_at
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
        "IDHOADONDETAIL", "IDHOADON", "IDSP", "Tên sản phẩm",
        "Đơn vị tính", "Đơn giá", "Số lượng", "Thành tiền", "Ghi chú"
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

  -- Trừ kho BOM chỉ khi KHÔNG bật cờ v_skip_bom
  IF NOT v_skip_bom THEN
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
          id_nguyen_lieu, loai_bien_dong, so_luong_thay_doi,
          ton_truoc, ton_sau, don_gia, ref_type, ref_id, ghi_chu, nhan_vien
        ) VALUES (
          v_bom_row.id_nvl, 'BAN_HANG_BOM', -v_bom_row.total_used,
          v_ton_truoc, v_ton_sau, coalesce(v_mat_row."Đơn giá nhập gần nhất", 0),
          'HOADON', v_invoice_id, 'Trừ kho BOM tự động theo hóa đơn ' || v_invoice_id, v_staff_name
        );

        v_bom_deducted_count := v_bom_deducted_count + 1;
      END IF;
    END LOOP;
  END IF;

  -- Cập nhật CRM chỉ khi KHÔNG bật cờ v_skip_crm
  IF NOT v_skip_crm AND (v_customer_id IS NOT NULL OR (v_customer_name IS NOT NULL AND v_customer_name <> 'Khách lẻ')) THEN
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

  IF v_table_id IS NOT NULL AND v_table_id <> 'Khách mua về' THEN
    UPDATE public."DSBAN"
    SET "Trạng thái" = 'Trống'
    WHERE "IDBAN" = v_table_id;
  END IF;

  IF v_table_id IS NOT NULL THEN
    DELETE FROM public.pos_cart_drafts
    WHERE table_id = v_table_id;
  END IF;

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

DROP FUNCTION IF EXISTS public.pos_cancel_invoice(text, text, text);

CREATE OR REPLACE FUNCTION public.pos_cancel_invoice(
  p_invoice_id text,
  p_reason text DEFAULT 'Quản lý yêu cầu hủy hóa đơn',
  p_staff_name text DEFAULT 'Quản lý',
  p_skip_bom boolean DEFAULT false,
  p_skip_crm boolean DEFAULT false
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

  -- Chỉ hoàn kho BOM khi KHÔNG bật cờ p_skip_bom và hóa đơn có bút toán trừ kho KHO_LEDGER
  IF NOT coalesce(p_skip_bom, false) THEN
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
    END IF;
  END IF;

  -- Chỉ hoàn đảo CRM khi KHÔNG bật cờ p_skip_crm
  IF NOT coalesce(p_skip_crm, false) THEN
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
  END IF;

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

REVOKE ALL ON FUNCTION public.pos_pay_order(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_pay_order(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.pos_cancel_invoice(text, text, text, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_cancel_invoice(text, text, text, boolean, boolean) TO service_role;

COMMIT;
