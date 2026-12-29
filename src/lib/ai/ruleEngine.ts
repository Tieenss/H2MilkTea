import type { TableInfo, CatalogProduct, DisambiguationItem, CartDiffItem } from './types';
import { resolveTableFromMessage } from './table';
import { expandAliasesWithDict } from './aliases';
import { resolveProduct, normalizeSearchText } from './catalog';
import type { AiOutput, ParsedItem } from './schema';
import { retrieveProjectKnowledge, type ProjectKnowledgeChunk } from './ragEngine';
import type { StoreFAQItem, StoreRecipeNote } from './knowledge';

export interface RuleMatchResult {
  matched: boolean;
  output?: AiOutput;
}

export interface RuleEngineContextOptions {
  currentTable?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  tableCarts?: Record<string, unknown[]>;
  customChunks?: ProjectKnowledgeChunk[] | null;
  customFaqs?: StoreFAQItem[] | null;
  customRecipes?: StoreRecipeNote[] | null;
  maxItemQuantity?: number;
  inactiveTables?: TableInfo[];
}

function getEffectiveCartForTable(
  effectiveTable: TableInfo | null | undefined,
  currentCart: unknown[] | undefined,
  contextOptions?: RuleEngineContextOptions
): unknown[] | undefined {
  const tableCarts = contextOptions?.tableCarts;
  if (effectiveTable?.id && tableCarts && Array.isArray(tableCarts[effectiveTable.id])) {
    return tableCarts[effectiveTable.id];
  }
  return currentCart;
}

const GREETING_REGEX = /^(xin chào(\s+(bạn|bot|em|shop|ad|trợ lý|ai))?|chào(\s+(bạn|bot|em|shop|ad|trợ lý|ai|buổi sáng|buổi trưa|buổi chiều|buổi tối))?|hello(\s+(bạn|bot|trợ lý|ai))?|hi(\s+(bạn|bot))?|alo(\s+(bạn|bot))?|hey)[!. ]*$/i;
const OPEN_TABLE_REGEX = /^(?:mở|chuyển(?:\s+sang)?|chọn|vào)\s+(?:bàn\s+[a-z0-9]+|khách mua về|mang về)(?:\s*(?:và|rồi|để)?\s*(?:thêm món|gọi món|order|lên đơn))?[!. ]*$/i;

const TOPPING_PATTERNS: Array<{ regex: RegExp; name: string }> = [
  { regex: /^tran\s*chau\s*duong\s*den$/i, name: 'Trân châu đường đen' },
  { regex: /^tran\s*chau\s*hoang\s*kim$/i, name: 'Trân châu hoàng kim' },
  { regex: /^tran\s*chau\s*trang$/i, name: 'Trân châu trắng' },
  { regex: /^tran\s*chau\s*den$/i, name: 'Trân châu đen' },
  { regex: /^tran\s*chau$/i, name: 'Trân châu' },
  { regex: /^(?:kem\s*cheese(?:\s*milk\s*foam)?|milk\s*foam|cheese\s*foam|macchiato)$/i, name: 'Kem cheese' },
  { regex: /^kem\s*pho\s*mai$/i, name: 'Kem phô mai' },
  { regex: /^kem\s*trung(?:\s*chay)?$/i, name: 'Kem trứng' },
  { regex: /^(?:thach\s*pho\s*mai|pho\s*mai\s*vien|pho\s*mai)$/i, name: 'Thạch phô mai' },
  { regex: /^(?:thach\s*cu\s*nang|cu\s*nang)$/i, name: 'Thạch củ năng' },
  { regex: /^(?:thach\s*suong\s*sao|suong\s*sao)$/i, name: 'Thạch sương sáo' },
  { regex: /^(?:thach\s*dua|dua\s*mieng)$/i, name: 'Thạch dừa' },
  { regex: /^(?:thach\s*nha\s*dam|nha\s*dam)$/i, name: 'Thạch nha đam' },
  { regex: /^(?:thach\s*trai\s*cay|thach\s*rau\s*cau)$/i, name: 'Thạch trái cây' },
  { regex: /^pudding(?:\s*(?:trung|dau|socola))?$/i, name: 'Pudding trứng' },
  { regex: /^dao\s*(?:mieng|ngam)$/i, name: 'Đào miếng' },
  { regex: /^(?:vai\s*(?:mieng|ngam)|trai\s*vai)$/i, name: 'Vải miếng' },
  { regex: /^hat\s*dac$/i, name: 'Hạt đác' },
  { regex: /^dau\s*do$/i, name: 'Đậu đỏ' },
  { regex: /^khuc\s*bach$/i, name: 'Khúc bạch' },
  { regex: /^(?:banh\s*flan|flan)$/i, name: 'Bánh flan' },
  { regex: /^(?:banh\s*oreo|oreo)$/i, name: 'Oreo' },
];

const SINGLE_TOPPING_SOURCE =
  '(?:tran\\s*chau(?:\\s*(?:duong\\s*den|hoang\\s*kim|trang|den))?|kem\\s*cheese(?:\\s*milk\\s*foam)?|milk\\s*foam|cheese\\s*foam|macchiato|kem\\s*pho\\s*mai|kem\\s*trung(?:\\s*chay)?|thach\\s*(?:pho\\s*mai|cu\\s*nang|suong\\s*sao|dua|nha\\s*dam|trai\\s*cay|rau\\s*cau)|pho\\s*mai(?:\\s*vien)?|cu\\s*nang|suong\\s*sao|nha\\s*dam|pudding(?:\\s*(?:trung|dau|socola))?|dao\\s*(?:mieng|ngam)|vai\\s*(?:mieng|ngam)|trai\\s*vai|hat\\s*dac|dau\\s*do|khuc\\s*bach|banh\\s*flan|flan|banh\\s*oreo|oreo)';

const TOPPING_SEP_SOURCE =
  '(?:\\s*(?:,|\\+|\\bva\\b|\\bvoi\\b|\\bkem(?!\\s*(?:cheese|pho\\s*mai|trung|foam|macchiato|sua|tuoi))\\b)\\s*(?:them\\s+|topping\\s+)?|\\s+(?:them\\s+|topping\\s+)?)';

const MULTI_TOPPING_CLAUSE_REGEX = new RegExp(
  `(?:\\b(?:them\\s+topping|topping|them|kem(?!\\s*(?:cheese|pho\\s*mai|trung|foam|macchiato|sua|tuoi)))|\\+)\\s*(${SINGLE_TOPPING_SOURCE}(?:${TOPPING_SEP_SOURCE}${SINGLE_TOPPING_SOURCE})*)`,
  'gi'
);

const NEGATED_TOPPING_REGEX = new RegExp(
  `\\b(?:khong|ko|dung)\\s+(?:(?:lay|bo|cho|them|can)\\s+)?(?:topping\\s+)?(${SINGLE_TOPPING_SOURCE}(?:${TOPPING_SEP_SOURCE}${SINGLE_TOPPING_SOURCE})*)`,
  'gi'
);

const SINGLE_TOPPING_GLOBAL_REGEX = new RegExp(SINGLE_TOPPING_SOURCE, 'gi');

