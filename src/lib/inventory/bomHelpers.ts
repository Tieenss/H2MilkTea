export const NON_BOM_CATEGORIES = new Set([
  'ăn vặt',
  'bánh ngọt',
  'topping',
  'phụ thu',
  'khác',
]);

/**
 * Xác định sản phẩm có bắt buộc gán công thức BOM (pha chế) hay không.
 * Loại trừ các món bán thẳng / ăn vặt / bánh ngọt để tránh cảnh báo giả.
 */
export function isBomRequiredProduct(product: object): boolean {
  const rec = product as Record<string, unknown>;
  const id = String(rec['IDSP'] || '').trim();
  if (!id) return false;
  const active = rec['Hoạt động'] !== false && rec['Hoạt động'] !== 'false';
  if (!active) return false;
  const category = String(rec['Loại sản phẩm'] || '').trim().toLowerCase();
  if (category && NON_BOM_CATEGORIES.has(category)) return false;
  return true;
}

export function getUnconfiguredBomProducts<T extends object>(
  products: T[],
  configs: readonly object[]
): T[] {
  const configuredIds = new Set(
    (configs || [])
      .map((c) => String((c as Record<string, unknown>)['IDSP'] || '').trim())
      .filter(Boolean)
  );
  return (products || []).filter((p) => {
    if (!isBomRequiredProduct(p)) return false;
    const id = String((p as Record<string, unknown>)['IDSP'] || '').trim();
    return !configuredIds.has(id);
  });
}

const SMALL_RECIPE_UNITS = new Set(['g', 'gr', 'gram', 'gam', 'ml']);
const LARGE_STOCK_UNIT_KEYWORDS = ['kg', 'kilogram', 'lít', 'lit', 'hộp', 'chai', 'gói', 'bao', 'thùng', 'lon'];

function isLargeStockUnit(stockUnit: string): boolean {
  const norm = stockUnit.toLowerCase().trim();
  if (!norm) return false;
  if (norm === 'l') return true;
  return LARGE_STOCK_UNIT_KEYWORDS.some((u) => norm.includes(u));
}

/**
 * Tính chi phí nguyên liệu (VNĐ) cho 1 dòng định mức BOM, tự động chống sai lệch
 * đơn vị quy đổi (ví dụ: dùng 25 g trên đơn vị kho Kg nhưng bị lưu Số lượng quy đổi = 25000 hoặc 25).
 */
export function computeBomItemCost(params: {
  unitCost: number;
  rawNeeded: number;
  convertedQty?: number;
  conversionRate?: number;
  useUnit?: string;
  stockUnit?: string;
}): number {
  const unitCost = Number(params.unitCost) || 0;
  if (unitCost <= 0) return 0;

  const rawNeeded = Number(params.rawNeeded) || 0;
  const convertedQty = Number(params.convertedQty) || 0;
  const conversionRate = Number(params.conversionRate) || 0;
  const useUnit = String(params.useUnit || '').toLowerCase().trim();
  const stockUnit = String(params.stockUnit || '').toLowerCase().trim();

  const smallToLarge = SMALL_RECIPE_UNITS.has(useUnit) && isLargeStockUnit(stockUnit);

  let factor = convertedQty > 0 ? convertedQty : rawNeeded;

  if (smallToLarge && rawNeeded > 0) {
    // Nếu Số lượng quy đổi bị trống HOẶC bị nhân ngược hệ số (>= rawNeeded), chuẩn hóa về chia 1000 (hoặc chia conversionRate > 1)
    if (convertedQty <= 0 || convertedQty >= rawNeeded) {
      const divisor = conversionRate > 1 ? conversionRate : 1000;
      factor = rawNeeded / divisor;
    }
  } else if (rawNeeded > 0 && convertedQty > rawNeeded * 100 && conversionRate > 1) {
    // Chống trường hợp tổng quát bị nhân ngược hệ số quy đổi lớn (vd: 1000 thay vì 0.001)
    factor = rawNeeded / conversionRate;
  }

  return Math.max(0, factor * unitCost);
}
