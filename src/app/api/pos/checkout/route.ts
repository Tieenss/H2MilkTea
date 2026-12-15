import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff } from '@/lib/supabase/server';
import dmhhData from '@/data/DMHH.json';
import { parseFlexibleDecimal, validateDiscountInput } from '@/utils/numberValidation';
import { canOperatePos, resolveStaffAccess } from '@/lib/auth/rbac';
import { isGlobalFeatureEnabled } from '@/lib/settings/featureFlags';
import { fetchServerFeatureConfig } from '@/lib/settings/serverFeatureFlags';

interface CheckoutBody {
  tableId?: string;
  tableName?: string;
  invoiceId?: string;
  employee?: string;
  totalAmount?: number;
  paymentForm?: {
    customer?: string;
    customerId?: string;
    discount?: number;
    paidAmount?: number;
    note?: string;
    paymentType?: string;
    debtAmount?: number;
    totalAmount?: number;
  };
  cart?: Array<{
    id: string;
    name: string;
    price: number;
    quantity: number;
    unit?: string;
    size?: string;
    toppings?: Array<string | { name: string; price?: number }>;
    note?: string;
  }>;
  items?: Array<any>;
  invoice?: any;
  details?: any[];
  orderIds?: string[];
  linkedOrderIds?: string[];
  idempotencyKey?: string;
}

const SERVER_TOPPING_CATALOG: ReadonlyArray<{ aliases: string[]; price: number }> = [
  { aliases: ['trân châu đen', 'trân châu đen (+5k)'], price: 5000 },
  { aliases: ['trân châu trắng', 'trân châu trắng (+5k)'], price: 5000 },
  { aliases: ['trân châu đường đen', 'trân châu đường đen (+7k)'], price: 7000 },
  { aliases: ['kem cheese macchiato', 'kem cheese macchiato (+10k)', 'kem cheese'], price: 10000 },
  { aliases: ['thạch củ năng', 'thạch củ năng (+5k)'], price: 5000 },
  { aliases: ['thạch dừa', 'thạch dừa (+5k)'], price: 5000 },
  { aliases: ['pudding trứng', 'pudding trứng (+7k)', 'pudding trứng (+5k)'], price: 7000 },
  { aliases: ['đào miếng', 'đào miếng (+8k)'], price: 8000 },
  { aliases: ['sương sáo', 'sương sáo (+5k)'], price: 5000 },
];

const FOOD_CATEGORIES = new Set(['ăn vặt', 'bánh ngọt', 'đồ ăn', 'món ăn vặt', 'bánh']);

const productCatalogMap = new Map<string, { name: string; unit: string; price: number; category: string }>();
if (Array.isArray(dmhhData)) {
  for (const item of dmhhData as any[]) {
    const id = String(item?.IDSP || '').trim();
    if (id) {
      productCatalogMap.set(id, {
        name: String(item?.['Tên sản phẩm'] || '').trim(),
        unit: String(item?.['Đơn vị tính'] || 'Ly').trim() || 'Ly',
        price: Number(item?.['Đơn giá'] ?? 0) || 0,
        category: String(item?.['Loại sản phẩm'] || '').trim(),
      });
    }
  }
}

function resolveServerToppingPrice(rawName: string): number {
  const normalized = String(rawName || '')
    .trim()
    .toLowerCase()
    .replace(/\s*\(\+\d+k\)\s*$/i, '')
    .trim();
  if (!normalized) return 0;
  for (const entry of SERVER_TOPPING_CATALOG) {
    if (entry.aliases.some((alias) => alias === normalized || alias.startsWith(normalized))) {
      return entry.price;
    }
  }
  return 0;
}

function computeServerItemUnitPrice(
  basePrice: number,
  category: string,
  item: any,
  matchedCartItem: any,
  itemNote: string
): number {
  const isFood = FOOD_CATEGORIES.has(String(category || '').trim().toLowerCase());
  if (isFood) return basePrice;

  const rawSize = String(item?.size ?? matchedCartItem?.size ?? '').trim().toUpperCase();
  const hasSizeLNote = /\bsize\s*l\b/i.test(itemNote);
  const sizeAdjust = rawSize === 'L' || hasSizeLNote ? 5000 : 0;

  let toppingsAdjust = 0;
  const rawToppings = Array.isArray(item?.toppings)
    ? item.toppings
    : Array.isArray(matchedCartItem?.toppings)
      ? matchedCartItem.toppings
      : [];

  if (rawToppings.length > 0) {
    const seen = new Set<string>();
    for (const top of rawToppings) {
      const tName = typeof top === 'string' ? top : top?.name;
      const cleanKey = String(tName || '')
        .trim()
        .toLowerCase()
        .replace(/\s*\(\+\d+k\)\s*$/i, '')
        .trim();
      if (!cleanKey || seen.has(cleanKey)) continue;
      seen.add(cleanKey);
      toppingsAdjust += resolveServerToppingPrice(cleanKey);
    }
  } else if (itemNote) {
    const lowerNote = itemNote.toLowerCase();
    for (const entry of SERVER_TOPPING_CATALOG) {
      const primary = entry.aliases[0];
      if (lowerNote.includes(primary)) {
        toppingsAdjust += entry.price;
      }
    }
  }

  return basePrice + sizeAdjust + toppingsAdjust;
}

