import { describe, expect, it } from 'vitest';
import {
  normalizeBomExemptIds,
  isProductBomExempt,
  filterUnconfiguredBomProducts,
} from '@/lib/inventory/bomExemption';
import { normalizeFeatureConfig } from '@/lib/settings/featureFlags';

describe('BOM Exemption for Non-Beverage Products', () => {
  it('normalizes, trims, deduplicates and sorts product IDs', () => {
    expect(normalizeBomExemptIds([' SP081 ', 'SP080', '', 'SP081', null, 'SP099'])).toEqual([
      'SP080',
      'SP081',
      'SP099',
    ]);
    expect(normalizeBomExemptIds(undefined)).toEqual([]);
  });

  it('checks exemption against both array and Set', () => {
    expect(isProductBomExempt('SP080', ['SP080', 'SP081'])).toBe(true);
    expect(isProductBomExempt('SP001', ['SP080', 'SP081'])).toBe(false);
    expect(isProductBomExempt('SP081', new Set(['SP081']))).toBe(true);
    expect(isProductBomExempt('', ['SP080'])).toBe(false);
  });

  it('excludes configured, inactive, and BOM-exempt products from missing BOM warnings', () => {
    const products = [
      { IDSP: 'SP001', 'Tên sản phẩm': 'TRÀ CHANH', 'Trạng thái': 'Hoạt động' },
      { IDSP: 'SP002', 'Tên sản phẩm': 'TRÀ ĐÀO', 'Trạng thái': 'Hoạt động' },
      { IDSP: 'SP080', 'Tên sản phẩm': 'Bò xào cải/măng', 'Trạng thái': 'Hoạt động' },
      { IDSP: 'SP081', 'Tên sản phẩm': 'Giò bò luộc', 'Trạng thái': 'Hoạt động' },
      { IDSP: 'SP099', 'Tên sản phẩm': 'Món ngừng bán', 'Trạng thái': 'Ngừng hoạt động' },
    ];
    const configs = [{ IDSP: 'SP001' }];

    const unconfigured = filterUnconfiguredBomProducts(products, configs, ['SP080', 'SP081']);
    expect(unconfigured.map((p) => p.IDSP)).toEqual(['SP002']);
  });

  it('preserves bomExemptProductIds inside normalizeFeatureConfig', () => {
    const normalized = normalizeFeatureConfig({
      bomExemptProductIds: ['SP082', 'SP080', 'SP082'],
    });
    expect(normalized.bomExemptProductIds).toEqual(['SP080', 'SP082']);
  });
});
