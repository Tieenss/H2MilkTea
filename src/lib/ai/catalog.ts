import type { CatalogProduct, ProductMatch, ProductResolution } from './types';

interface RawProduct {
  IDSP?: unknown;
  'Tên sản phẩm'?: unknown;
  'Loại sản phẩm'?: unknown;
  'Đơn vị tính'?: unknown;
  'Đơn giá'?: unknown;
  'Trạng thái'?: unknown;
}

const MATCH_THRESHOLD = 0.6;
const AMBIGUITY_MARGIN = 0.10;

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function toCatalogProduct(raw: RawProduct): CatalogProduct | null {
  const id = String(raw.IDSP || '').trim();
  const name = String(raw['Tên sản phẩm'] || '').trim();
  const price = Number(raw['Đơn giá']);

  if (!id || !name || !Number.isFinite(price)) {
    return null;
  }

  return {
    id,
    name,
    category: String(raw['Loại sản phẩm'] || 'Khác').trim(),
    unit: String(raw['Đơn vị tính'] || 'Cái').trim(),
    price,
    status: String(raw['Trạng thái'] || '').trim(),
  };
}

/**
 * Kiểm tra trạng thái sản phẩm có đang ngừng bán / hết hàng hay không (single source of truth).
 * Trả về `false` cho các trạng thái còn phục vụ như "Hoạt động", "Đang hoạt động", "Còn hàng", hoặc rỗng.
 */
export function isInactiveProductStatus(status?: unknown): boolean {
  const norm = normalizeSearchText(String(status || ''));
  if (!norm) return false;
  return (
    norm.includes('ngung') ||
    norm.includes('het hang') ||
    norm.includes('tam khoa') ||
    norm === 'an' ||
    norm === 'inactive' ||
    norm === 'disabled'
  );
}

/**
 * Kiểm tra trạng thái dòng định mức BOM (CAUHINH) có đang tạm ngừng hay không.
 */
export function isInactiveBomStatus(status?: unknown): boolean {
  const norm = normalizeSearchText(String(status || ''));
  if (!norm) return false;
  return norm.includes('ngung') || norm === 'inactive' || norm === 'disabled';
}

export function toActiveCatalog(products: RawProduct[]): CatalogProduct[] {
  return products
    .map(toCatalogProduct)
    .filter((product): product is CatalogProduct => Boolean(product))
    .filter((product) => !isInactiveProductStatus(product.status));
}

export const COMMON_ALIASES: Record<string, string> = {
  'ts': 'tra sua',
  'cf': 'ca phe',
  'cafe': 'ca phe',
  'dcs': 'tra dao cam sa',
  'bx': 'bac xiu',
  'tt': 'truyen thong',
  'tc': 'tran chau',
  'olong': 'tra o long',
};

export function expandAliases(text: string): string {
  const normalized = normalizeSearchText(text);
  const words = normalized.split(' ');
  const replaced = words.map((w) => COMMON_ALIASES[w] || w);
  return replaced.join(' ');
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,      // deletion
        curr[j - 1] + 1,  // insertion
        prev[j - 1] + cost // substitution
      );
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[b.length];
}

export function levenshteinSimilarity(a: string, b: string): number {
  const normA = normalizeSearchText(a);
  const normB = normalizeSearchText(b);
  if (!normA && !normB) return 1;
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const maxLen = Math.max(normA.length, normB.length);
  const dist = levenshteinDistance(normA, normB);
  return Number((1 - dist / maxLen).toFixed(4));
}

