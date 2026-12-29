/**
 * Module nhận diện và phân giải Bàn (Table Resolver) cho AI POS
 * Ưu tiên tuyệt đối Tên Bàn (name) thay vì Mã Bàn (id) vì mã bàn trong CSDL
 * có thể không trùng khớp với số thứ tự hiển thị (vd BAN001 = Bàn 03), hoặc bàn đã đổi tên.
 */

import { normalizeSearchText } from './catalog';

export interface TableInfo {
  id: string;
  name: string;
  status?: string;
}

const INACTIVE_TABLE_STATUS_KEYWORDS = [
  'bao tri',
  'ngung hoat dong',
  'ngung su dung',
  'tam ngung',
  'da xoa',
  'inactive',
  'maintenance',
];

/**
 * Kiểm tra trạng thái bàn có đang tạm ngừng phục vụ hay không (single source of truth).
 * Các trạng thái hoạt động hợp lệ như "Đang hoạt động", "Trống", "Đang sử dụng", "Có khách", "Hoạt động" đều trả về `false`.
 */
export function isInactiveTableStatus(status?: unknown): boolean {
  const norm = normalizeSearchText(String(status || ''));
  if (!norm) return false;
  return INACTIVE_TABLE_STATUS_KEYWORDS.some((kw) => norm.includes(kw));
}

/**
 * Hợp nhất danh sách bàn từ DB (nguồn sự thật) với danh sách bàn từ client (nếu có).
 * - Không bao giờ làm mất bàn active đang có trong DB chỉ vì client lọc thiếu.
 * - Không bao giờ đưa lại bàn đang Bảo trì / Ngừng hoạt động / Ngưng sử dụng từ client vào danh sách active.
 */
export function mergeServerAndClientTables(
  rawDbTables: Array<Record<string, any>>,
  clientTables?: unknown
): { activeTables: TableInfo[]; inactiveTables: TableInfo[] } {
  const activeTables: TableInfo[] = [];
  const inactiveTables: TableInfo[] = [];
  const activeIds = new Set<string>();
  const inactiveIds = new Set<string>();
  const inactiveNormNames = new Set<string>();

  for (const t of rawDbTables || []) {
    const id = String(t?.IDBAN || t?.id || '').trim();
    const name = String(t?.['Tên bàn'] || t?.name || '').trim();
    const status = String(t?.['Trạng thái'] || t?.status || '').trim();
    if (!id || !name) continue;

    if (isInactiveTableStatus(status)) {
      inactiveTables.push({ id, name, status });
      inactiveIds.add(id);
      const normName = normalizeSearchText(name);
      if (normName) inactiveNormNames.add(normName);
    } else if (!activeIds.has(id)) {
      activeTables.push({ id, name });
      activeIds.add(id);
    }
  }

  if (Array.isArray(clientTables) && clientTables.length > 0) {
    for (const ct of clientTables as Array<Record<string, any>>) {
      const id = String(ct?.id || ct?.IDBAN || '').trim();
      const name = String(ct?.name || ct?.['Tên bàn'] || '').trim();
      const status = ct?.status ?? ct?.['Trạng thái'];
      if (!id || !name) continue;
      if (isInactiveTableStatus(status)) continue;
      const normName = normalizeSearchText(name);
      if (inactiveIds.has(id) || (normName && inactiveNormNames.has(normName))) continue;
      if (!activeIds.has(id)) {
        activeTables.push({ id, name });
        activeIds.add(id);
      }
    }
  }

  return { activeTables, inactiveTables };
}

export interface TableMatchResult {
  table?: TableInfo;
  confidence: number;
  matchedText: string;
  isNotFound?: boolean;
  isInactive?: boolean;
  inactiveStatus?: string;
  requestedName?: string;
  availableTables?: string[];
}

export interface TransferTablesResult {
  intent: 'transfer' | 'merge';
  sourceTable?: TableInfo;
  targetTable?: TableInfo;
  sourceResult: TableMatchResult | null;
  targetResult: TableMatchResult | null;
}

const NUMBER_WORDS: Record<string, number> = {
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  tu: 4,
  nam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
  'muoi mot': 11,
  'muoi hai': 12,
  'muoi ba': 13,
  'muoi bon': 14,
  'muoi tu': 14,
  'muoi lam': 15,
  'muoi nam': 15,
  'muoi sau': 16,
  'muoi bay': 17,
  'muoi tam': 18,
  'muoi chin': 19,
  'hai muoi': 20,
  'hai muoi mot': 21,
  'hai mot': 21,
  'hai muoi hai': 22,
  'hai muoi ba': 23,
  'hai muoi bon': 24,
  'hai muoi tu': 24,
  'hai muoi lam': 25,
  'hai muoi nam': 25,
  'hai muoi sau': 26,
  'hai muoi bay': 27,
  'hai muoi tam': 28,
  'hai muoi chin': 29,
  'ba muoi': 30,
};

const NUMBER_WORD_REGEX_PART = Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/\s+/g, '\\s+'))
  .join('|');

