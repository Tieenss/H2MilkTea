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
