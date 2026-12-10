import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeUnifiedMaterialStock } from '@/lib/inventory/stockValuation';
import { generateForecastData } from '@/app/(dashboard)/inventory/forecast/utils/formatters';
import { INITIAL_NOTIFICATIONS } from '@/utils/notificationStore';

describe('Phase 3 (P0): Clean Demo Web, Unified Stock Valuation, Real BOM Forecast & UI Polish', () => {
  it('3.1: Dashboard không còn chuỗi hardcode "15 Bàn & QR", "53 Món • 129 BOM", "ERP ACID & BOM 100%"', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/app/(dashboard)/dashboard/page.tsx'), 'utf8');
    expect(src).not.toContain('15 Bàn &amp; QR');
    expect(src).not.toContain('53 Món • 129 BOM');
    expect(src).not.toContain('ERP ACID &amp; BOM 100%');
    expect(src).toContain('liveMetrics.tablesCount');
    expect(src).toContain('liveMetrics.bomCount');
  });

  it('3.3: computeUnifiedMaterialStock thống nhất tồn kho, bỏ đơn đã hủy và phân biệt Sắp hết (ton > 0 && ton <= canhBao) vs Hết hàng (ton <= 0)', () => {
    const rows = computeUnifiedMaterialStock({
      materials: [
        { IDNguyenLieu: 'NL01', 'Tên nguyên liệu': 'Trà Oolong', 'Đơn vị tính': 'Kg', 'Số lượng cảnh báo': 5, 'Số lượng tồn': 0, 'Đơn giá nhập gần nhất': 120000 },
        { IDNguyenLieu: 'NL02', 'Tên nguyên liệu': 'Sữa tươi', 'Đơn vị tính': 'Hộp', 'Số lượng cảnh báo': 10, 'Số lượng tồn': 4, 'Đơn giá nhập gần nhất': 35000 },
        { IDNguyenLieu: 'NL03', 'Tên nguyên liệu': 'Đường mía', 'Đơn vị tính': 'Kg', 'Số lượng cảnh báo': 5, 'Số lượng tồn': 20, 'Đơn giá nhập gần nhất': 25000 },
      ],
      transactions: [],
      orderDetails: [
        { IDHOADON: 'HD01', IDSP: 'SP01', 'Số lượng': 10 },
        { IDHOADON: 'HD_CANCEL', IDSP: 'SP01', 'Số lượng': 999 },
      ],
      productMaterials: [
        { IDSP: 'SP01', IDNguyenLieu: 'NL03', 'Số lượng quy đổi': 0.02, 'Trạng thái': 'Hoạt động' },
      ],
      invoices: [
        { IDHOADON: 'HD01', 'Trạng thái': 'Đã thanh toán' },
        { IDHOADON: 'HD_CANCEL', 'Trạng thái': 'Đã hủy' },
      ],
    });

    // NL01 tồn = 0 -> Hết hàng, KHÔNG bị đếm nhầm vào Sắp hết
    expect(rows[0].isOutOfStock).toBe(true);
    expect(rows[0].isLowStock).toBe(false);
    // NL02 tồn = 4 <= cảnh báo 10 và > 0 -> Sắp hết
    expect(rows[1].isOutOfStock).toBe(false);
    expect(rows[1].isLowStock).toBe(true);
    expect(rows[1]['Giá trị tồn']).toBe(140000);
    // NL03 chỉ tính tiêu hao BOM cho HD01 (10 * 0.02 = 0.2), bỏ qua HD_CANCEL
    expect(rows[2]['Số lượng bán']).toBe(0.2);
  });

  it('3.4: generateForecastData dùng đơn giá nhập thật (không hardcode 45000) và không nhân hệ số mùa/thứ giả', () => {
    const history = Array.from({ length: 30 }, () => 2);
    const result = generateForecastData('NL01', 'Trà Oolong', history, 7, 'moving_average', 'Kg', 1, 120000);
    expect(result).toHaveLength(7);
    expect(result[0].SoLuongDuBao).toBe(2);
    expect(result[0].DonGia).toBe(120000);
    expect(result[0].GiaTriDuBao).toBe(240000);
  });

  it('3.5, 3.7, 3.8, 3.9: Kiểm tra đã gỡ Analytics 400, QABugReporter trên /order/*, Trang 0, nút dev trên /reports/sales, thông báo giả và shouldShiftDates', () => {
    const layoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(layoutSrc).toContain("NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS === 'true'");

    const orderLayoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/order/layout.tsx'), 'utf8');
    expect(orderLayoutSrc).not.toContain('QABugReporter');

    const invoiceTableSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/(dashboard)/orders/components/InvoiceDataTable.tsx'), 'utf8');
    expect(invoiceTableSrc).toContain('(table.getState().pagination?.pageIndex ?? 0) + 1');

    const userGuideSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/(dashboard)/user-guide/page.tsx'), 'utf8');
    expect(userGuideSrc).not.toContain('<main');

    const authUtilsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/authUtils.ts'), 'utf8');
    expect(authUtilsSrc).toContain('const shouldShiftDates = false;');

    expect(INITIAL_NOTIFICATIONS).toEqual([]);
  });
});