function buildFlexibleNameRegex(normTableName: string): RegExp {
  const flexibleNamePattern = normTableName
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\b0*([0-9]+)\b/g, '0*$1');
  return new RegExp(`(^|\\s|[^a-z0-9])${flexibleNamePattern}($|\\s|[^a-z0-9])`, 'i');
}

function matchSpecialOrNamedTable(
  normalized: string,
  tables: TableInfo[]
): { table: TableInfo; matchedText: string; confidence: number } | null {
  const sortedByNameLength = [...tables].sort(
    (a, b) => b.name.trim().length - a.name.trim().length
  );

  // 1. Khớp tên đầy đủ (không có ngoặc đơn nếu bàn có phần khu vực trong ngoặc như "Bàn 09 (Ngoài trời)", "Sofa 01 (Tầng 2)")
  for (const t of sortedByNameLength) {
    const normFull = normalizeSearchText(t.name);
    if (!normFull) continue;
    if (buildFlexibleNameRegex(normFull).test(normalized)) {
      return { table: t, matchedText: t.name, confidence: 0.99 };
    }
  }

  // 2. Khớp phần tên chính trước dấu ngoặc (vd "Sofa 01 (Tầng 2)" khớp với "sofa 1" hoặc "sofa 1 tầng 2",
  // "Phòng VIP 02" khớp với "phòng vip 2")
  for (const t of sortedByNameLength) {
    const strippedParen = t.name.replace(/\([^)]*\)/g, '').trim();
    const normBase = normalizeSearchText(strippedParen);
    if (!normBase || normBase.length < 3) continue;
    // Bỏ qua các tên chung "ban 01" ở bước này để xử lý chuẩn hóa số bàn ở bước sau
    if (/^ban\s+0*\d+$/i.test(normBase)) continue;
    if (buildFlexibleNameRegex(normBase).test(normalized)) {
      return { table: t, matchedText: strippedParen, confidence: 0.97 };
    }
  }

  return null;
}

/**
 * Trích xuất và khớp bàn mục tiêu từ câu nói của người dùng.
 * Hỗ trợ `inactiveTables` để từ chối rõ bàn đang Bảo trì / Ngừng hoạt động thay vì map nhầm sang bàn khác.
 */
