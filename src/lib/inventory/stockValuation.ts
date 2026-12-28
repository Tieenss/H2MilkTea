/**
 * Nguồn tính toán tồn kho & định giá thống nhất duy nhất (Single Source of Truth)
 * dùng chung cho UI Kho (/menu/nguyenlieu), BOM (/menu/cauhinhnguyenlieu),
 * Dự báo kho (/inventory/forecast) và Trợ lý AI (erpTools.getInventoryAndLowStock).
 *
 * Công thức chuẩn:
 *   Tồn kho sổ sách = Nhập(Hoàn thành) - Xuất(Hoàn thành) - Tiêu hao BOM(HOADON khác 'Đã hủy')
 */

export interface UnifiedMaterialStockRow {
  IDNguyenLieu: string;
  'Tên nguyên liệu': string;
  'Đơn vị tính': string;
  'Số lượng cảnh báo': number;
  'Số lượng nhập': number;
  'Số lượng xuất': number;
  'Số lượng bán': number;
  'Số lượng tồn': number;
  'Đơn giá nhập': number;
  'Giá trị tồn': number;
  isOutOfStock: boolean;
  isLowStock: boolean;
}

export function parseStockNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;

  let str = String(val).trim().replace(/\s+/g, '');
  if (!str) return 0;

  if (str.includes(',') && str.includes('.')) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',')) {
    str = str.replace(/,/g, '.');
  }

  const parsed = parseFloat(str);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function computeTotalMaterialValue(materials: Record<string, unknown>[]): number {
  if (!Array.isArray(materials) || materials.length === 0) return 0;
  return materials.reduce((sum, m) => {
    const qty = Math.max(0, parseStockNumber(m?.['Số lượng tồn']));
    const price = Math.max(
      0,
      parseStockNumber(m?.['Đơn giá nhập gần nhất'] ?? m?.['Giá nhập'] ?? 0)
    );
    return sum + Math.round(qty * price);
  }, 0);
}

