import { normalizeSearchText } from './catalog';

export const DEFAULT_ALIASES: Record<string, string> = {
  // Sửa lỗi gõ phím / ngữ âm tiếng Việt (chỉ map khi cùng đúng bản chất món, KHÔNG đánh tráo món khác)
  'luoc ep': 'nuoc ep',
  'luoc': 'nuoc',
  'ep thom': 'nuoc ep dua',
  'ep khom': 'nuoc ep dua',
  'nuoc thom': 'nuoc ep dua',
  'nuoc ep thom': 'nuoc ep dua',
  'bac siu': 'bac xiu',
  'cam xa': 'cam sa',
  'tra dao cam xa': 'tra dao cam sa',
  'cha dao': 'tra dao cam sa',
  'macha': 'matcha',
  'tra sua macha': 'tra sua matcha dau do',

  // Viết tắt đồ uống an toàn
  'ts': 'tra sua tran chau den',
  'tsnt': 'tra sua topping thach cu nang',
  'tstt': 'tra sua tran chau den',
  'tstc': 'tra sua tran chau den',
  'tsdd': 'tra sua tran chau duong den',
  'sttcdd': 'sua tuoi tran chau duong den',
  'sttc': 'sua tuoi tran chau duong den',
  'cf': 'cafe sua da',
  'cfd': 'cafe den da',
  'cfs': 'cafe sua da',
  'cf sua': 'cafe sua da',
  'cf den': 'cafe den da',
  'dcs': 'tra dao cam sa',
  'bx': 'bac xiu',
  'tt': 'tran chau den',
  'tc': 'tran chau',
  'tct': 'tran chau trang',
  'tcd': 'tran chau den',
  'tcdd': 'tran chau duong den',
  'tchk': 'tran chau hoang kim',
  'td': 'tra dao cam sa',
  'tv': 'tra vai',

  // Từ lóng vùng miền & cụm từ thường gặp không gây nhầm dị ứng/thành phần
  'nau da': 'cafe sua da',
  'nau nong': 'cafe sua nong',
  'den da': 'cafe den da',
  'den nong': 'cafe den nong',
  'tra sua truyen thong': 'tra sua tran chau den',
  'tra sua tran chau': 'tra sua tran chau den',
  'tra sua nuong': 'tra sua topping thach cu nang',
  'tra sua': 'tra sua tran chau den',
  'hong tra dac biet': 'hong tra sua',
  'hong tra': 'hong tra sua',
  'tra dao': 'tra dao cam sa',
  'tra chanh mat ong': 'tra chanh',
  'ca phe den nong': 'cafe den nong',
  'ca phe den da': 'cafe den da',
  'ca phe den': 'cafe den da',
  'ca phe sua da': 'cafe sua da',
  'ca phe sua': 'cafe sua da',
  'ca phe': 'cafe sua da',
  'cafe': 'cafe sua da',
  'matcha': 'tra sua matcha dau do',
  'tra sua matcha': 'tra sua matcha dau do',
  'tskm': 'tra sua khoai mon',
  'khoai mon': 'tra sua khoai mon',
};

/**
 * Mở rộng câu lệnh dựa trên từ điển viết tắt (Single-pass thay thế để chống lặp từ).
 * Chuẩn hóa cả key của customAliases (kể cả tiếng Việt có dấu do Admin cấu hình).
 */
export function expandAliasesWithDict(text: string, customAliases?: Record<string, string>): string {
  const normalized = normalizeSearchText(text);
  const rawDict = { ...DEFAULT_ALIASES, ...(customAliases || {}) };

  const normalizedDict: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(rawDict)) {
    const normKey = normalizeSearchText(rawKey);
    const normVal = normalizeSearchText(String(rawVal || ''));
    if (normKey && normVal) {
      normalizedDict[normKey] = normVal;
    }
  }

  // Sắp xếp khóa từ dài đến ngắn để ưu tiên thay thế cụm từ trước
  const sortedKeys = Object.keys(normalizedDict).sort((a, b) => b.length - a.length);
  if (sortedKeys.length === 0) return normalized;

  const escapedKeys = sortedKeys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const combinedRegex = new RegExp(`\\b(${escapedKeys.join('|')})\\b`, 'g');

  const result = normalized.replace(combinedRegex, (matched) => {
    return normalizedDict[matched] || matched;
  });

  return result.replace(/\s+/g, ' ').trim();
}