export function resolveTableFromMessage(
  message: string,
  tables: TableInfo[],
  inactiveTables?: TableInfo[]
): TableMatchResult | null {
  if (!message || (!tables.length && !(inactiveTables && inactiveTables.length))) return null;

  const normalized = normalizeSearchText(message);

  // Bỏ qua nếu là câu lệnh tạo / thêm / quản lý bàn nhanh
  if (/(?:tao|them|quan ly|danh sach|kiem tra|tinh trang)\s*(?:nhanh\s*)?(?:ban|khu|phong)/i.test(normalized)) {
    return null;
  }

  // 1. Kiểm tra trường hợp "Khách mua về" / "mang về" / "take away"
  const takeawayKeywords = ['mang ve', 'mua ve', 'khach mua ve', 'mang di', 'take away', 'takeaway'];
  for (const kw of takeawayKeywords) {
    if (normalized.includes(kw)) {
      const takeawayTable = tables.find((t) => {
        const n = normalizeSearchText(t.name);
        return n.includes('khach mua ve') || n.includes('mang ve') || n.includes('takeaway');
      });
      if (takeawayTable) {
        return {
          table: takeawayTable,
          confidence: 1.0,
          matchedText: kw,
        };
      }
    }
  }

  // 2. So khớp ưu tiên theo TÊN BÀN đầy đủ hoặc tên khu vực/phòng đặc biệt ("Sofa 01 (Tầng 2)", "Phòng VIP 01", "Ghế quầy bar 01")
  const namedActive = matchSpecialOrNamedTable(normalized, tables);
  if (namedActive) {
    return {
      table: namedActive.table,
      confidence: namedActive.confidence,
      matchedText: namedActive.matchedText,
    };
  }

  // Kiểm tra bàn đang Bảo trì / Ngừng hoạt động có tên khớp trực tiếp (vd: "Phòng VIP 02", "Bàn 07")
  if (inactiveTables && inactiveTables.length > 0) {
    const namedInactive = matchSpecialOrNamedTable(normalized, inactiveTables);
    if (namedInactive) {
      return {
        confidence: 1.0,
        matchedText: namedInactive.matchedText,
        isNotFound: true,
        isInactive: true,
        inactiveStatus: namedInactive.table.status || 'Ngừng hoạt động',
        requestedName: namedInactive.table.name,
        availableTables: tables.map((t) => t.name).filter(Boolean),
      };
    }
  }

  // 3. Kiểm tra mẫu câu gọi bàn bằng số hoặc từ ngữ: "bàn 3", "bàn 03", "bàn số 3", "b3", "table 3"
  const tableRegex = new RegExp(
    `\\b(?:ban|table|b)\\s*(?:so\\s*)?([0-9]{1,3}|${NUMBER_WORD_REGEX_PART})\\b`,
    'gi'
  );
  const match = tableRegex.exec(normalized);

  if (match) {
    const rawNumberPart = match[1].toLowerCase().replace(/\s+/g, ' ').trim();
    const tableNumber = NUMBER_WORDS[rawNumberPart] ?? parseInt(rawNumberPart, 10);

    if (Number.isInteger(tableNumber) && tableNumber > 0) {
      const formattedNum2 = tableNumber < 10 ? `0${tableNumber}` : `${tableNumber}`;

      const matchByTableNumber = (list: TableInfo[]): TableInfo | undefined => {
        // 3.1. ƯU TIÊN TUYỆT ĐỐI THEO TÊN BÀN CHÍNH XÁC (t.name)
        let found = list.find((t) => {
          const normName = normalizeSearchText(t.name);
          const normBase = normalizeSearchText(t.name.replace(/\([^)]*\)/g, '').trim());
          return (
            normName === `ban ${formattedNum2}` ||
            normName === `ban ${tableNumber}` ||
            normBase === `ban ${formattedNum2}` ||
            normBase === `ban ${tableNumber}` ||
            normName === `b${formattedNum2}` ||
            normName === `b${tableNumber}` ||
            normName === `ban so ${formattedNum2}` ||
            normName === `ban so ${tableNumber}`
          );
        });

        // 3.2. Nếu chưa thấy, tìm bàn mà TÊN chứa từ khóa "ban" + số thứ tự này (tránh nhầm "Sofa 01" với "Bàn 01")
        if (!found) {
          const banNumPattern = new RegExp(`\\bban\\s*(?:so\\s*)?0*${tableNumber}\\b`, 'i');
          found = list.find((t) => banNumPattern.test(normalizeSearchText(t.name)));
        }

        // 3.3. CHỈ khớp theo IDBAN khi người dùng thực sự gõ rõ mã kỹ thuật IDBAN trong câu (vd: "BAN001")
        if (!found) {
          found = list.find((t) => {
            const normId = normalizeSearchText(t.id);
            return normId.length >= 3 && new RegExp(`\\b${normId}\\b`, 'i').test(normalized);
          });
        }

        return found;
      };

      const matchedTable = matchByTableNumber(tables);
      if (matchedTable) {
        return {
          table: matchedTable,
          confidence: 0.95,
          matchedText: match[0],
        };
      }

      // Kiểm tra xem số bàn đó có đang nằm trong danh sách Bảo trì / Ngừng hoạt động hay không
      if (inactiveTables && inactiveTables.length > 0) {
        const inactiveMatch = matchByTableNumber(inactiveTables);
        if (inactiveMatch) {
          return {
            confidence: 1.0,
            matchedText: match[0],
            isNotFound: true,
            isInactive: true,
            inactiveStatus: inactiveMatch.status || 'Bảo trì',
            requestedName: inactiveMatch.name,
            availableTables: tables.map((t) => t.name).filter(Boolean),
          };
        }
      }

      const availableTableNames = tables.map((t) => t.name).filter(Boolean);
      return {
        confidence: 1.0,
        matchedText: match[0],
        isNotFound: true,
        requestedName: `Bàn ${formattedNum2}`,
        availableTables: availableTableNames,
      };
    }
  }

  // 4. Khớp tên tùy biến khi người dùng chỉ gọi cụm từ đặc biệt của bàn
  const sortedByNameLength = [...tables].sort(
    (a, b) => b.name.trim().length - a.name.trim().length
  );
  for (const t of sortedByNameLength) {
    const normTableName = normalizeSearchText(t.name);
    if (normTableName.length < 3) continue;
    if (normalized.includes(normTableName)) {
      return {
        table: t,
        confidence: 0.9,
        matchedText: t.name,
      };
    }
  }

  return null;
}

/**
 * Nhận diện cặp bàn nguồn -> bàn đích trong câu lệnh chuyển bàn hoặc gộp bàn
 */
export function resolveTransferTables(
  message: string,
  tables: TableInfo[]
): TransferTablesResult | null {
  if (!message || !tables.length) return null;

  const normalized = normalizeSearchText(message);
  const transferMatch = normalized.match(
    /\b(chuyen|doi|di\s+chuyen|gop|nhap)\s+(?:don\s+|khach\s+|mon\s+)?(.+?)\s+(?:sang|qua|vao|toi|den|ve|voi|thanh)\s+(.+)$/i
  );

  if (!transferMatch) return null;

  const verb = transferMatch[1].toLowerCase().replace(/\s+/g, ' ').trim();
  const sourceSegment = transferMatch[2].trim();
  const targetSegment = transferMatch[3].trim();

  if (!sourceSegment || !targetSegment) return null;

  const sourceResult = resolveTableFromMessage(sourceSegment, tables);
  const targetResult = resolveTableFromMessage(targetSegment, tables);

  if (!sourceResult || !targetResult) return null;

  const intent: 'transfer' | 'merge' =
    verb === 'gop' || verb === 'nhap' ? 'merge' : 'transfer';

  return {
    intent,
    sourceTable: sourceResult.table,
    targetTable: targetResult.table,
    sourceResult,
    targetResult,
  };
}
