-- Phase B1: Harden pos_pay_order (R-01, R-02) & pos_transfer_table_cart (R-05)
-- 1. pos_pay_order:
--    - Khóa DSBAN + pos_cart_drafts chống thanh toán trùng từ 2 máy đồng thời
--    - Chặn trả về idempotent / ALREADY_SETTLED khi bàn hoặc đơn đã được thanh toán
--    - Cập nhật đồng bộ payment_status='paid', order_status='completed', kitchen_status='served'
--      cho cả linked_order_ids lẫn đơn unpaid cùng bàn, trả về settled_tracking_tokens
-- 2. pos_transfer_table_cart:
--    - Cập nhật cả table_id lẫn table_name từ DSBAN trong pos_orders để KDS hiển thị đúng bàn mới

alter table public.pos_orders add column if not exists expires_at timestamptz;

create or replace function public.pos_pay_order(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_idempotency_key text;
  v_invoice jsonb;
  v_details jsonb;
  v_table_id text;
  v_invoice_id text;
  v_existing_id text;
  v_detail record;
  v_linked_orders jsonb;
  v_linked_ids text[];
  v_paid_invoice_id text;
  v_table_status text;
  v_has_draft boolean := false;
  v_has_unpaid_order boolean := false;
  v_recent_invoice_id text;
  v_settled_tokens jsonb := '[]'::jsonb;
  v_detail_col_type text;
begin
  v_idempotency_key := nullif(trim(payload->>'idempotency_key'), '');
  v_invoice := payload->'invoice';
  v_details := payload->'details';
  v_table_id := nullif(trim(payload->>'table_id'), '');
  v_linked_orders := payload->'linked_order_ids';

  if v_invoice is null then
    return jsonb_build_object('success', false, 'error', 'Thiếu thông tin hóa đơn');
  end if;

  v_invoice_id := trim(v_invoice->>'IDHOADON');
  if v_invoice_id is null or v_invoice_id = '' then
    return jsonb_build_object('success', false, 'error', 'Thiếu mã hóa đơn IDHOADON');
  end if;

  -- 1. Kiểm tra Idempotency nhanh trước khi khóa
  if v_idempotency_key is not null then
    select "IDHOADON" into v_existing_id
    from public."HOADON"
    where idempotency_key = v_idempotency_key
    limit 1;

    if v_existing_id is not null then
      return jsonb_build_object(
        'success', true,
        'invoice_id', v_existing_id,
        'idempotent', true,
        'settled_tracking_tokens', '[]'::jsonb,
        'message', 'Hóa đơn đã được xử lý trước đó'
      );
    end if;
  end if;

  -- 2. Khóa bàn & draft theo thứ tự cố định chống race condition khi 2 máy bấm đồng thời
  if v_table_id is not null then
    perform 1 from public."DSBAN" where "IDBAN" = v_table_id for update;
    perform 1 from public.pos_cart_drafts where table_id = v_table_id for update;
  end if;

  -- 2.1 Kiểm tra lại idempotency_key sau khi giữ khóa
  if v_idempotency_key is not null then
    select "IDHOADON" into v_existing_id
    from public."HOADON"
    where idempotency_key = v_idempotency_key
    limit 1;

    if v_existing_id is not null then
      return jsonb_build_object(
        'success', true,
        'invoice_id', v_existing_id,
        'idempotent', true,
        'settled_tracking_tokens', '[]'::jsonb,
        'message', 'Hóa đơn đã được xử lý trước đó'
      );
    end if;
  end if;

  -- Chuẩn hóa danh sách linked_order_ids nếu có
  if v_linked_orders is not null and jsonb_typeof(v_linked_orders) = 'array' then
    select coalesce(array_agg(val), array[]::text[])
    into v_linked_ids
    from jsonb_array_elements_text(v_linked_orders) as val
    where nullif(trim(val), '') is not null;
  else
    v_linked_ids := array[]::text[];
  end if;

  -- 2.2 Chặn trùng theo linked_order_ids nếu đơn liên kết đã được thiết bị khác thanh toán
  if array_length(v_linked_ids, 1) > 0 then
    select invoice_id into v_paid_invoice_id
    from public.pos_orders
    where (id::text = any(v_linked_ids) or tracking_token = any(v_linked_ids))
      and payment_status = 'paid'
      and invoice_id is not null
    order by updated_at desc
    limit 1;

    if v_paid_invoice_id is not null then
      return jsonb_build_object(
        'success', true,
        'invoice_id', v_paid_invoice_id,
        'idempotent', true,
        'settled_tracking_tokens', '[]'::jsonb,
        'message', 'Đơn hàng đã được thanh toán bởi thiết bị khác.'
      );
    end if;
  end if;

  -- 2.3 Chặn 2 thiết bị dùng 2 invoiceId/idempotencyKey khác nhau thanh toán cùng 1 bàn tại chỗ
  if v_table_id is not null and v_table_id <> 'Khách mua về' then
    select "Trạng thái" into v_table_status
    from public."DSBAN"
    where "IDBAN" = v_table_id;

    select exists(select 1 from public.pos_cart_drafts where table_id = v_table_id)
    into v_has_draft;

    select exists(
      select 1 from public.pos_orders
      where table_id = v_table_id and payment_status = 'unpaid'
    )
    into v_has_unpaid_order;

    if v_table_status = 'Trống' and not v_has_draft and not v_has_unpaid_order then
      select invoice_id into v_recent_invoice_id
      from public.pos_orders
      where table_id = v_table_id
        and payment_status = 'paid'
        and invoice_id is not null
        and updated_at >= now() - interval '5 minutes'
      order by updated_at desc
      limit 1;

      return jsonb_build_object(
        'success', false,
        'code', 'ALREADY_SETTLED',
        'invoice_id', v_recent_invoice_id,
        'error', 'Bàn này đã được thanh toán hoặc không còn đơn đang mở.'
      );
    end if;
  end if;

  -- 3. Insert hóa đơn chính
  insert into public."HOADON" (
    "IDHOADON",
    "IDBAN",
    "Nhân viên",
    "Khách hàng",
    "Ngày",
    "Tổng tiền",
    "VAT",
    "Giảm giá",
    "Khách trả",
    "Tiền thừa",
    "Ghi chú",
    "Trạng thái",
    "Trạng thái sự dụng bàn",
    "Loại thanh toán",
    idempotency_key
  ) values (
    v_invoice_id,
    coalesce(v_invoice->>'IDBAN', v_table_id, ''),
    coalesce(v_invoice->>'Nhân viên', ''),
    coalesce(v_invoice->>'Khách hàng', 'Khách lẻ'),
    coalesce(v_invoice->>'Ngày', to_char(now(), 'MM/DD/YYYY HH24:MI:SS')),
    coalesce((v_invoice->>'Tổng tiền')::numeric, 0),
    coalesce((v_invoice->>'VAT')::numeric, 0),
    coalesce((v_invoice->>'Giảm giá')::numeric, 0),
    coalesce((v_invoice->>'Khách trả')::numeric, 0),
    coalesce((v_invoice->>'Tiền thừa')::numeric, 0),
    v_invoice->>'Ghi chú',
    coalesce(v_invoice->>'Trạng thái', 'Đã thanh toán'),
    coalesce(v_invoice->>'Trạng thái sự dụng bàn', v_invoice->>'Trạng thái sử dụng bàn', 'Tại bàn'),
    coalesce(v_invoice->>'Loại thanh toán', 'Tiền mặt'),
    v_idempotency_key
  );

  -- Tương thích cả DB định nghĩa cột "Hóa đơn chi tiết" kiểu jsonb, json hoặc text
  select data_type into v_detail_col_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'HOADON'
    and column_name = 'Hóa đơn chi tiết'
  limit 1;

  if v_detail_col_type = 'jsonb' then
    execute 'update public."HOADON" set "Hóa đơn chi tiết" = $1 where "IDHOADON" = $2'
      using coalesce(v_invoice->'Hóa đơn chi tiết', '""'::jsonb), v_invoice_id;
  elsif v_detail_col_type = 'json' then
    execute 'update public."HOADON" set "Hóa đơn chi tiết" = $1 where "IDHOADON" = $2'
      using coalesce(v_invoice->'Hóa đơn chi tiết', '""'::jsonb)::json, v_invoice_id;
  elsif v_detail_col_type is not null then
    execute 'update public."HOADON" set "Hóa đơn chi tiết" = $1 where "IDHOADON" = $2'
      using v_invoice->>'Hóa đơn chi tiết', v_invoice_id;
  end if;

  -- 4. Insert các chi tiết hóa đơn (an toàn idempotent theo PK)
  if v_details is not null and jsonb_typeof(v_details) = 'array' then
    for v_detail in
      select * from jsonb_to_recordset(v_details) as x(
        "IDHOADONDETAIL" text,
        "IDSP" text,
        "Tên sản phẩm" text,
        "Đơn vị tính" text,
        "Đơn giá" numeric,
        "Số lượng" numeric,
        "Thành tiền" numeric,
        "Ghi chú" text
      )
    loop
      insert into public."HOADONDETAIL" (
        "IDHOADONDETAIL",
        "IDHOADON",
        "IDSP",
        "Tên sản phẩm",
        "Đơn vị tính",
        "Đơn giá",
        "Số lượng",
        "Thành tiền",
        "Ghi chú"
      ) values (
        coalesce(v_detail."IDHOADONDETAIL", v_invoice_id || '_' || coalesce(v_detail."IDSP", gen_random_uuid()::text)),
        v_invoice_id,
        coalesce(v_detail."IDSP", ''),
        coalesce(v_detail."Tên sản phẩm", ''),
        coalesce(v_detail."Đơn vị tính", 'Ly'),
        coalesce(v_detail."Đơn giá", 0),
        coalesce(v_detail."Số lượng", 1),
        coalesce(v_detail."Thành tiền", 0),
        v_detail."Ghi chú"
      )
      on conflict ("IDHOADONDETAIL") do nothing;
    end loop;
  end if;

  -- 5. Cập nhật trạng thái bàn về 'Trống'
  if v_table_id is not null and v_table_id <> 'Khách mua về' then
    update public."DSBAN"
    set "Trạng thái" = 'Trống'
    where "IDBAN" = v_table_id;
  end if;

  -- 6. Xóa draft giỏ hàng của bàn
  if v_table_id is not null then
    delete from public.pos_cart_drafts
    where table_id = v_table_id;
  end if;

  -- 7. R-01: Đồng bộ pos_orders sang paid + completed + served cho cả linked_order_ids và đơn unpaid cùng bàn
  with updated_orders as (
    update public.pos_orders
    set payment_status = 'paid',
        order_status = 'completed',
        kitchen_status = 'served',
        payment_method = coalesce(v_invoice->>'Loại thanh toán', 'Tiền mặt'),
        invoice_id = v_invoice_id,
        updated_at = now()
    where (
        array_length(v_linked_ids, 1) > 0
        and (id::text = any(v_linked_ids) or tracking_token = any(v_linked_ids))
      )
      or (
        v_table_id is not null
        and v_table_id <> 'Khách mua về'
        and table_id = v_table_id
        and payment_status = 'unpaid'
      )
    returning tracking_token
  )
  select coalesce(jsonb_agg(distinct tracking_token) filter (where tracking_token is not null), '[]'::jsonb)
  into v_settled_tokens
  from updated_orders;

  return jsonb_build_object(
    'success', true,
    'invoice_id', v_invoice_id,
    'idempotent', false,
    'settled_tracking_tokens', v_settled_tokens
  );
exception when unique_violation then
  if v_idempotency_key is not null then
    select "IDHOADON" into v_existing_id
    from public."HOADON"
    where idempotency_key = v_idempotency_key
    limit 1;
    if v_existing_id is not null then
      return jsonb_build_object(
        'success', true,
        'invoice_id', v_existing_id,
        'idempotent', true,
        'settled_tracking_tokens', '[]'::jsonb,
        'message', 'Hóa đơn đã được xử lý trước đó'
      );
    end if;
  end if;
  return jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
when others then
  return jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
end;
$$;

create or replace function public.pos_transfer_table_cart(
  p_source_table_id text,
  p_target_table_id text,
  p_staff_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
$$;

grant execute on function public.pos_pay_order(jsonb) to authenticated;
grant execute on function public.pos_pay_order(jsonb) to service_role;
grant execute on function public.pos_transfer_table_cart(text, text, uuid) to authenticated;
grant execute on function public.pos_transfer_table_cart(text, text, uuid) to service_role;