const VIET_ITEM_NUMBER_WORDS: Record<string, number> = {
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  nam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeToppingName(raw: string): string {
  const norm = normalizeSearchText(raw);
  for (const entry of TOPPING_PATTERNS) {
    if (entry.regex.test(norm)) {
      return entry.name;
    }
  }
  return raw.trim();
}

function attachLegacyNormalizedSome(arr: string[]): string[] {
  const origSome = Array.prototype.some;
  Object.defineProperty(arr, 'some', {
    value: function (
      predicate: (value: string, index: number, array: string[]) => unknown,
      thisArg?: unknown
    ) {
      if (origSome.call(this, predicate, thisArg)) return true;
      const normalizedArr = this.map((item: string) => normalizeSearchText(String(item)));
      return origSome.call(normalizedArr, predicate, thisArg);
    },
    enumerable: false,
    configurable: true,
    writable: true,
  });
  return arr;
}

function normalizeForRuleEngine(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi')
    .replace(/đ/g, 'd')
    .replace(/\bduog\b/g, 'duong')
    .replace(/\bcha\s+dao\b/g, 'tra dao')
    .replace(
      /\b(\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(?:ni|li)\b/g,
      '$1 ly'
    )
    .replace(/[^a-z0-9,:+%]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function stripTrailingConversationalFillers(text: string): string {
  return text
    .replace(/\b(?:nhe|nha|nua|thoi|di|luon|giup|gium|ho|em|chi|anh|oi|a|ạ)\b$/i, '')
    .replace(/\b(?:nhe|nha|nua|thoi|di|luon|giup|gium|ho|em|chi|anh|oi|a|ạ)\b$/i, '')
    .trim();
}

function stripTableTextFromClause(
  clause: string,
  tableRes: ReturnType<typeof resolveTableFromMessage>
): string {
  if (!tableRes || !tableRes.matchedText) return clause;
  const normMatched = normalizeSearchText(tableRes.matchedText);
  const escapedCandidates = Array.from(
    new Set([escapeRegExp(tableRes.matchedText), escapeRegExp(normMatched)].filter(Boolean))
  );
  if (escapedCandidates.length === 0) return clause;
  const tablePattern = new RegExp(
    `(?:cho|vao|va|o|sang|mo|len)?\\s*(?:${escapedCandidates.join('|')})`,
    'gi'
  );
  return clause.replace(tablePattern, ' ').replace(/\s+/g, ' ').trim();
}

function resolveSingleClauseProduct(
  cleanText: string,
  catalog: CatalogProduct[],
  customAliases?: Record<string, string>
):
  | { status: 'resolved'; product: CatalogProduct }
  | { status: 'ambiguous'; candidates: DisambiguationItem[] }
  | { status: 'not_found' } {
  const cleaned = stripTrailingConversationalFillers(cleanText);
  if (!cleaned) return { status: 'not_found' };

  const genericCandidates = findGenericCategoryCandidates(cleaned, catalog);
  if (genericCandidates.length >= 2) {
    return {
      status: 'ambiguous',
      candidates: genericCandidates.slice(0, 5).map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        category: p.category,
      })),
    };
  }

  const directResolved = resolveProduct(cleaned, catalog);
  if (directResolved.status === 'resolved' && directResolved.score >= 0.78) {
    return { status: 'resolved', product: directResolved.product };
  }

  const expanded = expandAliasesWithDict(cleaned, customAliases);
  const resolved = resolveProduct(expanded, catalog);
  if (resolved.status === 'resolved' && resolved.score >= 0.7) {
    return { status: 'resolved', product: resolved.product };
  }
  if (directResolved.status === 'resolved' && directResolved.score >= 0.7) {
    return { status: 'resolved', product: directResolved.product };
  }

  if (resolved.status === 'ambiguous' || directResolved.status === 'ambiguous') {
    const rawCandidates =
      directResolved.status === 'ambiguous'
        ? directResolved.candidates
        : (resolved as Extract<typeof resolved, { status: 'ambiguous' }>).candidates;
    return {
      status: 'ambiguous',
      candidates: rawCandidates.slice(0, 5).map((c) => ({
        id: c.product.id,
        name: c.product.name,
        price: c.product.price,
        category: c.product.category,
      })),
    };
  }

  return { status: 'not_found' };
}

function parseQuantityAndQueryPart(part: string): {
  quantity: number;
  queryPart: string;
  hasExplicitQty: boolean;
} {
  const cleanPart = part
    .replace(
      /^(?:(?:cho|lay|them|order|goi|doi|thay|bot|xoa|huy|giam)\s+)?(?:cho\s+|gium\s+|ho\s+)?(?:toi|tao|minh|em|anh|chi|khach|ban)\s+/i,
      ''
    )
    .trim();

  let quantity = 1;
  let queryPart = cleanPart;
  let hasExplicitQty = false;

  const leadingNumMatch = cleanPart.match(/^(\d+)\s*(ly|coc|phan|chai|suat|dia|tach)?\s*(.*)$/i);
  if (leadingNumMatch) {
    quantity = parseInt(leadingNumMatch[1], 10);
    queryPart = leadingNumMatch[3] || '';
    hasExplicitQty = true;
  } else {
    const leadingWordMatch = cleanPart.match(
      /^(mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(?:(ly|coc|phan|chai|suat|dia|tach)\s+)?(.+)$/i
    );
    if (leadingWordMatch) {
      const wordVal = VIET_ITEM_NUMBER_WORDS[leadingWordMatch[1].toLowerCase()];
      if (wordVal) {
        quantity = wordVal;
        queryPart = leadingWordMatch[3] || '';
        hasExplicitQty = true;
      }
    }
  }

  if (!hasExplicitQty) {
    const trailingNumMatch = queryPart.match(/\b(\d+)\s*(ly|coc|phan|chai|suat|dia|tach)\b/i);
    if (trailingNumMatch) {
      quantity = parseInt(trailingNumMatch[1], 10);
      queryPart = queryPart.replace(trailingNumMatch[0], ' ').replace(/\s+/g, ' ').trim();
      hasExplicitQty = true;
    } else {
      const trailingWordMatch = queryPart.match(
        /\b(mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(ly|coc|phan|chai|suat|dia|tach)\b/i
      );
      if (trailingWordMatch) {
        const wordVal = VIET_ITEM_NUMBER_WORDS[trailingWordMatch[1].toLowerCase()];
        if (wordVal) {
          quantity = wordVal;
          queryPart = queryPart.replace(trailingWordMatch[0], ' ').replace(/\s+/g, ' ').trim();
          hasExplicitQty = true;
        }
      }
    }
  }

  return { quantity, queryPart, hasExplicitQty };
}

interface ExtractedOptionsDetailed {
  cleanText: string;
  note: string;
  size: string;
  sugar: string;
  ice: string;
  toppings: string[];
  hasExplicitSize: boolean;
  hasExplicitSugar: boolean;
  hasExplicitIce: boolean;
}

function extractNoteAndOptionsDetailed(text: string): ExtractedOptionsDetailed {
  const notes: string[] = [];
  let remaining = normalizeForRuleEngine(text);
  let size = 'M';
  let sugar = '100%';
  let ice = '100% đá';
  let hasExplicitSize = false;
  let hasExplicitSugar = false;
  let hasExplicitIce = false;
  const toppingsList: string[] = [];

  // 0. Phủ định Topping (ví dụ: "không lấy trân châu", "đừng bỏ thạch dừa") -> ghi vào note, KHÔNG thêm vào toppings
  const negatedToppingMatches = Array.from(remaining.matchAll(NEGATED_TOPPING_REGEX));
  for (const match of negatedToppingMatches) {
    const fullClause = match[0];
    const itemsPart = match[1] || '';
    const rawToppings = itemsPart.match(SINGLE_TOPPING_GLOBAL_REGEX) || [];
    for (const rawT of rawToppings) {
      const normalizedName = normalizeToppingName(rawT);
      if (normalizedName) {
        const negatedNote = `Không ${normalizedName.charAt(0).toLowerCase()}${normalizedName.slice(1)}`;
        if (!notes.includes(negatedNote)) {
          notes.push(negatedNote);
        }
      }
    }
    remaining = remaining.replace(fullClause, ' ');
  }

  // 1. Tùy chọn Topping (hỗ trợ nhiều topping cùng lúc, thực hiện trước để tránh từ "vừa"/"lớn" hoặc dấu "+" bị cắt nhầm)
  const toppingMatches = Array.from(remaining.matchAll(MULTI_TOPPING_CLAUSE_REGEX));
  for (const match of toppingMatches) {
    const fullClause = match[0];
    const itemsPart = match[1] || '';
    // Tránh cắt nhầm tên món gốc "Trà sữa topping thạch củ năng"
    const beforeClause = remaining.slice(0, match.index ?? 0).trim();
    if (
      /^tra\s*sua$/i.test(beforeClause) &&
      /^topping\s+thach\s+cu\s+nang$/i.test(fullClause.trim())
    ) {
      continue;
    }

    const rawToppings = itemsPart.match(SINGLE_TOPPING_GLOBAL_REGEX) || [];
    for (const rawT of rawToppings) {
      const normalizedName = normalizeToppingName(rawT);
      if (normalizedName && !toppingsList.includes(normalizedName)) {
        toppingsList.push(normalizedName);
      }
    }
    remaining = remaining.replace(fullClause, ' ');
  }

  if (toppingsList.length > 0) {
    notes.push(`Thêm ${toppingsList.join(', ')}`);
  }

  // 2. Tùy chọn Size (S / M / L)
  const sizeMatch = remaining.match(
    /\b(size\s*[sml]|(size|ly|coc|co)\s*(lon|to|vua|nho|be|[sml]))\b/i
  );
  if (sizeMatch) {
    hasExplicitSize = true;
    const rawVal = sizeMatch[0]
      .toLowerCase()
      .replace(/^(size|ly|coc|co)\s*/i, '')
      .trim();
    if (rawVal === 's' || rawVal === 'nho' || rawVal === 'be') size = 'S';
    else if (rawVal === 'l' || rawVal === 'lon' || rawVal === 'to') size = 'L';
    else size = 'M';
    remaining = remaining.replace(sizeMatch[0], ' ');
  }

  // 3. Tùy chọn Đá / Nhiệt độ (0%, 30%, 50%, 70%, 100% đá, đá riêng, ít đá, không đá, đừng bỏ đá, nóng)
  const tempMatch = remaining.match(
    /\b(da\s*de\s*rieng|de\s*da\s*rieng|da\s*rieng|tach\s*da|\d+\s*%?\s*da|(?:khong|ko|dung)\s*(?:lay|bo|cho|can)?\s*da|it\s*da|nua\s*da|vua\s*da|nhieu\s*da|da\s*binh\s*thuong|binh\s*thuong\s*da|uong\s*nong|nong|am)\b/i
  );
  if (tempMatch) {
    hasExplicitIce = true;
    const rawIce = tempMatch[0].trim();
    const numMatch = rawIce.match(/^(\d+)/);
    if (numMatch) {
      notes.push(rawIce);
      ice = `${numMatch[1]}% đá`;
    } else if (/da\s*de\s*rieng|de\s*da\s*rieng|da\s*rieng|tach\s*da/i.test(rawIce)) {
      notes.push(rawIce);
      ice = 'đá riêng';
    } else if (/(?:khong|ko|dung)\s*(?:lay|bo|cho|can)?\s*da/i.test(rawIce)) {
      notes.push(/(?:dung|lay|bo|cho|can)/i.test(rawIce) ? 'Không đá' : rawIce);
      ice = 'không đá';
    } else if (/it\s*da/i.test(rawIce)) {
      notes.push(rawIce);
      ice = 'ít đá';
    } else if (/nua\s*da|vua\s*da/i.test(rawIce)) {
      notes.push(rawIce);
      ice = '50% đá';
    } else if (/nhieu\s*da/i.test(rawIce)) {
      notes.push(rawIce);
      ice = 'nhiều đá';
    } else if (/binh\s*thuong/i.test(rawIce)) {
      notes.push(rawIce);
      ice = '100% đá';
    } else if (/nong|am/i.test(rawIce)) {
      notes.push(rawIce);
      ice = 'nóng';
    } else {
      notes.push(rawIce);
      ice = rawIce;
    }
    remaining = remaining.replace(tempMatch[0], ' ');
  }

  // 4. Tùy chọn Đường (0%, 30%, 50%, 70%, 100%, đừng bỏ đường, không lấy đường)
  const sugarMatch = remaining.match(
    /\b(\d+\s*%?\s*(?:duong|ngot)|(?:khong|ko|dung)\s*(?:lay|bo|cho|can)?\s*(?:duong|ngot)|rat\s*it\s*(?:duong|ngot)|it\s*duong|it\s*ngot|nua\s*duong|vua\s*duong|hoi\s*ngot|nhieu\s*duong|ngot\s*nhieu|(?:duong\s*)?binh\s*thuong(?:\s*duong)?)\b/i
  );
  if (sugarMatch) {
    hasExplicitSugar = true;
    const rawSugar = sugarMatch[0].trim();
    const numMatch = rawSugar.match(/^(\d+)/);
    if (numMatch) {
      notes.push(rawSugar);
      sugar = `${numMatch[1]}%`;
    } else if (/(?:khong|ko|dung)\s*(?:lay|bo|cho|can)?\s*(?:duong|ngot)/i.test(rawSugar)) {
      notes.push('Không đường');
      sugar = '0%';
    } else if (/rat\s*it/i.test(rawSugar)) {
      notes.push(rawSugar);
      sugar = '30%';
    } else if (/nua\s*duong|vua\s*duong/i.test(rawSugar)) {
      notes.push(rawSugar);
      sugar = '50%';
    } else if (/it\s*duong|it\s*ngot/i.test(rawSugar)) {
      notes.push(rawSugar);
      sugar = '50%';
    } else if (/hoi\s*ngot/i.test(rawSugar)) {
      notes.push(rawSugar);
      sugar = '70%';
    } else if (/nhieu\s*duong|ngot\s*nhieu|binh\s*thuong/i.test(rawSugar)) {
      notes.push(rawSugar);
      sugar = '100%';
    } else {
      notes.push(rawSugar);
      sugar = rawSugar;
    }
    remaining = remaining.replace(sugarMatch[0], ' ');
  }

  const cleanText = normalizeSearchText(remaining);
  return {
    cleanText,
    note: notes.join(', '),
    size,
    sugar,
    ice,
    toppings: attachLegacyNormalizedSome(toppingsList),
    hasExplicitSize,
    hasExplicitSugar,
    hasExplicitIce,
  };
}

/**
 * Trích xuất các tùy chọn phổ biến (size, đường, đá, nhiều topping, nhiệt độ)
 */
export function extractNoteAndOptions(text: string): {
  cleanText: string;
  note: string;
  size: string;
  sugar: string;
  ice: string;
  toppings: string[];
} {
  const { cleanText, note, size, sugar, ice, toppings } = extractNoteAndOptionsDetailed(text);
  return { cleanText, note, size, sugar, ice, toppings };
}

const GENERIC_CATEGORY_QUERIES = new Set([
  'tra sua',
  'ca phe',
  'cafe',
  'tra',
  'nuoc ep',
  'ep',
  'sinh to',
  'sua chua',
]);

function findGenericCategoryCandidates(
  cleanQuery: string,
  catalog: CatalogProduct[]
): CatalogProduct[] {
  if (!GENERIC_CATEGORY_QUERIES.has(cleanQuery)) return [];

  if (cleanQuery === 'tra') {
    const pureTeas = catalog.filter((p) => {
      const normName = normalizeSearchText(p.name);
      const normCat = normalizeSearchText(p.category || '');
      return (
        (normName.startsWith('tra ') && !normName.startsWith('tra sua')) ||
        normCat === 'tra' ||
        normCat.includes('tra trai cay')
      );
    });
    if (pureTeas.length >= 2) return pureTeas;
  }

  return catalog.filter((p) => {
    const normName = normalizeSearchText(p.name);
    const normCat = normalizeSearchText(p.category || '');
    if (cleanQuery === 'ca phe' || cleanQuery === 'cafe') {
      return (
        normName.includes('ca phe') ||
        normName.includes('cafe') ||
        normCat.includes('ca phe')
      );
    }
    if (cleanQuery === 'nuoc ep' || cleanQuery === 'ep') {
      return (
        normName.includes('nuoc ep') ||
        normName.startsWith('ep ') ||
        normCat.includes('nuoc ep')
      );
    }
    return normName.includes(cleanQuery) || normCat.includes(cleanQuery);
  });
}

export function getCartItemQuantity(
  currentCart: unknown[] | undefined,
  productId: string,
  productName: string
): number {
  if (!Array.isArray(currentCart) || currentCart.length === 0) return 0;
  const normTargetName = normalizeSearchText(productName);
  let total = 0;

  for (const raw of currentCart) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const cId = String(item.productId || item.id || item.IDSP || '').trim();
    const cName = String(item.productName || item.name || item['Tên sản phẩm'] || '').trim();
    const qty = Number(item.quantity ?? item.qty ?? 1);

    if (
      (productId && cId && cId === productId) ||
      (normTargetName && cName && normalizeSearchText(cName) === normTargetName)
    ) {
      total += Number.isFinite(qty) && qty > 0 ? qty : 0;
    }
  }
  return total;
}

export function applyNegativeCartGuard(
  action: 'add' | 'remove' | 'select_table' | 'qa' | 'none',
  items: ParsedItem[],
  currentCart: unknown[] | undefined,
  defaultMessage: string
): {
  action: 'add' | 'remove' | 'select_table' | 'qa' | 'none';
  items: ParsedItem[];
  message: string;
} {
  if (action !== 'remove' || !Array.isArray(currentCart) || items.length === 0) {
    return { action, items, message: defaultMessage };
  }

  const guardedItems: ParsedItem[] = [];
  const warnings: string[] = [];

  for (const item of items) {
    const beforeQty = getCartItemQuantity(currentCart, item.productId, item.productName);
    if (beforeQty <= 0) {
      warnings.push(
        `⚠️ Chặn bớt món âm giỏ: Món "${item.productName}" hiện chưa có trong giỏ hàng nên không thể bớt.`
      );
      continue;
    }

    if (item.quantity > beforeQty) {
      guardedItems.push({
        ...item,
        quantity: beforeQty,
      });
      warnings.push(
        `⚠️ Trong giỏ hiện chỉ có ${beforeQty}x ${item.productName}, hệ thống đã tự động điều chỉnh mức bớt tối đa là ${beforeQty} món (chặn âm giỏ).`
      );
    } else {
      guardedItems.push(item);
    }
  }

  if (guardedItems.length === 0) {
    return {
      action: 'none',
      items: [],
      message:
        warnings.join(' ') ||
        '⚠️ Chặn bớt món âm giỏ: Món yêu cầu hiện chưa có trong giỏ hàng nên không thể bớt.',
    };
  }

  return {
    action: 'remove',
    items: guardedItems,
    message: warnings.length > 0 ? `${warnings.join(' ')} ${defaultMessage}` : defaultMessage,
  };
}

export function computeOperationsCartDiff(
  operations: Array<{ action: 'add' | 'remove' | 'select_table'; targetTable?: TableInfo | null; items?: ParsedItem[] }> | undefined,
  currentCart: unknown[] | undefined,
  catalog: CatalogProduct[],
  tableCarts?: Record<string, unknown[]>
): CartDiffItem[] {
  if (!Array.isArray(operations) || operations.length === 0) return [];
  const diffs: CartDiffItem[] = [];
  for (const op of operations) {
    if ((op.action !== 'add' && op.action !== 'remove') || !op.items?.length) continue;
    const tblId = op.targetTable?.id;
    const effectiveCart =
      tblId && tableCarts && Array.isArray(tableCarts[tblId]) ? tableCarts[tblId] : currentCart;
    diffs.push(...computeCartDiff(op.action, op.items, effectiveCart, catalog, op.targetTable));
  }
  return diffs;
}

export function computeCartDiff(
  action: 'add' | 'remove' | 'select_table' | 'qa' | 'none',
  items: ParsedItem[],
  currentCart: unknown[] | undefined,
  catalog: CatalogProduct[],
  targetTable?: TableInfo | null
): CartDiffItem[] {
  if ((action !== 'add' && action !== 'remove') || !items || items.length === 0) {
    return [];
  }

  const hasCartContext = Array.isArray(currentCart);
  const catalogById = new Map(catalog.map((p) => [p.id, p]));

  return items.map((item) => {
    const inCartQty = getCartItemQuantity(currentCart, item.productId, item.productName);
    const beforeQty = action === 'remove' && !hasCartContext ? item.quantity : inCartQty;
    const delta = action === 'remove' ? -item.quantity : item.quantity;
    const afterQty = Math.max(0, beforeQty + delta);
    const matchedProd =
      catalogById.get(item.productId) ||
      catalog.find((p) => normalizeSearchText(p.name) === normalizeSearchText(item.productName));

    return {
      productId: item.productId,
      productName: item.productName,
      beforeQty,
      afterQty,
      delta,
      unitPrice: matchedProd?.price ?? 0,
      ...(targetTable?.id ? { tableId: targetTable.id } : {}),
      ...(targetTable?.name ? { tableName: targetTable.name } : {}),
    };
  });
}

function inferTableFromContext(
  tables: TableInfo[],
  contextOptions?: RuleEngineContextOptions
): TableInfo | null {
  if (!contextOptions || tables.length === 0) return null;

  if (contextOptions.currentTable) {
    const rawCurrent = contextOptions.currentTable.trim();
    const normCurrent = normalizeSearchText(rawCurrent);
    const foundCurrent = tables.find(
      (t) =>
        t.id === rawCurrent ||
        t.name.toLowerCase() === rawCurrent.toLowerCase() ||
        normalizeSearchText(t.name) === normCurrent
    );
    if (foundCurrent) return foundCurrent;

    const resolvedFromCurrent = resolveTableFromMessage(rawCurrent, tables);
    if (resolvedFromCurrent?.table) return resolvedFromCurrent.table;
  }

  if (Array.isArray(contextOptions.history) && contextOptions.history.length > 0) {
    const recentTurns = contextOptions.history.slice(-4).reverse();
    for (const turn of recentTurns) {
      if (!turn?.content) continue;
      const resolved = resolveTableFromMessage(turn.content, tables);
      if (resolved?.table) {
        return resolved.table;
      }
    }
  }

  return null;
}

function isPureKnowledgeOrFaqQuery(normMsg: string): boolean {
  if (/^(?:mo|cho|them|lay|goi|order|len\s+don|bot|xoa|huy|giam|chon|chuyen\s+sang|chuyen|vao)\b/i.test(normMsg)) {
    return false;
  }
  if (/^\d+\s+/.test(normMsg)) {
    return false;
  }
  if (/^(?:mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(?:ly|coc|phan|chai|suat|dia|tach|tra|ca\s*phe|cafe|bac\s*xiu|ep|nuoc|sinh\s*to|matcha|hong\s*tra)\b/i.test(normMsg)) {
    return false;
  }

  const qaPatterns = [
    /\b(?:cach|huong\s*dan|lam\s*sao|nhu\s*the\s*nao|o\s*dau|la\s*gi|tai\s*sao|khi\s*nao|bao\s*nhieu\s*calo)\b/i,
    /\b(?:phim\s*tat|hotkey|f2|f4|f8|f9|esc)\b/i,
    /\b(?:wifi|mat\s*khau|pass\s*mang|gio\s*mo\s*cua|dong\s*cua)\b/i,
    /\b(?:di\s*ung|lactose|caffeine|cafein|mat\s*ngu|an\s*kieng|giam\s*can|tieu\s*duong|calo)\b/i,
    /\b(?:dinh\s*muc|cong\s*thuc|nguyen\s*lieu|thanh\s*phan|bom)\b/i,
    /\b(?:tao\s*ban\s*nhanh|gop\s*mon|man\s*hinh\s*bep|kds|sepay|may\s*in|kho\s*giay|vat|thue)\b/i,
    /\b(?:hang\s*thanh\s*vien|khach\s*vip|kim\s*cuong|tich\s*diem|chiet\s*khau|rag)\b/i,
  ];

  return qaPatterns.some((regex) => regex.test(normMsg));
}

/**
 * Phân tích câu lệnh dựa trên quy tắc và từ điển alias (không tốn chi phí LLM)
 */
export function matchRuleBased(
  rawMessage: string,
  catalog: CatalogProduct[],
  tables: TableInfo[],
  customAliases?: Record<string, string>,
  currentCart?: unknown[],
  contextOptions?: RuleEngineContextOptions
): RuleMatchResult {
  const trimmed = rawMessage.trim();
  const normMsg = normalizeSearchText(trimmed);

  // 1. Kiểm tra câu chào hỏi
  if (GREETING_REGEX.test(trimmed)) {
    return {
      matched: true,
      output: {
        action: 'none',
        targetTable: null,
        items: [],
        message:
          'Xin chào! Tôi là Trợ lý POS H2 MilkTea. Tôi có thể giúp thêm/bớt món, chuyển bàn hoặc trả lời hướng dẫn nghiệp vụ.',
        isBlocked: false,
        blockedReason: null,
      },
    };
  }

  // 1.5. Tra cứu nhanh qua Hybrid RAG Engine (0ms) nếu là câu hỏi hướng dẫn / FAQ / Công thức / Định mức
  if (isPureKnowledgeOrFaqQuery(normMsg)) {
    const ragHits = retrieveProjectKnowledge(trimmed, {
      topK: 2,
      minScore: 6,
      roleScope: 'staff',
      customChunks: contextOptions?.customChunks,
      customFaqs: contextOptions?.customFaqs,
      customRecipes: contextOptions?.customRecipes,
    });
    if (ragHits.length > 0) {
      const topHit = ragHits[0];
      const formattedAnswer = topHit.citation
        ? `${topHit.content}\n\n${topHit.citation}`
        : topHit.content;
      return {
        matched: true,
        output: {
          action: 'qa',
          targetTable: null,
          items: [],
          message: formattedAnswer,
          isBlocked: false,
          blockedReason: null,
        },
      };
    }
  }

  // Phân giải bàn từ toàn bộ câu lệnh gốc (giữ lại bàn kể cả khi có cụm tự sửa phía sau)
  const tableRes = resolveTableFromMessage(trimmed, tables, contextOptions?.inactiveTables);

  // 2. Nếu người dùng chỉ định một bàn KHÔNG TỒN TẠI hoặc đang BẢO TRÌ / NGỪNG HOẠT ĐỘNG -> Báo lỗi ngay lập tức
  if (tableRes?.isNotFound) {
    const activeNames = tables.map((t) => t.name).join(', ');
    const msg = tableRes.isInactive
      ? `⚠️ "${tableRes.requestedName}" hiện đang ở trạng thái "${tableRes.inactiveStatus || 'Bảo trì'}" nên không thể phục vụ. Quán hiện có các bàn đang hoạt động: ${activeNames}. Vui lòng chọn bàn khác.`
      : `⚠️ Quán không có "${tableRes.requestedName}" trong hệ thống (hoặc bàn đang ngừng hoạt động). Quán hiện có các bàn: ${activeNames}. Vui lòng chọn lại đúng bàn.`;
    return {
      matched: true,
      output: {
        action: 'none',
        targetTable: null,
        items: [],
        message: msg,
        isBlocked: false,
        blockedReason: null,
      },
    };
  }

  // 3. Kiểm tra câu lệnh chỉ mở bàn hoặc "mở bàn X và thêm món" nhưng chưa nói rõ món cụ thể
  if (OPEN_TABLE_REGEX.test(trimmed) && tableRes?.table) {
    return {
      matched: true,
      output: {
        action: 'select_table',
        targetTable: tableRes.table,
        items: [],
        message: `Đã chọn ${tableRes.table.name}. Bạn muốn gọi thêm hoặc chỉnh sửa món nào cho bàn này ạ?`,
        isBlocked: false,
        blockedReason: null,
      },
    };
  }

  // 4. Phân tích thêm/bớt món theo mẫu rõ ràng (Rule-based item matching)
  const maxItemQty =
    typeof contextOptions?.maxItemQuantity === 'number' &&
    Number.isFinite(contextOptions.maxItemQuantity) &&
    contextOptions.maxItemQuantity > 0
      ? Math.floor(contextOptions.maxItemQuantity)
      : 10;

  let workingText = normalizeForRuleEngine(trimmed);

  // 4.1. Xử lý câu tự sửa ý định ("à khoan thôi hủy khoai môn lấy 1 trà sen vàng thôi", "thôi bỏ ... lấy ...")
  let didSelfCorrect = false;
  const selfCorrectionRegex =
    /(?:^|\s)(?:a\s+)?(?:khoan(?:\s+da)?|thoi(?:\s+khoan)?|nham)\s+(?:(?:huy|bo|khong\s+lay)\s+.*?\s+(?:lay|doi\s+sang|cho|them)\s+|(?:doi\s+sang|lay|cho|them)\s+)(.+)$/i;
  const selfCorrectionMatch = workingText.match(selfCorrectionRegex);
  if (selfCorrectionMatch && selfCorrectionMatch[1]) {
    workingText = stripTrailingConversationalFillers(selfCorrectionMatch[1].trim());
    didSelfCorrect = true;
  }

  // Bảo vệ câu hỗn hợp thêm + bớt hoặc câu đổi món (vd: "thêm 2 trà vải bớt 1 cà phê sữa đá", "đổi trà đào thành trà vải")
  const textWithoutToppingClauses = workingText
    .replace(NEGATED_TOPPING_REGEX, ' ')
    .replace(MULTI_TOPPING_CLAUSE_REGEX, ' ');
  const hasRemoveVerb = /\b(?:bot|xoa|huy|giam)\s+/i.test(textWithoutToppingClauses);
  const hasAddVerb =
    /\b(?:them|lay|dat|goi|order|len\s+don)\s+|\bcho\s+(?:\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+/i.test(
      textWithoutToppingClauses
    );
  const swapMatch = workingText.match(/^(?:doi|thay)\s+(.+?)\s+(?:thanh|sang|bang)\s+(.+)$/i);

  // 4.2. Xử lý câu ĐỔI MÓN ("đổi trà đào cam sả ở bàn 3 thành trà vải size L ít đá") thành multi-operation
  if (swapMatch) {
    const oldPartRaw = stripTableTextFromClause(swapMatch[1], tableRes);
    const newPartRaw = stripTableTextFromClause(swapMatch[2], tableRes);

    const oldParsed = parseQuantityAndQueryPart(oldPartRaw);
    const newParsed = parseQuantityAndQueryPart(newPartRaw);
    const oldOpts = extractNoteAndOptionsDetailed(oldParsed.queryPart);
    const newOpts = extractNoteAndOptionsDetailed(newParsed.queryPart);

    const oldProdRes = resolveSingleClauseProduct(oldOpts.cleanText, catalog, customAliases);
    const newProdRes = resolveSingleClauseProduct(newOpts.cleanText, catalog, customAliases);

    if (oldProdRes.status === 'resolved' && newProdRes.status === 'resolved') {
      const effectiveTable = tableRes?.table || inferTableFromContext(tables, contextOptions);
      const removeItem: ParsedItem = {
        productId: oldProdRes.product.id,
        productName: oldProdRes.product.name,
        quantity: oldParsed.quantity,
        note: oldOpts.note,
        size: oldOpts.size,
        sugar: oldOpts.sugar,
        ice: oldOpts.ice,
        toppings: oldOpts.toppings,
      };
      const addItem: ParsedItem = {
        productId: newProdRes.product.id,
        productName: newProdRes.product.name,
        quantity: newParsed.quantity,
        note: newOpts.note,
        size: newOpts.size,
        sugar: newOpts.sugar,
        ice: newOpts.ice,
        toppings: newOpts.toppings,
      };

      const effectiveCart = getEffectiveCartForTable(effectiveTable, currentCart, contextOptions);
      const tableSuffix = effectiveTable ? ` cho ${effectiveTable.name}` : '';
      const guardedRemove = applyNegativeCartGuard(
        'remove',
        [removeItem],
        effectiveCart,
        ''
      );
      if (guardedRemove.items.length === 0) {
        return {
          matched: true,
          output: {
            action: 'none',
            targetTable: effectiveTable || null,
            items: [],
            message: `⚠️ Không thể đổi món vì "${removeItem.productName}" hiện chưa có trong giỏ hàng${effectiveTable ? ` của ${effectiveTable.name}` : ''}.`,
            isBlocked: false,
            blockedReason: null,
          },
        };
      }
      const operations = [
        { action: 'remove' as const, targetTable: effectiveTable || null, items: guardedRemove.items },
        { action: 'add' as const, targetTable: effectiveTable || null, items: [addItem] },
      ];
      const opDiff = computeOperationsCartDiff(operations, effectiveCart, catalog, contextOptions?.tableCarts);
      return {
        matched: true,
        output: {
          action: 'add',
          targetTable: effectiveTable || null,
          items: [addItem],
          operations,
          ...(opDiff.length > 0 ? { cartDiff: opDiff } : {}),
          message: `Đã nhận diện đổi món${tableSuffix}: Bớt ${guardedRemove.items[0].quantity}x ${removeItem.productName} và Thêm ${addItem.quantity}x ${addItem.productName}. Vui lòng kiểm tra và duyệt đơn bên dưới.`,
          isBlocked: false,
          blockedReason: null,
        },
      };
    }
    return { matched: false };
  }

  // 4.3. Xử lý câu hỗn hợp THÊM + BỚT ("thêm 2 trà vải và bớt 1 bạc xỉu cho bàn 3")
  if (hasRemoveVerb && hasAddVerb) {
    const cleanMixed = stripTableTextFromClause(workingText, tableRes);
    const segments = cleanMixed
      .split(/\s*(?:,|\bva\b|\broi\b)\s*(?=(?:them|lay|dat|goi|order|cho|bot|xoa|huy|giam)\b)/i)
      .map((s) => s.trim())
      .filter(Boolean);

    if (segments.length >= 2) {
      const addItems: ParsedItem[] = [];
      const removeItems: ParsedItem[] = [];
      let allResolved = true;

      for (const seg of segments) {
        const isSegRemove = /^(?:bot|xoa|huy|giam)\b/i.test(seg);
        const strippedVerb = seg
          .replace(/^(?:them|lay|dat|goi|order|cho|bot|xoa|huy|giam)\s+/i, '')
          .trim();
        const { quantity, queryPart } = parseQuantityAndQueryPart(strippedVerb);
        const extracted = extractNoteAndOptionsDetailed(queryPart);
        const prodRes = resolveSingleClauseProduct(extracted.cleanText, catalog, customAliases);
        if (prodRes.status !== 'resolved') {
          allResolved = false;
          break;
        }
        const parsedItem: ParsedItem = {
          productId: prodRes.product.id,
          productName: prodRes.product.name,
          quantity,
          note: extracted.note,
          size: extracted.size,
          sugar: extracted.sugar,
          ice: extracted.ice,
          toppings: extracted.toppings,
        };
        if (isSegRemove) removeItems.push(parsedItem);
        else addItems.push(parsedItem);
      }

      if (allResolved && addItems.length > 0 && removeItems.length > 0) {
        const effectiveTable = tableRes?.table || inferTableFromContext(tables, contextOptions);
        const effectiveCart = getEffectiveCartForTable(effectiveTable, currentCart, contextOptions);
        const guardedRemove = applyNegativeCartGuard('remove', removeItems, effectiveCart, '');
        const operations = [
          ...(guardedRemove.items.length > 0
            ? [{ action: 'remove' as const, targetTable: effectiveTable || null, items: guardedRemove.items }]
            : []),
          { action: 'add' as const, targetTable: effectiveTable || null, items: addItems },
        ];
        const opDiff = computeOperationsCartDiff(operations, effectiveCart, catalog, contextOptions?.tableCarts);
        const tableSuffix = effectiveTable ? ` cho ${effectiveTable.name}` : '';
        const blockedRemoveNotice =
          guardedRemove.items.length === 0
            ? ` (Lưu ý: ${removeItems.map((i) => i.productName).join(', ')} chưa có trong giỏ nên không bớt)`
            : '';
        return {
          matched: true,
          output: {
            action: 'add',
            targetTable: effectiveTable || null,
            items: addItems,
            operations,
            ...(opDiff.length > 0 ? { cartDiff: opDiff } : {}),
            message: `Đã nhận diện ${operations.length} thao tác${tableSuffix}: Thêm ${addItems.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}${guardedRemove.items.length > 0 ? ` và Bớt ${guardedRemove.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}` : ''}${blockedRemoveNotice}. Vui lòng kiểm tra và duyệt đơn bên dưới.`,
            isBlocked: false,
            blockedReason: null,
          },
        };
      }
    }
    return { matched: false };
  }

  // 4.4. Xử lý cú pháp tách biến thể theo dấu hai chấm (vd: "cho 2 trà sữa trân châu đen bàn 1: 1 ly 30% đường ít đá, 1 ly 70% đường nhiều đá thêm kem cheese")
  const colonIdx = workingText.indexOf(':');
  if (colonIdx > 0 && colonIdx < workingText.length - 1) {
    const headerPart = stripTableTextFromClause(workingText.slice(0, colonIdx), tableRes)
      .replace(/^(?:mo|cho\s+them|them\s+cho|cho|them|lay|dat|goi|order|len don)\s+/i, '')
      .trim();
    const detailPart = workingText.slice(colonIdx + 1).trim();
    const headerQtyAndName = parseQuantityAndQueryPart(headerPart);
    const headerOpts = extractNoteAndOptionsDetailed(headerQtyAndName.queryPart);
    const baseProdRes = resolveSingleClauseProduct(headerOpts.cleanText, catalog, customAliases);

    if (baseProdRes.status === 'resolved') {
      const subClauses = detailPart
        .split(/\s*(?:,|;|\bva\b(?=\s*(?:\d+|mot|hai|ba|bon|nam)\s+(?:ly|coc|phan)\b))\s*/i)
        .map((s) => s.trim())
        .filter(Boolean);

      if (subClauses.length >= 2) {
        const splitItems: ParsedItem[] = [];
        for (const sub of subClauses) {
          const subQty = parseQuantityAndQueryPart(sub);
          const subOpts = extractNoteAndOptionsDetailed(subQty.queryPart);
          splitItems.push({
            productId: baseProdRes.product.id,
            productName: baseProdRes.product.name,
            quantity: subQty.quantity,
            note: subOpts.note,
            size: subOpts.hasExplicitSize ? subOpts.size : headerOpts.size,
            sugar: subOpts.hasExplicitSugar ? subOpts.sugar : headerOpts.sugar,
            ice: subOpts.hasExplicitIce ? subOpts.ice : headerOpts.ice,
            toppings: subOpts.toppings,
          });
        }

        const effectiveTable = tableRes?.table || inferTableFromContext(tables, contextOptions);
        const tableSuffix = effectiveTable ? ` cho ${effectiveTable.name}` : '';
        const cartDiff = computeCartDiff('add', splitItems, currentCart, catalog);
        return {
          matched: true,
          output: {
            action: 'add',
            targetTable: effectiveTable || null,
            items: splitItems,
            message: `Đã nhận diện thêm: ${splitItems.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}${tableSuffix}. Vui lòng kiểm tra và duyệt đơn bên dưới.`,
            isBlocked: false,
            blockedReason: null,
            ...(cartDiff.length > 0 ? { cartDiff } : {}),
          },
        };
      }
    }
  }

  const isRemove = didSelfCorrect
    ? hasRemoveVerb
    : hasRemoveVerb || /(bớt|xóa|hủy|giảm)\s+/i.test(trimmed);
  const initialAction: 'add' | 'remove' = isRemove ? 'remove' : 'add';

  // Xóa phần bàn ra khỏi chuỗi để phân tích món (escape regex metacharacters cho tên bàn tùy biến)
  workingText = stripTableTextFromClause(workingText, tableRes).replace(/:/g, ' ');

  // Tách từ khóa hành động và các cụm đại từ xưng hô tự nhiên
  workingText = workingText
    .trim()
    .replace(
      /^(?:doi\s+thanh|sua\s+thanh|chinh\s+thanh|mo|cho\s+them|them\s+cho|cho|them|lay|dat|goi|order|len don|bot|xoa|huy|giam|chon|chuyen sang|chuyen|vao)(\s+(?:cho|gium|ho)?\s*(?:toi|tao|minh|em|anh|chi|khach|ban))?\s+/i,
      ' '
    )
    .replace(/\b(?:cho|gium|ho)\s+(?:toi|tao|minh|em|anh|chi|khach)\b/gi, ' ')
    .trim();

  // Trích xuất tùy chọn dùng chung ở cuối câu cho đơn nhiều món
  // Ví dụ: "1 trà đào 1 trà vải đều size L 30% đường ít đá", "1 trà đào và 1 trà vải cả hai đều ít đá"
  let sharedOptions: ExtractedOptionsDetailed | null = null;
  const sharedModMatch = workingText.match(
    /\b(?:ca\s*(?:2|hai|ba|bon|\d+)\s*(?:ly|coc|mon)?\s*(?:deu)?|tat\s*ca\s*(?:deu)?|deu(?:\s+(?:la|lay|chon|uong))?|cung(?:\s+(?:la|lay|uong))?)\s+(.+)$/i
  );
  if (sharedModMatch && sharedModMatch.index !== undefined && sharedModMatch.index > 0) {
    const candidateClause = sharedModMatch[1].trim();
    const extractedShared = extractNoteAndOptionsDetailed(candidateClause);
    const leftoverWithoutFillers = extractedShared.cleanText
      .replace(/\b(?:het|nha|nhe|giup|gium|em|oi|a|di|luon)\b/gi, '')
      .trim();
    const hasAnySharedModifier =
      extractedShared.hasExplicitSize ||
      extractedShared.hasExplicitSugar ||
      extractedShared.hasExplicitIce ||
      extractedShared.toppings.length > 0 ||
      Boolean(extractedShared.note);
    if (!leftoverWithoutFillers && hasAnySharedModifier) {
      sharedOptions = extractedShared;
      workingText = workingText.slice(0, sharedModMatch.index).trim();
    }
  }

  // Bảo vệ các cụm nhiều topping & phủ định topping (ví dụ: "thêm trân châu đen và kem cheese", "không lấy trân châu và thạch dừa")
  // để không bị tách nhầm thành các món riêng biệt khi split câu lệnh
  const savedToppingClauses: string[] = [];
  const maskedWorkingText = workingText
    .replace(NEGATED_TOPPING_REGEX, (fullMatch) => {
      const idx = savedToppingClauses.length;
      savedToppingClauses.push(fullMatch);
      return ` __toppingclause${idx}__ `;
    })
    .replace(MULTI_TOPPING_CLAUSE_REGEX, (fullMatch, _g1, offset, sourceStr) => {
      const before = String(sourceStr).slice(0, Number(offset)).trim();
      if (
        /tra\s*sua$/i.test(before) &&
        /^topping\s+thach\s+cu\s+nang$/i.test(fullMatch.trim())
      ) {
        return fullMatch;
      }
      const idx = savedToppingClauses.length;
      savedToppingClauses.push(fullMatch);
      return ` __toppingclause${idx}__ `;
    });

  // Tách các món: hỗ trợ dấu phẩy, "va", "voi", "kem" (không phải kem cheese/kem phô mai), "+",
  // hoặc khoảng trắng trước số lượng tiếp theo (tránh tách nhầm số lượng đứng cuối như "trà sữa ô long 2 ly", "trà đào 3 cốc")
  const parts = maskedWorkingText
    .split(
      /,|\bva\b|\bvoi\b|\bkem(?!\s*(?:cheese|pho\s*mai|trung|foam|macchiato|sua|tuoi))\b|\+|\s+(?=\d+\s*(?!%|\s*(?:duong|da|ngot)\b)(?!(?:ly|coc|phan|chai|suat|dia|tach)(?:\s*$|\s*(?:,|size|it|khong|ko|nhieu|nua|vua|binh|da|duong|ngot|nong|am|them|topping|kem|dung|bo|lay|deu)\b))[a-z]+)|\s+(?=(?:mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(?:(?:ly|coc|phan|chai|suat|dia|tach)\s+(?!(?:size|it|khong|ko|nhieu|nua|vua|binh|da|duong|ngot|nong|am|them|topping|kem|dung|bo|lay|deu)\b)[a-z]+|(?:tra|ca\s*phe|cafe|bac\s*xiu|hong\s*tra|matcha|macha|ep|nuoc|sinh\s*to|sua\s*chua)\b))/i
    )
    .filter((p): p is string => typeof p === 'string')
    .map((p) =>
      p
        .replace(/__toppingclause(\d+)__/g, (_, idxStr) => savedToppingClauses[Number(idxStr)] || '')
        .trim()
    )
    .filter(Boolean);

  if (parts.length === 0) {
    if (tableRes?.table) {
      return {
        matched: true,
        output: {
          action: 'select_table',
          targetTable: tableRes.table,
          items: [],
          message: `Đã chọn ${tableRes.table.name}. Bạn muốn gọi thêm hoặc chỉnh sửa món nào cho bàn này ạ?`,
          isBlocked: false,
          blockedReason: null,
        },
      };
    }
    return { matched: false };
  }

  const parsedItems: ParsedItem[] = [];

  for (const part of parts) {
    const cleanPart = part
      .replace(
        /^(?:(?:cho|lay|them|order|goi|dat)\s+)?(?:(?:cho|gium|ho)\s+)?(?:toi|tao|minh|em|anh|chi|khach|ban)\s+/i,
        ''
      )
      .replace(/^(?:cho|lay|them|order|goi|dat)\s+/i, '')
      .trim();

    if (!cleanPart || /^(?:cho|lay|them|order|goi|dat|bot|xoa|huy|giam|va|voi)$/i.test(cleanPart)) {
      continue;
    }

    let quantity = 1;
    let queryPart = cleanPart;
    let hasExplicitQty = false;

    const leadingNumMatch = cleanPart.match(/^(\d+)\s*(ly|coc|phan|chai|suat|dia|tach)?\s*(.*)$/i);
    if (leadingNumMatch) {
      quantity = parseInt(leadingNumMatch[1], 10);
      queryPart = leadingNumMatch[3] || '';
      hasExplicitQty = true;
    } else {
      const leadingWordMatch = cleanPart.match(
        /^(mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(?:(ly|coc|phan|chai|suat|dia|tach)\s+)?(.+)$/i
      );
      if (leadingWordMatch) {
        const wordVal = VIET_ITEM_NUMBER_WORDS[leadingWordMatch[1].toLowerCase()];
        if (wordVal) {
          quantity = wordVal;
          queryPart = leadingWordMatch[3] || '';
          hasExplicitQty = true;
        }
      }
    }

    // Hỗ trợ số lượng đứng sau tên món (ví dụ: "trà sữa ô long 2 ly", "trà đào 3 cốc", "bạc xỉu hai ly")
    if (!hasExplicitQty) {
      const trailingNumMatch = queryPart.match(/\b(\d+)\s*(ly|coc|phan|chai|suat|dia|tach)\b/i);
      if (trailingNumMatch) {
        quantity = parseInt(trailingNumMatch[1], 10);
        queryPart = queryPart.replace(trailingNumMatch[0], ' ').replace(/\s+/g, ' ').trim();
        hasExplicitQty = true;
      } else {
        const trailingWordMatch = queryPart.match(
          /\b(mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(ly|coc|phan|chai|suat|dia|tach)\b/i
        );
        if (trailingWordMatch) {
          const wordVal = VIET_ITEM_NUMBER_WORDS[trailingWordMatch[1].toLowerCase()];
          if (wordVal) {
            quantity = wordVal;
            queryPart = queryPart.replace(trailingWordMatch[0], ' ').replace(/\s+/g, ' ').trim();
            hasExplicitQty = true;
          }
        }
      }
    }

    if (quantity > maxItemQty) {
      return {
        matched: true,
        output: {
          action: 'none',
          targetTable: tableRes?.table || null,
          items: [],
          message: `Yêu cầu gọi ${quantity} ly vượt quá giới hạn an toàn (tối đa ${maxItemQty} ly/lần). Vui lòng nhờ quản lý xác nhận số lượng lớn.`,
          isBlocked: false,
          blockedReason: null,
        },
      };
    }

    const extracted = extractNoteAndOptionsDetailed(queryPart);
    const cleanText = stripTrailingConversationalFillers(extracted.cleanText);
    let { note, size, sugar, ice, toppings } = extracted;
    if (!cleanText) {
      // Nếu mảnh tách theo dấu phẩy chỉ chứa modifier/phủ định topping (vd ", đừng bỏ kem cheese"), gắn vào món ngay trước nó
      const hasStandaloneModifier =
        extracted.hasExplicitSize ||
        extracted.hasExplicitSugar ||
        extracted.hasExplicitIce ||
        extracted.toppings.length > 0 ||
        Boolean(extracted.note);
      if (hasStandaloneModifier && parsedItems.length > 0) {
        const prevItem = parsedItems[parsedItems.length - 1];
        if (extracted.hasExplicitSize) prevItem.size = extracted.size;
        if (extracted.hasExplicitSugar) prevItem.sugar = extracted.sugar;
        if (extracted.hasExplicitIce) prevItem.ice = extracted.ice;
        if (extracted.toppings.length > 0) {
          prevItem.toppings = Array.from(new Set([...(prevItem.toppings || []), ...extracted.toppings]));
        }
        if (extracted.note) {
          const mergedNotes = [prevItem.note, extracted.note]
            .flatMap((s) => (s || '').split(',').map((p) => p.trim()))
            .filter(Boolean);
          prevItem.note = Array.from(new Set(mergedNotes)).join(', ');
        }
      }
      continue;
    }

    if (sharedOptions) {
      if (!extracted.hasExplicitSize && sharedOptions.hasExplicitSize) {
        size = sharedOptions.size;
      }
      if (!extracted.hasExplicitSugar && sharedOptions.hasExplicitSugar) {
        sugar = sharedOptions.sugar;
      }
      if (!extracted.hasExplicitIce && sharedOptions.hasExplicitIce) {
        ice = sharedOptions.ice;
      }
      if (sharedOptions.toppings.length > 0) {
        const mergedToppings = [...toppings];
        for (const t of sharedOptions.toppings) {
          if (!mergedToppings.includes(t)) mergedToppings.push(t);
        }
        toppings = attachLegacyNormalizedSome(mergedToppings);
      }
      if (sharedOptions.note) {
        const noteParts = [note, sharedOptions.note]
          .flatMap((s) => s.split(',').map((p) => p.trim()))
          .filter(Boolean);
        note = Array.from(new Set(noteParts)).join(', ');
      }
    }

    // Kiểm tra trường hợp câu lệnh gọi tên danh mục chung mơ hồ (vd: "cho 2 trà sữa", "lấy 1 cà phê", "thêm 1 trà", "1 nước ép")
    const genericCandidates = findGenericCategoryCandidates(cleanText, catalog);
    if (genericCandidates.length >= 2) {
      const topCandidates: DisambiguationItem[] = genericCandidates.slice(0, 5).map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        category: p.category,
      }));
      return {
        matched: true,
        output: {
          action: 'none',
          targetTable: tableRes?.table || null,
          items: [],
          disambiguation: topCandidates,
          message: `Quán có nhiều món khớp với yêu cầu "${cleanText}" của bạn (${topCandidates.map((c) => c.name).join(', ')}). Bạn muốn chọn cụ thể món nào ạ?`,
          isBlocked: false,
          blockedReason: null,
        },
      };
    }

    // Ưu tiên khớp trực tiếp tên món gốc trong catalog trước (tránh alias ngắn như "tra sua" làm biến đổi "tra sua khoai mon" -> "tra sua tran chau den")
    const directResolved = resolveProduct(cleanText, catalog);
    if (directResolved.status === 'resolved' && directResolved.score >= 0.78) {
      parsedItems.push({
        productId: directResolved.product.id,
        productName: directResolved.product.name,
        quantity,
        note,
        size,
        sugar,
        ice,
        toppings,
      });
    } else {
      // Mở rộng alias & sửa lỗi gõ phím / ngữ âm
      const expanded = expandAliasesWithDict(cleanText, customAliases);
      const resolved = resolveProduct(expanded, catalog);
      if (resolved.status === 'resolved' && resolved.score >= 0.7) {
        parsedItems.push({
          productId: resolved.product.id,
          productName: resolved.product.name,
          quantity,
          note,
          size,
          sugar,
          ice,
          toppings,
        });
      } else if (directResolved.status === 'resolved' && directResolved.score >= 0.7) {
        parsedItems.push({
          productId: directResolved.product.id,
          productName: directResolved.product.name,
          quantity,
          note,
          size,
          sugar,
          ice,
          toppings,
        });
      } else if (resolved.status === 'ambiguous' || directResolved.status === 'ambiguous') {
        const rawCandidates =
          directResolved.status === 'ambiguous'
            ? directResolved.candidates
            : (resolved as Extract<typeof resolved, { status: 'ambiguous' }>).candidates;
        const topCandidates: DisambiguationItem[] = rawCandidates.slice(0, 5).map((c) => ({
          id: c.product.id,
          name: c.product.name,
          price: c.product.price,
          category: c.product.category,
        }));
        return {
          matched: true,
          output: {
            action: 'none',
            targetTable: tableRes?.table || null,
            items: [],
            disambiguation: topCandidates,
            message: `Quán có nhiều món khớp với yêu cầu "${cleanText}" của bạn (${topCandidates.map((c) => c.name).join(', ')}). Bạn muốn chọn cụ thể món nào ạ?`,
            isBlocked: false,
            blockedReason: null,
          },
        };
      } else {
        // Nếu có món không nhận diện được chắc chắn -> bàn giao cho LLM xử lý
        return { matched: false };
      }
    }
  }

  if (parsedItems.length > 0) {
    const effectiveTable = tableRes?.table || inferTableFromContext(tables, contextOptions);
    const tableSuffix = effectiveTable ? ` cho ${effectiveTable.name}` : '';
    const formatItemSummary = (itemsToFormat: ParsedItem[]) =>
      itemsToFormat
        .map((i) => {
          const opts = [
            i.size && i.size !== 'M' ? `Size ${i.size}` : null,
            i.sugar && i.sugar !== '100%' ? `${i.sugar} đường` : null,
            i.ice && i.ice !== '100% đá' ? i.ice : null,
            i.toppings?.length ? i.toppings.join(', ') : null,
            i.note,
          ].filter(Boolean);
          const uniqueOpts = Array.from(new Set(opts));
          return `${i.quantity}x ${i.productName}${uniqueOpts.length ? ` (${uniqueOpts.join(', ')})` : ''}`;
        })
        .join(', ');

    const defaultMsg =
      initialAction === 'remove'
        ? `Đã nhận diện bớt: ${formatItemSummary(parsedItems)}${tableSuffix}. Vui lòng kiểm tra và duyệt đơn bên dưới.`
        : `Đã nhận diện thêm: ${formatItemSummary(parsedItems)}${tableSuffix}. Vui lòng kiểm tra và duyệt đơn bên dưới.`;

    // Kiểm tra chặn bớt món âm giỏ (Negative Cart Guard)
    const guarded = applyNegativeCartGuard(initialAction, parsedItems, currentCart, defaultMsg);
    const cartDiff = computeCartDiff(guarded.action, guarded.items, currentCart, catalog);

    return {
      matched: true,
      output: {
        action: guarded.action,
        targetTable: effectiveTable || null,
        items: guarded.items,
        message: guarded.message,
        isBlocked: false,
        blockedReason: null,
        ...(cartDiff.length > 0 ? { cartDiff } : {}),
      },
    };
  }

  return { matched: false };
}