export function computeUnifiedMaterialStock(params: {
  materials: Record<string, unknown>[];
  transactions: Record<string, unknown>[];
  orderDetails: Record<string, unknown>[];
  productMaterials: Record<string, unknown>[];
  invoices?: Record<string, unknown>[];
}): UnifiedMaterialStockRow[] {
  const { materials, transactions, orderDetails, productMaterials, invoices } = params;

  // 1. Lọc bỏ các hóa đơn đã hủy để hủy đơn tự động hoàn lại tiêu hao BOM
  const cancelledInvoiceIds = new Set<string>();
  if (Array.isArray(invoices)) {
    for (const hd of invoices) {
      const status = String(hd?.['Trạng thái'] || '').trim();
      if (status === 'Đã hủy') {
        const id = String(hd?.IDHOADON || hd?.IDHD || '').trim();
        if (id) cancelledInvoiceIds.add(id);
      }
    }
  }

  // 2. Tổng hợp số lượng bán theo sản phẩm từ các hóa đơn hợp lệ
  const productSalesMap = new Map<string, number>();
  for (const d of Array.isArray(orderDetails) ? orderDetails : []) {
    const invId = String(d?.IDHOADON || d?.IDHD || '').trim();
    if (invId && cancelledInvoiceIds.has(invId)) continue;
    const idsp = String(d?.IDSP || '').trim();
    if (!idsp) continue;
    const qty = parseStockNumber(d?.['Số lượng']);
    if (qty > 0) {
      productSalesMap.set(idsp, (productSalesMap.get(idsp) || 0) + qty);
    }
  }

  // 3. Tổng hợp Nhập/Xuất kho (chỉ tính phiếu có TrangThai === 'Hoàn thành' hoặc không gắn trạng thái)
  const importQtyMap = new Map<string, number>();
  const importValMap = new Map<string, number>();
  const latestImportPriceMap = new Map<string, number>();
  const exportQtyMap = new Map<string, number>();

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const txStatus = String(tx?.TrangThai || '').trim();
    if (txStatus && txStatus !== 'Hoàn thành') continue;

    let details: Record<string, unknown>[] = [];
    if (Array.isArray(tx?.ChiTiet)) {
      details = tx.ChiTiet as Record<string, unknown>[];
    } else if (typeof tx?.ChiTiet === 'string' && tx.ChiTiet.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(tx.ChiTiet);
        if (Array.isArray(parsed)) details = parsed;
      } catch {
        details = [];
      }
    } else if (tx?.IDNguyenLieu) {
      details = [tx];
    }

    const txType = String(tx?.LoaiGiaoDich || tx?.['Loại giao dịch'] || '').trim();
    for (const det of details) {
      const idNvl = String(det?.IDNguyenLieu || det?.idNguyenLieu || '').trim();
      if (!idNvl) continue;
      const qty = Math.max(0, parseStockNumber(det?.SoLuong ?? det?.['Số lượng']));
      const unitPrice = Math.max(0, parseStockNumber(det?.DonGia ?? det?.['Đơn giá']));
      const lineVal = parseStockNumber(det?.ThanhTien) || qty * unitPrice;

      if (txType === 'Nhập kho') {
        importQtyMap.set(idNvl, (importQtyMap.get(idNvl) || 0) + qty);
        importValMap.set(idNvl, (importValMap.get(idNvl) || 0) + lineVal);
        if (unitPrice > 0 && !latestImportPriceMap.has(idNvl)) {
          latestImportPriceMap.set(idNvl, unitPrice);
        }
      } else if (txType === 'Xuất kho') {
        exportQtyMap.set(idNvl, (exportQtyMap.get(idNvl) || 0) + qty);
      }
    }
  }

  const activeBoms = (Array.isArray(productMaterials) ? productMaterials : []).filter(
    (pm) => String(pm?.['Trạng thái'] || '').trim() !== 'Ngừng hoạt động'
  );

  return (Array.isArray(materials) ? materials : []).map((material) => {
    const idNvl = String(material?.IDNguyenLieu || '').trim();
    const nhapKho = importQtyMap.get(idNvl) || 0;
    const xuatKho = exportQtyMap.get(idNvl) || 0;

    let soLuongBan = 0;
    const bomsForMat = activeBoms.filter(
      (pm) => String(pm?.IDNguyenLieu || '').trim() === idNvl
    );
    for (const cfg of bomsForMat) {
      const idsp = String(cfg?.IDSP || '').trim();
      const soldQty = productSalesMap.get(idsp) || 0;
      if (soldQty <= 0) continue;
      const converted = parseStockNumber(cfg?.['Số lượng quy đổi']);
      const baseNeeded = parseStockNumber(cfg?.['Số lượng cần']);
      const perUnit = converted > 0 ? converted : baseNeeded;
      if (perUnit > 0) {
        soLuongBan += soldQty * perUnit;
      }
    }

    const dbStockRaw = material?.['Số lượng tồn'] ?? material?.['Tồn kho'];
    const hasDbStock =
      dbStockRaw !== undefined &&
      dbStockRaw !== null &&
      dbStockRaw !== '' &&
      Number.isFinite(Number(dbStockRaw));

    const computedStock = Math.max(0, nhapKho - xuatKho - soLuongBan);
    // Nếu có lịch sử giao dịch hoặc tiêu hao BOM thì tính theo công thức sổ sách thống nhất;
    // chỉ fallback về cột tồn kho tĩnh nếu chưa phát sinh giao dịch nhập/xuất nào.
    const tonKho =
      nhapKho > 0 || xuatKho > 0 || soLuongBan > 0
        ? computedStock
        : hasDbStock
        ? Math.max(0, Number(dbStockRaw))
        : 0;

    const dbLatestPrice = Math.max(
      0,
      parseStockNumber(
        material?.['Đơn giá nhập gần nhất'] ??
          material?.['Giá nhập'] ??
          material?.['Đơn giá'] ??
          0
      )
    );
    const avgImportPrice = nhapKho > 0 ? (importValMap.get(idNvl) || 0) / nhapKho : 0;
    const unitPrice = dbLatestPrice || latestImportPriceMap.get(idNvl) || avgImportPrice || 0;

    const canhBao = Math.max(0, parseStockNumber(material?.['Số lượng cảnh báo']));
    const roundedTon = Math.round(tonKho * 100) / 100;
    const isOutOfStock = roundedTon <= 0;
    const isLowStock = roundedTon > 0 && canhBao > 0 && roundedTon <= canhBao;

    return {
      IDNguyenLieu: idNvl,
      'Tên nguyên liệu': String(material?.['Tên nguyên liệu'] || idNvl),
      'Đơn vị tính': String(material?.['Đơn vị tính'] || ''),
      'Số lượng cảnh báo': canhBao,
      'Số lượng nhập': Math.round(nhapKho * 100) / 100,
      'Số lượng xuất': Math.round(xuatKho * 100) / 100,
      'Số lượng bán': Math.round(soLuongBan * 100) / 100,
      'Số lượng tồn': roundedTon,
      'Đơn giá nhập': Math.round(unitPrice),
      'Giá trị tồn': Math.round(roundedTon * unitPrice),
      isOutOfStock,
      isLowStock,
    };
  });
}
