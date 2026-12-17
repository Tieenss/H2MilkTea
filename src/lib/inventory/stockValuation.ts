/**
 * Đợt 3 (3.3): Nguồn tính toán tồn kho & định giá thống nhất duy nhất
 * cho 3 màn hình: /menu/nguyenlieu, /inventory/transactions, /inventory/stocktake
 * và làm đầu vào cho /inventory/forecast.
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

export function computeTotalMaterialValue(materials: any[]): number {
  if (!Array.isArray(materials) || materials.length === 0) return 0;
  return materials.reduce((sum, m) => {
    const qty = Math.max(0, Number(m?.['Số lượng tồn']) || 0);
    const price = Math.max(0, Number(m?.['Đơn giá nhập gần nhất'] ?? m?.['Giá nhập'] ?? 0) || 0);
    return sum + Math.round(qty * price);
  }, 0);
}

export function computeUnifiedMaterialStock(params: {
  materials: any[];
  transactions: any[];
  orderDetails: any[];
  productMaterials: any[];
  invoices?: any[];
}): UnifiedMaterialStockRow[] {
  const { materials, transactions, orderDetails, productMaterials, invoices } = params;

  // Lọc bỏ các hóa đơn đã hủy để không tính tiêu hao BOM cho đơn hủy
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

  // Tính tổng số lượng bán từng sản phẩm từ các hóa đơn hợp lệ
  const productSalesMap = new Map<string, number>();
  for (const d of Array.isArray(orderDetails) ? orderDetails : []) {
    const invId = String(d?.IDHOADON || d?.IDHD || '').trim();
    if (invId && cancelledInvoiceIds.has(invId)) continue;
    const idsp = String(d?.IDSP || '').trim();
    if (!idsp) continue;
    const qty = Number(d?.['Số lượng']) || 0;
    if (qty > 0) {
      productSalesMap.set(idsp, (productSalesMap.get(idsp) || 0) + qty);
    }
  }

  // Tổng hợp nhập/xuất & đơn giá nhập bình quân gia quyền theo từng IDNguyenLieu
  const importQtyMap = new Map<string, number>();
  const importValMap = new Map<string, number>();
  const latestImportPriceMap = new Map<string, number>();
  const exportQtyMap = new Map<string, number>();

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    if (tx?.TrangThai && tx.TrangThai !== 'Hoàn thành') continue;
    const details = Array.isArray(tx?.ChiTiet) ? tx.ChiTiet : [];
    for (const det of details) {
      const idNvl = String(det?.IDNguyenLieu || '').trim();
      if (!idNvl) continue;
      const qty = Math.max(0, Number(det?.SoLuong) || 0);
      const unitPrice = Math.max(0, Number(det?.DonGia) || 0);
      const lineVal = Number(det?.ThanhTien) || qty * unitPrice;

      if (tx?.LoaiGiaoDich === 'Nhập kho') {
        importQtyMap.set(idNvl, (importQtyMap.get(idNvl) || 0) + qty);
        importValMap.set(idNvl, (importValMap.get(idNvl) || 0) + lineVal);
        if (unitPrice > 0 && !latestImportPriceMap.has(idNvl)) {
          latestImportPriceMap.set(idNvl, unitPrice);
        }
      } else if (tx?.LoaiGiaoDich === 'Xuất kho') {
        exportQtyMap.set(idNvl, (exportQtyMap.get(idNvl) || 0) + qty);
      }
    }
  }

  const activeBoms = (Array.isArray(productMaterials) ? productMaterials : []).filter(
    (pm: any) => pm?.['Trạng thái'] !== 'Ngừng hoạt động'
  );

  return (Array.isArray(materials) ? materials : []).map((material: any) => {
    const idNvl = String(material?.IDNguyenLieu || '').trim();
    const nhapKho = importQtyMap.get(idNvl) || 0;
    const xuatKho = exportQtyMap.get(idNvl) || 0;

    let soLuongBan = 0;
    const bomsForMat = activeBoms.filter((pm: any) => String(pm?.IDNguyenLieu || '').trim() === idNvl);
    for (const cfg of bomsForMat) {
      const idsp = String(cfg?.IDSP || '').trim();
      const soldQty = productSalesMap.get(idsp) || 0;
      if (soldQty <= 0) continue;
      const converted = Number(cfg?.['Số lượng quy đổi']) || 0;
      const baseNeeded = Number(cfg?.['Số lượng cần']) || 0;
      const perUnit = converted > 0 ? converted : baseNeeded;
      if (perUnit > 0) {
        soLuongBan += soldQty * perUnit;
      }
    }

    const dbStockRaw = material?.['Số lượng tồn'];
    const hasDbStock = dbStockRaw !== undefined && dbStockRaw !== null && Number.isFinite(Number(dbStockRaw));
    const computedStock = Math.max(0, nhapKho - xuatKho - soLuongBan);
    // Nếu DB đã có tồn kho > 0 hoặc chưa có phiếu nhập nào thì ưu tiên cột chuẩn Số lượng tồn; nếu DB = 0 mà có lịch sử nhập thì đồng bộ theo công thức sổ sách
    const tonKho =
      hasDbStock && (Number(dbStockRaw) > 0 || nhapKho === 0)
        ? Math.max(0, Number(dbStockRaw))
        : computedStock;

    const dbLatestPrice = Math.max(0, Number(material?.['Đơn giá nhập gần nhất'] ?? material?.['Giá nhập'] ?? 0) || 0);
    const avgImportPrice = nhapKho > 0 ? (importValMap.get(idNvl) || 0) / nhapKho : 0;
    const unitPrice = dbLatestPrice || latestImportPriceMap.get(idNvl) || avgImportPrice || 0;

    const canhBao = Math.max(0, Number(material?.['Số lượng cảnh báo']) || 0);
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
