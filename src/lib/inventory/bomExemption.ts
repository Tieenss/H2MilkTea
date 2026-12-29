/**
 * Chuẩn hóa và lọc danh sách các sản phẩm được miễn cảnh báo định mức BOM
 * (ví dụ: đồ nhậu, món ăn vặt nhập lẻ theo bữa không phải đồ uống pha chế).
 */

export function normalizeBomExemptIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    const id = String(item ?? '').trim();
    if (id) unique.add(id);
  }
  return Array.from(unique).sort();
}

export function isProductBomExempt(
  productId: string | null | undefined,
  exemptIds?: readonly string[] | Set<string> | null
): boolean {
  const id = String(productId ?? '').trim();
  if (!id || !exemptIds) return false;
  if (exemptIds instanceof Set) {
    return exemptIds.has(id);
  }
  return exemptIds.includes(id);
}

export function filterUnconfiguredBomProducts<
  T extends { IDSP?: string; [key: string]: unknown }
>(
  products: readonly T[],
  configs: readonly { IDSP?: string; [key: string]: unknown }[],
  exemptIds?: readonly string[] | Set<string> | null
): T[] {
  const configuredIds = new Set<string>();
  for (const cfg of Array.isArray(configs) ? configs : []) {
    const id = String(cfg?.IDSP ?? '').trim();
    if (id) configuredIds.add(id);
  }

  const exemptSet =
    exemptIds instanceof Set
      ? exemptIds
      : new Set(normalizeBomExemptIds(exemptIds));

  return (Array.isArray(products) ? products : []).filter((p) => {
    const id = String(p?.IDSP ?? '').trim();
    if (!id) return false;
    const isActive =
      p['Hoạt động'] !== false &&
      p['Hoạt động'] !== 'false' &&
      String(p['Trạng thái'] ?? '').trim() !== 'Ngừng hoạt động';
    if (!isActive) return false;
    return !configuredIds.has(id) && !exemptSet.has(id);
  });
}
