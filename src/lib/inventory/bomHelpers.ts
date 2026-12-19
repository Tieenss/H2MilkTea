import storeRecipes from '@/data/store_recipes.json';

export interface BaristaRecipeGuide {
  id: string;
  productName: string;
  category: string;
  ingredients: string;
  formulaNote: string;
  allergens: string[];
  caffeineLevel: string;
  caloriesEstimate: string;
  dietaryAdvice: string;
  keywords: string[];
}

function normalizeRecipeLookup(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tra cứu hướng dẫn pha chế chuẩn (store_recipes.json — dùng chung giữa Bếp KDS và Trợ lý AI).
 */
export function findBaristaRecipe(productName: string): BaristaRecipeGuide | null {
  const norm = normalizeRecipeLookup(productName);
  if (!norm) return null;

  const recipes = storeRecipes as BaristaRecipeGuide[];
  // 1. Khớp trực tiếp tên công thức
  const exact = recipes.find((r) => {
    const rName = normalizeRecipeLookup(r.productName);
    return rName === norm || rName.includes(norm) || norm.includes(rName);
  });
  if (exact) return exact;

  // 2. Khớp theo từ khóa (ưu tiên từ khóa dài nhất khớp vào tên món)
  let best: { recipe: BaristaRecipeGuide; score: number } | null = null;
  for (const recipe of recipes) {
    for (const kw of recipe.keywords || []) {
      const normKw = normalizeRecipeLookup(kw);
      if (normKw.length >= 3 && norm.includes(normKw)) {
        const score = normKw.length;
        if (!best || score > best.score) {
          best = { recipe, score };
        }
      }
    }
  }
  return best ? best.recipe : null;
}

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

  if (smallToLarge && rawNeeded >= 1) {
    // Chỉ chia 1000 khi rawNeeded >= 1 (vd: 25 g -> 0.025 Kg); nếu rawNeeded < 1 (vd: 0.01) tức đã quy sẵn ra Kg/Lít
    if (convertedQty <= 0 || convertedQty >= rawNeeded) {
      const divisor = conversionRate > 1 ? conversionRate : 1000;
      factor = rawNeeded / divisor;
    }
  } else if (rawNeeded >= 1 && convertedQty > rawNeeded * 100 && conversionRate > 1) {
    // Chống trường hợp tổng quát bị nhân ngược hệ số quy đổi lớn (vd: 1000 thay vì 0.001)
    factor = rawNeeded / conversionRate;
  } else if (rawNeeded > 0 && rawNeeded < 1 && convertedQty > 0 && convertedQty < rawNeeded / 100) {
    // Chống trường hợp rawNeeded đã là Kg (0.01) nhưng convertedQty lại bị chia tiếp 1000 thành 0.00001
    factor = rawNeeded;
  }

  return Math.max(0, factor * unitCost);
}