function scoreProduct(query: string, product: CatalogProduct): ProductMatch {
  const normalizedQuery = normalizeSearchText(query);
  const expandedQuery = expandAliases(query);
  const normalizedName = normalizeSearchText(product.name);

  if (!normalizedQuery || !normalizedName) {
    return { product, score: 0, exact: false };
  }

  if (normalizedQuery === normalizedName || expandedQuery === normalizedName) {
    return { product, score: 1, exact: true };
  }

  // Tên món chứa toàn bộ query HOẶC query chứa trọn vẹn tên món (ví dụ: query "nước ép dưa hấu" chứa "ép dưa hấu")
  if (
    normalizedName.includes(normalizedQuery) ||
    normalizedName.includes(expandedQuery) ||
    normalizedQuery.includes(normalizedName) ||
    expandedQuery.includes(normalizedName)
  ) {
    return { product, score: 0.95, exact: false };
  }

  const queryTokens = Array.from(new Set([...normalizedQuery.split(' '), ...expandedQuery.split(' ')].filter(Boolean)));
  const nameTokens = Array.from(new Set(normalizedName.split(' ').filter(Boolean)));
  const nameTokenSet = new Set(nameTokens);

  let matchedWeight = 0;
  for (const qt of queryTokens) {
    if (nameTokenSet.has(qt)) {
      matchedWeight += 1;
    } else if (qt.length >= 4) {
      let bestTokenSim = 0;
      for (const nt of nameTokens) {
        if (nt.length < 4) continue;
        const sim = levenshteinSimilarity(qt, nt);
        if (sim > bestTokenSim) {
          bestTokenSim = sim;
        }
      }
      if (bestTokenSim >= 0.78) {
        matchedWeight += bestTokenSim * 0.9;
      }
    }
  }

  let f1 = 0;
  if (queryTokens.length > 0 && nameTokens.length > 0 && matchedWeight > 0) {
    const precision = Math.min(1, matchedWeight / queryTokens.length);
    const recall = Math.min(1, matchedWeight / nameTokens.length);
    f1 = (2 * precision * recall) / (precision + recall);
  }

  // Chặn đánh tráo nhóm nhạy cảm dị ứng sữa / caffeine (vd: "sữa tươi ..." không được thành "trà sữa ...", "trà xoài" không được thành "trà sữa xoài")
  const qHasTraSua = /\btra\s+sua\b/.test(normalizedQuery);
  const pIsTraSua = /\btra\s+sua\b/.test(normalizedName);
  if (pIsTraSua && !qHasTraSua) {
    const qStartsSuaTuoi = /\bsua\s+tuoi\b/.test(normalizedQuery);
    const qHasTraOnly = /\btra\b/.test(normalizedQuery) && !/\bsua\b/.test(normalizedQuery);
    if (qStartsSuaTuoi || qHasTraOnly) {
      return { product, score: 0, exact: false };
    }
  }

  // Đánh giá tương đồng chuỗi toàn phần bằng Levenshtein cho lỗi chính tả nhỏ:
  // Chuỗi ngắn (< 10 ký tự như "bac siu" -> "bac xiu") yêu cầu >= 0.85 để tránh nhầm "tra xoai" <-> "tra vai"
  let fuzzyScore = 0;
  const minLenNorm = Math.min(normalizedQuery.length, normalizedName.length);
  const minLenExp = Math.min(expandedQuery.length, normalizedName.length);
  const minSimRequired = minLenNorm < 10 ? 0.85 : 0.72;
  if (minLenNorm >= 4) {
    const sim = levenshteinSimilarity(normalizedQuery, normalizedName);
    if (sim >= minSimRequired) {
      fuzzyScore = Math.max(fuzzyScore, Math.min(0.94, sim));
    }
  }
  const minExpSimRequired = minLenExp < 10 ? 0.85 : 0.72;
  if (expandedQuery !== normalizedQuery && minLenExp >= 4) {
    const sim = levenshteinSimilarity(expandedQuery, normalizedName);
    if (sim >= minExpSimRequired) {
      fuzzyScore = Math.max(fuzzyScore, Math.min(0.94, sim));
    }
  }

  const bestScore = Math.max(f1, fuzzyScore);
  return { product, score: Number(bestScore.toFixed(3)), exact: false };
}

export function resolveProduct(
  query: string,
  products: CatalogProduct[],
): ProductResolution {
  const matches = products
    .map((product) => scoreProduct(query, product))
    .filter((match) => match.score >= MATCH_THRESHOLD)
    .sort((left, right) => right.score - left.score);

  if (matches.length === 0) {
    return { status: 'not_found', candidates: [] };
  }

  const [best, second] = matches;
  if (best.exact || !second || best.score - second.score >= AMBIGUITY_MARGIN) {
    return { status: 'resolved', product: best.product, score: best.score };
  }

  return { status: 'ambiguous', candidates: matches.slice(0, 5) };
}
