import { describe, it, expect } from 'vitest';
import { calculateInvoiceTotal } from '@/app/(dashboard)/orders/utils/invoiceFormatters';
import { computeTotalMaterialValue } from '@/lib/inventory/stockValuation';
import { generateBacktestForecastRows, generateForecastData } from '@/app/(dashboard)/inventory/forecast/utils/formatters';
import { getUnconfiguredBomProducts, isBomRequiredProduct } from '@/lib/inventory/bomHelpers';
import { detectTableArea, groupTablesByArea } from '@/app/(dashboard)/tables/utils/constants';
import { getInventoryAndLowStock } from '@/lib/ai/erpTools';

describe('QA Bugfix Sprint 1-3 Regression Suite (BUG-01..BUG-17)', () => {
  it('BUG-01: calculateInvoiceTotal does not double-subtract Giảm giá when Tạm tính is present', () => {
    const standardInvoice = {
      IDHOADON: 'HD261217-0900-001',
      'Tạm tính': 100000,
      'Giảm giá': 20000,
      VAT: 0,
      'Tổng tiền': 80000,
      'Khách trả': 80000,
      'Tiền thừa': 0,
    };
    expect(calculateInvoiceTotal(standardInvoice)).toBe(80000);

    const legacyMatchedPaid = {
      IDHOADON: 'HD-LEG-1',
      'Giảm giá': 15000,
      VAT: 0,
      'Tổng tiền': 85000,
      'Khách trả': 100000,
      'Tiền thừa': 15000,
    };
    expect(calculateInvoiceTotal(legacyMatchedPaid)).toBe(85000);

    const legacyGrossInvoice = {
      IDHOADON: 'HD-LEG-2',
      'Giảm giá': 10000,
      VAT: 5000,
      'Tổng tiền': 100000,
    };
    expect(calculateInvoiceTotal(legacyGrossInvoice)).toBe(95000);
  });

  it('BUG-02: AI getInventoryAndLowStock prioritizes real NGUYENLIEU stock over NHAPXUATKHO net sum', async () => {
    const mockSupabase = {
      from: (table: string) => ({
        select: () => ({
          limit: async () => {
            if (table === 'NGUYENLIEU') {
              return {
                data: [
                  {
                    IDNguyenLieu: 'NL01',
                    'Tên nguyên liệu': 'Trà Oolong',
                    'Đơn vị tính': 'Kg',
                    'Số lượng tồn': 15,
                    'Số lượng cảnh báo': 5,
                    'Đơn giá nhập gần nhất': 180000,
                  },
                  {
                    IDNguyenLieu: 'NL02',
                    'Tên nguyên liệu': 'Trân châu đen',
                    'Đơn vị tính': 'Kg',
                    'Số lượng tồn': 1.5,
                    'Số lượng cảnh báo': 5,
                    'Đơn giá nhập gần nhất': 60000,
                  },
                ],
                error: null,
              };
            }
            if (table === 'NHAPXUATKHO') {
              return {
                data: [
                  {
                    IDGiaoDich: 'GD01',
                    LoaiGiaoDich: 'Xuất kho',
                    ChiTiet: [{ IDNguyenLieu: 'NL01', SoLuong: 23 }],
                  },
                ],
                error: null,
              };
            }
            return { data: [], error: null };
          },
        }),
      }),
    } as any;

    const reply = await getInventoryAndLowStock({
      supabaseAdmin: mockSupabase,
    });

    expect(reply.matched).toBe(true);
    expect(reply.message).toContain('Trân châu đen');
    expect(reply.message).not.toContain('Trà Oolong');
    expect(reply.message).not.toContain('-8');
    expect(reply.message).not.toContain('-23');
  });

  it('BUG-05: computeTotalMaterialValue aggregates current NGUYENLIEU stock accurately', () => {
    const materials = [
      { IDNguyenLieu: 'NL01', 'Số lượng tồn': 15, 'Đơn giá nhập gần nhất': 180000 },
      { IDNguyenLieu: 'NL02', 'Số lượng tồn': 2.5, 'Đơn giá nhập gần nhất': 60000 },
      { IDNguyenLieu: 'NL03', 'Số lượng tồn': -4, 'Đơn giá nhập gần nhất': 50000 },
    ];
    expect(computeTotalMaterialValue(materials)).toBe(15 * 180000 + Math.round(2.5 * 60000));
  });

  it('BUG-10: generateBacktestForecastRows emits evaluated backtest rows while generateForecastData returns period future rows', () => {
    const history = Array.from({ length: 30 }, (_, idx) => 2 + (idx % 3) * 0.2);
    const evaluated = generateBacktestForecastRows('NL01', 'Trà Oolong', history, 'moving_average', 'Kg', 1, 180000);
    const future = generateForecastData('NL01', 'Trà Oolong', history, 7, 'moving_average', 'Kg', evaluated.length + 1, 180000);

    expect(evaluated.length).toBeGreaterThan(0);
    expect(future).toHaveLength(7);
    expect(evaluated.every((r) => r.SoLuongThucTe > 0 && r.TyLeChinhXac > 0)).toBe(true);
    expect(future.every((r) => r.SoLuongThucTe === 0)).toBe(true);
  });

  it('BUG-15: getUnconfiguredBomProducts excludes non-BOM snack and pastry items', () => {
    const products = [
      { IDSP: 'SP001', 'Tên sản phẩm': 'Trà sữa trân châu', 'Loại sản phẩm': 'Trà sữa', 'Hoạt động': true },
      { IDSP: 'SP002', 'Tên sản phẩm': 'Hồng trà đào', 'Loại sản phẩm': 'Trà trái cây', 'Hoạt động': true },
      { IDSP: 'SP050', 'Tên sản phẩm': 'Hướng dương', 'Loại sản phẩm': 'Ăn vặt', 'Hoạt động': true },
      { IDSP: 'SP053', 'Tên sản phẩm': 'Tiramisu', 'Loại sản phẩm': 'Bánh ngọt', 'Hoạt động': true },
    ];
    const configs = [{ IDSP: 'SP001' }];

    expect(isBomRequiredProduct(products[2])).toBe(false);
    expect(isBomRequiredProduct(products[3])).toBe(false);

    const missing = getUnconfiguredBomProducts(products, configs);
    expect(missing.map((m) => m.IDSP)).toEqual(['SP002']);
  });

  it('BUG-11: groupTablesByArea maps dynamic DSBAN areas without empty ghost tabs', () => {
    const tables = [
      { IDBAN: 'B01', 'Tên bàn': 'Bàn 01', 'Khu vực': 'Tầng 1' },
      { IDBAN: 'SOFA01', 'Tên bàn': 'Sofa 01 (Tầng 2)', 'Khu vực': 'Tầng 2' },
      { IDBAN: 'B11', 'Tên bàn': 'Bàn 11 (Ngoài trời)', 'Khu vực': 'Ngoài trời' },
    ];

    expect(detectTableArea('Sofa 01 (Tầng 2)', 'Tầng 2')).toBe('Tầng 2');
    const groups = groupTablesByArea(tables, 'name-asc', () => false, false);
    expect(groups.map((g) => g.area)).toEqual(['Tầng 1', 'Tầng 2', 'Ngoài trời']);
  });
});