function isMissingColumnError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const message = String(err.message || '').toLowerCase();
  const details = String(err.details || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    message.includes('idempotency_key') ||
    message.includes('column') ||
    details.includes('idempotency_key')
  );
}

function formatDate(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const year = date.getFullYear();
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  return `${month}/${day}/${year} ${hours}:${minutes}:${seconds}`;
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 });
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' }, { status: 503 });
    }

    // Kiểm tra quyền nhân sự thanh toán POS ngay trước khi xử lý payload (chặn Pha chế, tài khoản chưa duyệt hoặc không có quyền POS)
    const staffAccess = await resolveStaffAccess(supabase, staff as any);
    if (!canOperatePos(staffAccess)) {
      return NextResponse.json(
        { success: false, error: 'Tài khoản không có quyền thực hiện thanh toán tại quầy POS.' },
        { status: 403 }
      );
    }

    const body: CheckoutBody = await request.json();
    const tableId = body.tableId || body.invoice?.['Mã bàn'] || body.invoice?.IDBAN || '';
    const tableName = body.tableName || body.invoice?.['Bàn'] || '';
    const invoiceId = String(body.invoiceId || body.invoice?.IDHOADON || body.invoice?.IDHD || '').trim();
    const paymentForm = body.paymentForm;
    const rawCart = body.cart || body.items || [];
    const idempotencyKey = body.idempotencyKey || body.invoice?.idempotency_key;
    const rawLinked = body.linkedOrderIds || body.orderIds;
    const linkedOrderIds: string[] = Array.isArray(rawLinked) ? rawLinked : [];

    if (!invoiceId) {
      return NextResponse.json({ success: false, error: 'Thiếu mã hóa đơn.' }, { status: 400 });
    }
    if (!Array.isArray(rawCart) || rawCart.length === 0) {
      return NextResponse.json({ success: false, error: 'Giỏ hàng trống.' }, { status: 400 });
    }

    // Đọc cấu hình Feature Flags trước để quyết định có truy vấn/trừ Kho BOM & CRM hay không
    const featureConfig = await fetchServerFeatureConfig(supabase);
    const isInventoryEnabled = isGlobalFeatureEnabled('module_inventory', featureConfig);
    const isBomEnabled =
      isInventoryEnabled && isGlobalFeatureEnabled('module_bom_recipe', featureConfig);
    const isCrmEnabled = isGlobalFeatureEnabled('module_crm', featureConfig);

    // Truy vấn danh mục cần thiết từ Supabase (bỏ qua CAUHINH/NGUYENLIEU khi tắt BOM, bỏ qua KHACHHANG khi tắt CRM)
    const [
      { data: liveDmhh },
      { data: liveCauhinh },
      { data: liveNguyenlieu },
      { data: liveDsnv },
      { data: liveKhachhang },
    ] = await Promise.all([
      supabase.from('DMHH').select('*'),
      isBomEnabled ? supabase.from('CAUHINH').select('*') : Promise.resolve({ data: [] }),
      isBomEnabled ? supabase.from('NGUYENLIEU').select('*') : Promise.resolve({ data: [] }),
      supabase.from('DSNV').select('username, "Họ và Tên", Email, "Phân quyền"'),
      isCrmEnabled
        ? supabase
            .from('KHACHHANG')
            .select(
              'IDKHACHHANG, "Tên khách hàng", "Số điện thoại", "Loại khách hàng", "Điểm tích lũy", "Tổng chi tiêu", "Công nợ", "Lịch sử mua hàng", "Hóa đơn liên quan"'
            )
        : Promise.resolve({ data: [] }),
    ]);

    const staffName = staff.user_metadata?.name || staff.user_metadata?.username || staff.email || 'Thu ngân';
    const rawCustomer =
      paymentForm?.customer || body.invoice?.['Khách hàng'] || body.invoice?.['Tên khách hàng'] || 'Khách lẻ';
    const customer = isCrmEnabled ? rawCustomer : 'Khách lẻ';
    const customerId = isCrmEnabled
      ? String(paymentForm?.customerId || body.invoice?.['Mã khách hàng'] || '').trim()
      : '';
    const customerPhone = isCrmEnabled ? String(body.invoice?.['Số điện thoại'] || '').trim() : '';

    const staffEmailLower = String(staff.email || '').toLowerCase().trim();
    const staffEmailPrefix = staffEmailLower.includes('@') ? staffEmailLower.split('@')[0] : staffEmailLower;
    const staffUsernameLower = String(staff.user_metadata?.username || (staff as any).username || '').toLowerCase().trim();
    const matchedDsnvStaff = Array.isArray(liveDsnv)
      ? liveDsnv.find((nv: any) => {
          const nvUser = String(nv?.username || '').toLowerCase().trim();
          const nvEmail = String(nv?.Email || nv?.email || '').toLowerCase().trim();
          return (
            (staffUsernameLower && nvUser === staffUsernameLower) ||
            (staffEmailPrefix && nvUser === staffEmailPrefix) ||
            (staffEmailLower && nvEmail === staffEmailLower)
          );
        })
      : null;

    const dsnvStaffName = String(matchedDsnvStaff?.['Họ và Tên'] || '').trim();
    const rawMetaName = String(staff.user_metadata?.name || staff.user_metadata?.fullName || (staff as any).fullName || '').trim();
    const authoritativeStaffName = dsnvStaffName || rawMetaName;
    const clientStaffName = String(
      body.invoice?.['Nhân viên'] || body.invoice?.['Thu ngân'] || body.employee || ''
    ).trim();
    const resolvedEmployeeName = authoritativeStaffName || clientStaffName || staffName;

    const resolvedCatalogMap = new Map<string, { name: string; unit: string; price: number; category: string }>(
      productCatalogMap
    );
    if (Array.isArray(liveDmhh) && liveDmhh.length > 0) {
      for (const item of liveDmhh as any[]) {
        const id = String(item?.IDSP || '').trim();
        if (id) {
          const fallbackEntry = resolvedCatalogMap.get(id);
          const dbPrice = Number(item?.['Đơn giá']);
          resolvedCatalogMap.set(id, {
            name: String(item?.['Tên sản phẩm'] || fallbackEntry?.name || '').trim(),
            unit: String(item?.['Đơn vị tính'] || fallbackEntry?.unit || 'Ly').trim() || 'Ly',
            price: Number.isFinite(dbPrice) && dbPrice > 0 ? dbPrice : fallbackEntry?.price || 0,
            category: String(item?.['Loại sản phẩm'] || fallbackEntry?.category || '').trim(),
          });
        }
      }
    }

    const resolvedTableId = tableId || body.invoice?.['Mã bàn'] || body.invoice?.IDBAN || 'Khách mua về';

    // P0-SEC (1.12): Xác thực & tính lại đơn giá từng món từ DMHH trên server, chặn giá/số lượng <= 0
    const sourceDetails = Array.isArray(body.details) && body.details.length > 0 ? body.details : rawCart;
    if (!Array.isArray(sourceDetails) || sourceDetails.length === 0) {
      return NextResponse.json({ success: false, error: 'Danh sách món thanh toán trống.' }, { status: 400 });
    }

    const detailsRecords: Array<{
      IDHOADONDETAIL: string;
      IDHOADON: string;
      IDSP: string;
      'Tên sản phẩm': string;
      'Đơn vị tính': string;
      'Đơn giá': number;
      'Số lượng': number;
      'Thành tiền': number;
      'Ghi chú': string;
    }> = [];

    for (let idx = 0; idx < sourceDetails.length; idx++) {
      const d = sourceDetails[idx];
      const rawId = String(d?.IDSP || d?.id || '').trim();
      const matchedCartItem =
        rawCart.find((c: any) => String(c?.id || c?.IDSP || '').trim() === rawId) || rawCart[idx] || {};
      const resolvedId = rawId || String(matchedCartItem?.id || matchedCartItem?.IDSP || '').trim();

      const catalogItem = resolvedId ? resolvedCatalogMap.get(resolvedId) : undefined;
      if (!catalogItem || catalogItem.price <= 0) {
        return NextResponse.json(
          { success: false, error: `Sản phẩm "${resolvedId || idx + 1}" không tồn tại hoặc chưa có đơn giá hợp lệ trong DMHH.` },
          { status: 400 }
        );
      }

      const rawClientPrice = d?.['Đơn giá'] ?? d?.price ?? matchedCartItem?.price ?? matchedCartItem?.['Đơn giá'];
      if (rawClientPrice !== undefined) {
        const parsedClientPrice = Number(rawClientPrice);
        if (!Number.isFinite(parsedClientPrice) || parsedClientPrice <= 0) {
          return NextResponse.json(
            { success: false, error: `Đơn giá sản phẩm "${catalogItem.name}" phải lớn hơn 0đ.` },
            { status: 400 }
          );
        }
      }

      const rawQuantity = d?.['Số lượng'] ?? d?.quantity ?? matchedCartItem?.quantity ?? matchedCartItem?.['Số lượng'];
      const quantity = Number(rawQuantity);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 500) {
        return NextResponse.json(
          { success: false, error: `Số lượng sản phẩm "${catalogItem.name}" phải lớn hơn 0 và không vượt quá 500.` },
          { status: 400 }
        );
      }

      const itemNote = String(d?.['Ghi chú'] ?? d?.note ?? matchedCartItem?.note ?? matchedCartItem?.['Ghi chú'] ?? '');
      const serverUnitPrice = computeServerItemUnitPrice(
        catalogItem.price,
        catalogItem.category,
        d,
        matchedCartItem,
        itemNote
      );

      if (!Number.isFinite(serverUnitPrice) || serverUnitPrice <= 0) {
        return NextResponse.json(
          { success: false, error: `Đơn giá tính toán cho "${catalogItem.name}" không hợp lệ.` },
          { status: 400 }
        );
      }

      const productName =
        String(
          catalogItem.name ||
            d?.['Tên sản phẩm'] ||
            d?.name ||
            matchedCartItem?.name ||
            `Sản phẩm ${resolvedId}`
        ).trim() || `Sản phẩm ${resolvedId}`;

      const unit =
        String(
          catalogItem.unit ||
            d?.['Đơn vị tính'] ||
            d?.unit ||
            matchedCartItem?.unit ||
            'Ly'
        ).trim() || 'Ly';

      const lineSubtotal = Math.round(serverUnitPrice * quantity);

      detailsRecords.push({
        IDHOADONDETAIL: String(d?.IDHOADONDETAIL || `${invoiceId}_${resolvedId}_${idx + 1}`),
        IDHOADON: invoiceId,
        IDSP: resolvedId,
        'Tên sản phẩm': productName,
        'Đơn vị tính': unit,
        'Đơn giá': serverUnitPrice,
        'Số lượng': quantity,
        'Thành tiền': lineSubtotal,
        'Ghi chú': itemNote,
      });
    }

    // Tính lại Subtotal, VAT và Discount hoàn toàn phía Server
    const serverSubtotal = detailsRecords.reduce((sum, item) => sum + item['Thành tiền'], 0);
    if (serverSubtotal <= 0) {
      return NextResponse.json({ success: false, error: 'Tổng tiền đơn hàng phải lớn hơn 0đ.' }, { status: 400 });
    }

    const clientVatRaw = body.invoice?.['VAT'];
    if (clientVatRaw !== undefined && (!Number.isFinite(Number(clientVatRaw)) || Number(clientVatRaw) < 0)) {
      return NextResponse.json({ success: false, error: 'Thuế VAT không được là số âm.' }, { status: 400 });
    }

    const featureFlags = featureConfig.flags as Record<string, unknown>;
    let serverVat = 0;
    if (featureFlags && typeof featureFlags.enableVat === 'boolean') {
      if (featureFlags.enableVat) {
        const vatRate = Number(featureFlags.vatRatePercent || 10);
        serverVat = Math.round((serverSubtotal * (Number.isFinite(vatRate) && vatRate > 0 ? vatRate : 10)) / 100);
      } else {
        serverVat = 0;
      }
    } else if (clientVatRaw !== undefined && Number(clientVatRaw) > 0) {
      // Nếu chưa cấu hình app_settings VAT, chỉ chấp nhận mức VAT chuẩn <= 10%
      serverVat = Math.min(Math.round(serverSubtotal * 0.1), Math.round(Number(clientVatRaw)));
    }

    // Kiểm tra hạng thẻ thật từ bảng KHACHHANG & giới hạn chiết khấu tay theo vai trò
    const rawDiscount = paymentForm?.discount ?? body.invoice?.['Giảm giá'] ?? body.invoice?.['Ưu đãi'] ?? 0;
    const discountValidation = validateDiscountInput(rawDiscount, serverSubtotal + serverVat);
    if (!discountValidation.valid) {
      return NextResponse.json(
        { success: false, error: discountValidation.error || 'Số tiền giảm giá không hợp lệ.' },
        { status: 400 }
      );
    }
    const discount = discountValidation.value;

    let memberDiscountRate = 0;
    let resolvedCustomerId = customerId;
    let matchedCustomerRow: any = null;
    if (isCrmEnabled && customer && customer !== 'Khách lẻ' && Array.isArray(liveKhachhang)) {
      const matchedCustomer = liveKhachhang.find((kh: any) => {
        const idMatch = customerId && String(kh?.IDKHACHHANG || '').trim() === customerId;
        const nameMatch =
          customer && String(kh?.['Tên khách hàng'] || '').trim().toLowerCase() === String(customer).trim().toLowerCase();
        const phoneMatch =
          customerPhone && String(kh?.['Số điện thoại'] || '').trim() === customerPhone;
        return idMatch || nameMatch || phoneMatch;
      });

      if (matchedCustomer) {
        matchedCustomerRow = matchedCustomer;
        if (!resolvedCustomerId && matchedCustomer.IDKHACHHANG) {
          resolvedCustomerId = String(matchedCustomer.IDKHACHHANG).trim();
        }
        const tier = String(matchedCustomer['Loại khách hàng'] || '').trim();
        if (tier === 'Khách kim cương') memberDiscountRate = 0.2;
        else if (tier === 'Khách VIP') memberDiscountRate = 0.1;
      }
    }

    const memberDiscountCap = Math.round(serverSubtotal * memberDiscountRate);
    const manualDiscount = Math.max(0, discount - memberDiscountCap);
    const isAdminOrManager = staffAccess.isAdmin || staffAccess.isManager;

    if (!isAdminOrManager) {
      const cashierMaxManualDiscount = Math.min(50000, Math.round(serverSubtotal * 0.1));
      if (manualDiscount > cashierMaxManualDiscount) {
        return NextResponse.json(
          {
            success: false,
            error: `Chiết khấu tay (${manualDiscount.toLocaleString('vi-VN')}đ) vượt quá hạn mức cho phép của Thu ngân. Vui lòng liên hệ Quản lý để duyệt giảm giá.`,
          },
          { status: 403 }
        );
      }
    }

    const finalAmount = Math.max(0, serverSubtotal + serverVat - discount);

    const paymentType =
      paymentForm?.paymentType ||
      body.invoice?.['Loại thanh toán'] ||
      body.invoice?.['Hình thức thanh toán'] ||
      'Tiền mặt';
    const rawPaid =
      paymentForm?.paidAmount ??
      body.invoice?.['Khách trả'] ??
      body.invoice?.['Tiền khách đưa'] ??
      body.invoice?.['Đã thanh toán'];
    const paidAmount = rawPaid !== undefined ? Number(rawPaid) : finalAmount;

    if (!Number.isFinite(paidAmount) || paidAmount < 0) {
      return NextResponse.json({ success: false, error: 'Số tiền khách trả không hợp lệ.' }, { status: 400 });
    }

    const note = paymentForm?.note ?? body.invoice?.['Ghi chú'] ?? '';

    const isDebt =
      paymentType === 'Ghi nợ' ||
      body.invoice?.['Trạng thái'] === 'Ghi nợ' ||
      Number(paymentForm?.debtAmount ?? body.invoice?.['Tiền nợ'] ?? 0) > 0;
    if (isDebt && !isCrmEnabled) {
      return NextResponse.json(
        {
          success: false,
          error: 'Phân hệ Khách hàng & Công nợ đang tạm tắt, không hỗ trợ thanh toán Ghi nợ.',
        },
        { status: 400 }
      );
    }
    if (!isDebt && paidAmount < finalAmount) {
      return NextResponse.json(
        {
          success: false,
          error: `Số tiền khách trả (${paidAmount.toLocaleString('vi-VN')}đ) không đủ thanh toán đơn (${finalAmount.toLocaleString('vi-VN')}đ).`,
        },
        { status: 400 }
      );
    }

    const change = isDebt ? 0 : Math.max(0, paidAmount - finalAmount);
    const debtAmount = isDebt ? Math.max(0, finalAmount - paidAmount) : 0;
    const resolvedTableUsageStatus =
      body.invoice?.['Trạng thái sử dụng bàn'] ||
      body.invoice?.['Trạng thái sự dụng bàn'] ||
      (tableName === 'Khách mua về' || resolvedTableId === 'Khách mua về' ? 'Mang về' : 'Đã trả bàn');

    // Chuẩn bị payload hóa đơn theo đúng schema bảng HOADON (TUYỆT ĐỐI không spread ...body.invoice)
    // Đợt 2 (2.4): Tách rõ "Tạm tính" (subtotal) và "Tổng tiền" (thực thu = Tạm tính + VAT - Giảm giá)
    const invoiceRecord: Record<string, any> = {
      IDHOADON: invoiceId,
      IDBAN: resolvedTableId,
      'Nhân viên': resolvedEmployeeName,
      'Khách hàng': customer || 'Khách lẻ',
      ...(resolvedCustomerId ? { 'Mã khách hàng': resolvedCustomerId } : {}),
      'Ngày': body.invoice?.['Ngày'] || formatDate(new Date()),
      'Tạm tính': serverSubtotal,
      'Tổng tiền': finalAmount,
      'VAT': serverVat,
      'Giảm giá': discount,
      'Khách trả': paidAmount,
      'Tiền thừa': change,
      'Tiền nợ': debtAmount,
      'Ghi chú': note,
      'Trạng thái': body.invoice?.['Trạng thái'] || (isDebt ? (debtAmount >= finalAmount ? 'Ghi nợ' : 'Nợ một phần') : 'Đã thanh toán'),
      'Trạng thái sự dụng bàn': resolvedTableUsageStatus,
      'Trạng thái sử dụng bàn': resolvedTableUsageStatus,
      'Loại thanh toán': paymentType,
      'Hóa đơn chi tiết': detailsRecords.map((d) => d.IDHOADONDETAIL).join(' , '),
    };
    delete invoiceRecord.idempotency_key;

    // 0. Kiểm toán định mức BOM & Tồn kho nguyên liệu (chỉ thực hiện khi bật Module Kho & BOM)
    const bomWarnings: string[] = [];
    const missingBomProducts: string[] = [];
    const insufficientMaterials: string[] = [];
    const materialUsageMap = new Map<string, { usedAmount: number; unit: string; productNames: string[] }>();

    const safeCauhinh = isBomEnabled && Array.isArray(liveCauhinh) ? liveCauhinh : [];
    const safeNguyenlieu = isBomEnabled && Array.isArray(liveNguyenlieu) ? liveNguyenlieu : [];
    const materialMap = new Map<string, any>();
    for (const mat of safeNguyenlieu as any[]) {
      const id = String(mat?.IDNguyenLieu || '').trim();
      if (id) materialMap.set(id, mat);
    }

    if (isBomEnabled && safeCauhinh.length > 0) {
      for (const detail of detailsRecords) {
        const soldQty = Number(detail['Số lượng']) || 0;
        if (soldQty <= 0) continue;
        const productName = String(detail['Tên sản phẩm'] || detail.IDSP);
        const productConfigs = safeCauhinh.filter(
          (cfg: any) => String(cfg?.IDSP || '').trim() === detail.IDSP && cfg?.['Trạng thái'] !== 'Ngừng hoạt động'
        );

        if (productConfigs.length === 0) {
          const msg = `${productName} (${soldQty} ${detail['Đơn vị tính'] || 'Ly'}) chưa có công thức định lượng BOM`;
          if (!missingBomProducts.includes(msg)) {
            missingBomProducts.push(msg);
          }
          continue;
        }

        for (const cfg of productConfigs) {
          const idNVL = String(cfg?.IDNguyenLieu || '').trim();
          if (!idNVL) continue;
          const convertedQty = parseFlexibleDecimal(cfg['Số lượng quy đổi']);
          const baseNeededQty = parseFlexibleDecimal(cfg['Số lượng cần']);
          const amountPerUnit =
            !Number.isNaN(convertedQty) && convertedQty > 0
              ? convertedQty
              : !Number.isNaN(baseNeededQty) && baseNeededQty > 0
                ? baseNeededQty
                : 0;
          if (amountPerUnit > 0) {
            const prev = materialUsageMap.get(idNVL);
            const mat = materialMap.get(idNVL);
            const unit = String(mat?.['Đơn vị tính'] || cfg?.['Đơn vị quy đổi'] || cfg?.['Đơn vị'] || '').trim();
            materialUsageMap.set(idNVL, {
              usedAmount: (prev?.usedAmount || 0) + soldQty * amountPerUnit,
              unit,
              productNames: prev ? Array.from(new Set([...prev.productNames, productName])) : [productName],
            });
          }
        }
      }

      for (const [idNVL, usage] of materialUsageMap.entries()) {
        const mat = materialMap.get(idNVL);
        const matName = String(mat?.['Tên nguyên liệu'] || idNVL).trim();
        if (!mat) {
          insufficientMaterials.push(
            `Nguyên liệu mã ${idNVL} (dùng cho ${usage.productNames.join(', ')}) chưa tồn tại trong danh mục kho`
          );
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(mat, 'Số lượng tồn') && mat['Số lượng tồn'] !== undefined) {
          const currentStock = parseFlexibleDecimal(mat['Số lượng tồn']);
          if (!Number.isNaN(currentStock) && currentStock < usage.usedAmount) {
            const unitLabel = usage.unit ? ` ${usage.unit}` : '';
            insufficientMaterials.push(
              `${matName}: Cần trừ ${Math.round(usage.usedAmount * 100) / 100}${unitLabel} nhưng tồn kho còn ${Math.round(currentStock * 100) / 100}${unitLabel} (đã khấu trừ an toàn về 0)`
            );
          }
        }
      }
    }

    if (missingBomProducts.length > 0) {
      bomWarnings.push(
        `Chưa trừ kho BOM cho ${missingBomProducts.length} món chưa cấu hình định lượng: ${missingBomProducts.join('; ')}`
      );
    }
    if (insufficientMaterials.length > 0) {
      bomWarnings.push(
        `Tồn kho nguyên liệu không đủ định mức cho ${insufficientMaterials.length} mã: ${insufficientMaterials.join('; ')}`
      );
    }

    const bomAudit = {
      fullyDeducted: bomWarnings.length === 0,
      missingBomProducts,
      insufficientMaterials,
      warningCount: bomWarnings.length,
    };

    // 1. Khi bật Module Kho & BOM: ưu tiên gọi RPC pos_pay_order trong Postgres (Single-transaction ACID)
    // Khi tắt Module Kho hoặc BOM: đi thẳng sang luồng Server-Side bên dưới để ngắt trừ kho tuyệt đối 100% mà không cần can thiệp nóng vào DB.
    if (isBomEnabled) {
      try {
        const rpcInvoicePayload = { ...invoiceRecord };
        delete rpcInvoicePayload.idempotency_key;
        const { data: rpcData, error: rpcError } = await supabase.rpc('pos_pay_order', {
          payload: {
            idempotency_key: idempotencyKey || null,
            invoice: rpcInvoicePayload,
            details: detailsRecords,
            table_id: resolvedTableId,
            linked_order_ids: linkedOrderIds,
            customer_id: isCrmEnabled ? resolvedCustomerId || null : null,
            debt_amount: isCrmEnabled ? debtAmount : 0,
            staff_name: resolvedEmployeeName,
            skip_bom: !isBomEnabled,
            skip_crm: !isCrmEnabled,
          },
        });

        if (!rpcError && rpcData && rpcData.success) {
          return NextResponse.json({
            success: true,
            invoiceId: rpcData.invoice_id || invoiceId,
            idempotent: !!rpcData.idempotent,
            serverSummary: {
              subtotal: serverSubtotal,
              vat: serverVat,
              discount,
              finalAmount,
            },
            ...(rpcData.bom_deducted_count !== undefined ? { bomDeductedCount: rpcData.bom_deducted_count } : {}),
            ...(rpcData.customer_update ? { customerUpdate: rpcData.customer_update } : {}),
            ...(bomWarnings.length > 0 ? { bomWarnings, bomAudit } : {}),
          });
        }
      } catch (rpcCallErr) {
        console.warn('RPC pos_pay_order không khả dụng, thực thi server-side transaction fallback:', rpcCallErr);
      }
    }

    // 2. Server-Side Fallback an toàn (sử dụng service_role)
    if (idempotencyKey) {
      try {
        const { data: existing, error: idempError } = await supabase
          .from('HOADON')
          .select('IDHOADON')
          .eq('idempotency_key', idempotencyKey)
          .maybeSingle();

        if (!idempError && existing) {
          return NextResponse.json({
            success: true,
            invoiceId: existing.IDHOADON,
            idempotent: true,
            message: 'Hóa đơn đã được xử lý trước đó.',
          });
        }
      } catch (idempErr) {
        console.warn('Bỏ qua kiểm tra idempotency_key do lỗi truy vấn:', idempErr);
      }
    }

    let { error: invoiceError } = await supabase.from('HOADON').insert(invoiceRecord);
    if (invoiceError && isMissingColumnError(invoiceError)) {
      const fallbackInvoiceRecord = { ...invoiceRecord };
      delete fallbackInvoiceRecord.idempotency_key;
      delete fallbackInvoiceRecord['Tạm tính'];
      delete fallbackInvoiceRecord['Mã khách hàng'];
      delete fallbackInvoiceRecord['Tiền nợ'];
      delete fallbackInvoiceRecord['Trạng thái sử dụng bàn'];
      const retryResult = await supabase.from('HOADON').insert(fallbackInvoiceRecord);
      invoiceError = retryResult.error;
    }

    if (invoiceError) {
      if (invoiceError.message?.includes('duplicate key') || invoiceError.code === '23505') {
        return NextResponse.json({ success: true, invoiceId, idempotent: true });
      }
      console.error('Lỗi insert HOADON:', invoiceError);
      return NextResponse.json({ success: false, error: 'Không thể lưu hóa đơn: ' + invoiceError.message }, { status: 500 });
    }

    const detailsTable = supabase.from('HOADONDETAIL') as any;
    const { error: detailsError } =
      typeof detailsTable.upsert === 'function'
        ? await detailsTable.upsert(detailsRecords, { onConflict: 'IDHOADONDETAIL' })
        : await detailsTable.insert(detailsRecords);
    if (detailsError) {
      console.error('Lỗi upsert HOADONDETAIL:', detailsError);
      return NextResponse.json({ success: false, error: 'Không thể lưu chi tiết hóa đơn: ' + detailsError.message }, { status: 500 });
    }

    if (isBomEnabled && materialUsageMap.size > 0 && safeNguyenlieu.length > 0) {
      try {
        for (const [idNVL, usage] of materialUsageMap.entries()) {
          const mat = materialMap.get(idNVL);
          if (mat && Object.prototype.hasOwnProperty.call(mat, 'Số lượng tồn') && mat['Số lượng tồn'] !== undefined) {
            const currentStock = parseFlexibleDecimal(mat['Số lượng tồn']);
            if (!Number.isNaN(currentStock)) {
              const nextStock = Math.max(0, Math.round((currentStock - usage.usedAmount) * 1000) / 1000);
              await supabase
                .from('NGUYENLIEU')
                .update({ 'Số lượng tồn': nextStock })
                .eq('IDNguyenLieu', idNVL);
            }
          }
        }
      } catch (bomErr) {
        console.warn('Khấu trừ tồn kho BOM (fallback) gặp cảnh báo:', bomErr);
      }
    }

    // Cập nhật tích điểm, tổng chi tiêu, hạng thẻ & công nợ KHACHHANG khi Module CRM đang bật
    let serverCustomerUpdate: Record<string, unknown> | undefined;
    if (isCrmEnabled && matchedCustomerRow && matchedCustomerRow.IDKHACHHANG) {
      try {
        const custId = String(matchedCustomerRow.IDKHACHHANG).trim();
        const currentTier = String(matchedCustomerRow['Loại khách hàng'] || 'Khách thường').trim();
        const pointsMult =
          currentTier === 'Khách kim cương' ? 1.5 : currentTier === 'Khách VIP' ? 1.2 : 1.0;
        const pointsAdded = Math.floor((Math.max(0, finalAmount - debtAmount) / 10000) * pointsMult);
        const prevPoints = Number(matchedCustomerRow['Điểm tích lũy'] ?? 0) || 0;
        const prevSpending = Number(matchedCustomerRow['Tổng chi tiêu'] ?? 0) || 0;
        const prevDebt = Number(matchedCustomerRow['Công nợ'] ?? 0) || 0;

        const newPoints = prevPoints + pointsAdded;
        const newSpending = prevSpending + finalAmount;
        const newDebt = Math.max(0, prevDebt + debtAmount);
        let newTier = currentTier || 'Khách thường';
        let tierUpgraded = false;

        if (newSpending >= 50000000 && newTier !== 'Khách kim cương') {
          newTier = 'Khách kim cương';
          tierUpgraded = true;
        } else if (newSpending >= 20000000 && newTier === 'Khách thường') {
          newTier = 'Khách VIP';
          tierUpgraded = true;
        }

        const prevHistory = String(matchedCustomerRow['Lịch sử mua hàng'] || '').trim();
        const prevRelated = String(matchedCustomerRow['Hóa đơn liên quan'] || '').trim();
        const nowVn = new Date().toLocaleString('vi-VN', { hour12: false });

        await supabase
          .from('KHACHHANG')
          .update({
            'Điểm tích lũy': newPoints,
            'Tổng chi tiêu': newSpending,
            'Công nợ': newDebt,
            'Loại khách hàng': newTier,
            'Lịch sử mua hàng': prevHistory ? `${prevHistory}, ${invoiceId}` : invoiceId,
            'Hóa đơn liên quan': prevRelated ? `${prevRelated}, ${invoiceId}` : invoiceId,
            'Lần mua cuối': nowVn,
            'Ngày cập nhật': nowVn,
          })
          .eq('IDKHACHHANG', custId);

        serverCustomerUpdate = {
          customer_id: custId,
          customer_name: matchedCustomerRow['Tên khách hàng'] || customer,
          points_added: pointsAdded,
          new_points: newPoints,
          new_spending: newSpending,
          new_debt: newDebt,
          new_tier: newTier,
          tier_upgraded: tierUpgraded,
        };
      } catch (crmErr) {
        console.warn('Cập nhật điểm/công nợ KHACHHANG (server-side) gặp cảnh báo:', crmErr);
      }
    }

    if (tableId && tableId !== 'Khách mua về') {
      const { error: tableError } = await supabase
        .from('DSBAN')
        .update({ 'Trạng thái': 'Trống' })
        .eq('IDBAN', tableId);
      if (tableError) {
        console.warn('Cập nhật trạng thái bàn sau thanh toán thất bại:', tableError);
      }
    }

    if (tableId) {
      await supabase.from('pos_cart_drafts').delete().eq('table_id', tableId);
    }

    if (linkedOrderIds.length > 0) {
      await supabase
        .from('pos_orders')
        .update({
          kitchen_status: 'served',
          payment_status: 'paid',
          order_status: 'completed',
          payment_method: paymentType,
          invoice_id: invoiceId,
          updated_at: new Date().toISOString(),
        })
        .in('id', linkedOrderIds);
    } else if (tableId && tableId !== 'Khách mua về') {
      await supabase
        .from('pos_orders')
        .update({
          kitchen_status: 'served',
          payment_status: 'paid',
          order_status: 'completed',
          payment_method: paymentType,
          invoice_id: invoiceId,
          updated_at: new Date().toISOString(),
        })
        .eq('table_id', tableId)
        .eq('payment_status', 'unpaid');
    }

    return NextResponse.json({
      success: true,
      invoiceId,
      serverSummary: {
        subtotal: serverSubtotal,
        vat: serverVat,
        discount,
        finalAmount,
      },
      ...(!isBomEnabled ? { bomDeductedCount: 0 } : {}),
      ...(serverCustomerUpdate ? { customerUpdate: serverCustomerUpdate } : {}),
      ...(bomWarnings.length > 0 ? { bomWarnings, bomAudit } : {}),
    });
  } catch (err: any) {
    console.error('Exception in checkout API:', err);
    return NextResponse.json({ success: false, error: err.message || 'Lỗi server khi thanh toán.' }, { status: 500 });
  }
}
