import { describe, expect, it } from 'vitest';
import {
  isInactiveBomStatus,
  isInactiveProductStatus,
  normalizeSearchText,
  resolveProduct,
  toActiveCatalog,
} from '@/lib/ai/catalog';

describe('product catalog resolver', () => {
  const products = toActiveCatalog([
    {
      IDSP: 'SP001',
      'Tên sản phẩm': 'Trà sữa nướng',
      'Loại sản phẩm': 'Trà sữa',
      'Đơn vị tính': 'Ly',
      'Đơn giá': '30000',
      'Trạng thái': 'Hoạt động',
    },
    {
      IDSP: 'SP002',
      'Tên sản phẩm': 'Trà sữa nướng đặc biệt',
      'Loại sản phẩm': 'Trà sữa',
      'Đơn vị tính': 'Ly',
      'Đơn giá': '35000',
      'Trạng thái': 'Hoạt động',
    },
    {
      IDSP: 'SP003',
      'Tên sản phẩm': 'Món đã ngừng bán',
      'Loại sản phẩm': 'Trà sữa',
      'Đơn vị tính': 'Ly',
      'Đơn giá': '10000',
      'Trạng thái': 'Ngừng hoạt động',
    },
  ]);

  it('normalizes Vietnamese text and punctuation', () => {
    expect(normalizeSearchText('  Trà-Sữa NƯỚNG  ')).toBe('tra sua nuong');
  });

  it('resolves an exact active product', () => {
    const result = resolveProduct('tra sua nuong', products);
    expect(result.status).toBe('resolved');
    if (result.status === 'resolved') expect(result.product.id).toBe('SP001');
  });

  it('does not return inactive products', () => {
    expect(resolveProduct('món đã ngừng bán', products).status).toBe('not_found');
  });

  it('normalizes product active/inactive statuses consistently', () => {
    expect(isInactiveProductStatus('Hoạt động')).toBe(false);
    expect(isInactiveProductStatus('Đang hoạt động')).toBe(false);
    expect(isInactiveProductStatus('Còn hàng')).toBe(false);
    expect(isInactiveProductStatus('')).toBe(false);

    expect(isInactiveProductStatus('Ngừng hoạt động')).toBe(true);
    expect(isInactiveProductStatus('Ngừng kinh doanh')).toBe(true);
    expect(isInactiveProductStatus('Ngừng bán')).toBe(true);
    expect(isInactiveProductStatus('Hết hàng')).toBe(true);
    expect(isInactiveProductStatus('Tạm ngừng')).toBe(true);

    const mixed = toActiveCatalog([
      { IDSP: 'A1', 'Tên sản phẩm': 'Trà A', 'Đơn giá': 20000, 'Trạng thái': 'Hoạt động' },
      { IDSP: 'A2', 'Tên sản phẩm': 'Trà B', 'Đơn giá': 25000, 'Trạng thái': 'Đang hoạt động' },
      { IDSP: 'A3', 'Tên sản phẩm': 'Trà C', 'Đơn giá': 25000, 'Trạng thái': 'Còn hàng' },
      { IDSP: 'A4', 'Tên sản phẩm': 'Trà D', 'Đơn giá': 25000, 'Trạng thái': '' },
      { IDSP: 'I1', 'Tên sản phẩm': 'Trà E', 'Đơn giá': 25000, 'Trạng thái': 'Hết hàng' },
      { IDSP: 'I2', 'Tên sản phẩm': 'Trà F', 'Đơn giá': 25000, 'Trạng thái': 'Ngừng kinh doanh' },
    ]);
    expect(mixed.map((p) => p.id)).toEqual(['A1', 'A2', 'A3', 'A4']);
  });

  it('normalizes BOM statuses consistently', () => {
    expect(isInactiveBomStatus('Hoạt động')).toBe(false);
    expect(isInactiveBomStatus('Đang hoạt động')).toBe(false);
    expect(isInactiveBomStatus('')).toBe(false);

    expect(isInactiveBomStatus('Tạm ngừng')).toBe(true);
    expect(isInactiveBomStatus('Ngừng hoạt động')).toBe(true);
  });
});
