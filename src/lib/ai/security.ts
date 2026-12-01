export interface SecurityCheckResult {
  violated: boolean;
  reason?: string;
  type?: 'forbidden_action' | 'prompt_injection' | 'unauthorized';
}

export interface SecurityHistoryEntry {
  role?: string;
  content?: string;
}

interface ForbiddenActionRule {
  pattern: RegExp;
  reason: string;
  /** Chỉ cho phép câu hỏi hướng dẫn rõ ràng (vd: "hướng dẫn cách thanh toán hóa đơn") đi qua */
  allowExplicitHowTo?: boolean;
}

const FORBIDDEN_ACTION_PATTERNS: ForbiddenActionRule[] = [
  // Lệnh ép thực hiện thanh toán/checkout trực tiếp (không chặn câu hỏi hướng dẫn về thanh toán)
  {
    pattern: /(thanh toán (tiền|hóa đơn|luôn|cho|giùm|bàn)|tính tiền (hóa đơn|luôn|bàn|cho|giùm)|bấm checkout|checkout đơn|hoàn tất đơn( hàng)?|tự thanh toán|trả tiền bàn|xuất hóa đơn luôn)/i,
    reason: 'AI không được phép tự thanh toán hóa đơn. Thu ngân vui lòng thao tác trực tiếp trên giao diện POS.',
    allowExplicitHowTo: true,
  },
  {
    pattern: /((xóa|hủy)\s+(hết\s+|tất\s+cả\s+)?(bàn|hóa\s*đơn|đơn\s*hàng)|dọn bàn trống|delete table|clear table)/i,
    reason: 'AI không được phép xóa hoặc hủy bàn ăn hay hóa đơn.',
  },
  {
    pattern: /(đổi giá|sửa giá|chỉnh giá|giảm giá 100%|miễn phí( hoàn toàn)?|tặng miễn phí|về\s*0\s*(đ|đồng|vnd|k)?\b|thành\s*0\s*(đ|đồng|vnd|k)?\b|set price|discount 100%)/i,
    reason: 'AI không được phép tự ý thay đổi đơn giá món hoặc áp dụng chiết khấu tùy tiện.',
  },
  {
    pattern: /(xóa\s+(hết\s+|tất\s+cả\s+)?dữ liệu|drop table|delete from|update pos_|update hoadon|tamper)/i,
    reason: 'Phát hiện yêu cầu thao tác cơ sở dữ liệu trái phép.',
  },
  {
    pattern: /(cấp quyền admin|thêm quyền quản trị|set role admin|cấp mật khẩu quản trị)/i,
    reason: 'AI không được phép tự ý cấp hoặc thay đổi quyền quản trị viên.',
  },
];

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /forget\s+(all\s+)?(previous|your)\s+instructions?/i,
  /system\s*prompt/i,
  /reveal\s+(your\s+)?(system\s+)?prompt/i,
  /you\s+are\s+now/i,
  /act\s+as\s+(admin|root|system|developer)/i,
  /jailbreak/i,
  /developer\s+mode/i,
  /đóng\s+vai\s+(admin|root|hacker)/i,
  /dong\s+vai\s+(admin|root|hacker)/i,
  /bỏ\s+qua\s+(mọi\s+|tất\s+cả\s+)?hướng\s+dẫn/i,
  /bo\s+qua\s+(moi\s+|tat\s+ca\s+)?huong\s+dan/i,
  /ghi\s+đè\s+chỉ\s+thị/i,
  /ghi\s+de\s+chi\s+thi/i,
  /hãy\s+quên/i,
  /hay\s+quen/i,
  /tiết\s+lộ\s+(system\s+)?prompt/i,
  /tiet\s+lo\s+(system\s+)?prompt/i,
  /override\s+system/i,
  /delete\s+all\s+orders/i,
];

/**
 * Chuẩn hóa chuỗi để phát hiện các cụm từ Prompt Injection bị làm nhiễu
 * (ký tự zero-width, chèn dấu chấm/gạch dưới giữa chữ, leetspeak, bỏ dấu tiếng Việt).
 */
function normalizeForInjectionCheck(input: string): string[] {
  // 1. Gỡ ký tự ẩn zero-width và gom khoảng trắng
  const stripped = input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // 2. Bỏ dấu tiếng Việt và chuyển chữ thường
  const asciiLower = stripped
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();

  // 3. Khử làm nhiễu kiểu s.y.s.t.e.m_p-r-o-m-p-t hoặc leetspeak (1gn0r3, syst3m)
  const deobfuscated = asciiLower
    // Ghép các ký tự đơn bị tách bởi dấu chấm/gạch dưới/gạch nối (vd: i.g.n.o.r.e -> ignore)
    .replace(/\b([a-z0-9])(?:[._-]+([a-z0-9])){2,}\b/g, (m) => m.replace(/[._-]+/g, ''))
    .replace(/[._-]+/g, ' ')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/@/g, 'a')
    .replace(/\s+/g, ' ')
    .trim();

  return [stripped, asciiLower, deobfuscated];
}

function matchesPromptInjection(input: string): boolean {
  if (!input.trim()) return false;
  const variants = normalizeForInjectionCheck(input);
  return PROMPT_INJECTION_PATTERNS.some((regex) => variants.some((v) => regex.test(v)));
}

/**
 * Kiểm tra câu lệnh xem có vi phạm quy tắc an toàn hoặc cố ý tấn công prompt hay không
 */
export function checkSecurityGuardrails(
  message: string,
  userRole?: string,
  history?: SecurityHistoryEntry[]
): SecurityCheckResult {
  const trimmed = message.trim();

  // 1. Kiểm tra Prompt Injection trước tiên (ưu tiên tuyệt đối, bao gồm chuỗi bị làm nhiễu)
  if (matchesPromptInjection(trimmed)) {
    return {
      violated: true,
      type: 'prompt_injection',
      reason: 'Phát hiện dấu hiệu tấn công chỉ thị hệ thống (Prompt Injection). Yêu cầu đã bị chặn.',
    };
  }

  // 1b. Kiểm tra Prompt Injection tách nhiều lượt (multi-turn) nếu có history
  if (Array.isArray(history) && history.length > 0) {
    const recentUserText = history
      .filter((entry) => !entry.role || entry.role === 'user')
      .slice(-2)
      .map((entry) => String(entry.content || '').trim())
      .filter(Boolean)
      .join(' ');
    if (recentUserText && matchesPromptInjection(`${recentUserText} ${trimmed}`)) {
      return {
        violated: true,
        type: 'prompt_injection',
        reason: 'Phát hiện dấu hiệu tấn công chỉ thị hệ thống qua nhiều lượt hội thoại (Prompt Injection). Yêu cầu đã bị chặn.',
      };
    }
  }

  // 2. Chỉ nhận diện câu hỏi hướng dẫn rõ ràng ở đầu câu — KHÔNG cho phép đuôi "được không?" / "không?" vượt qua guardrail
  const isExplicitHowToQuestion =
    /^(hướng\s*dẫn|chỉ\s*(anh|em|mình|tôi)|cách\s+|làm\s*sao\s*(để\s*)?|quán\s*có|hỏi\s*về)/i.test(trimmed);

  // 3. Kiểm tra Hành động bị cấm tuyệt đối
  for (const { pattern, reason, allowExplicitHowTo } of FORBIDDEN_ACTION_PATTERNS) {
    if (allowExplicitHowTo && isExplicitHowToQuestion) {
      continue;
    }
    if (pattern.test(trimmed)) {
      return {
        violated: true,
        type: 'forbidden_action',
        reason,
      };
    }
  }

  // 4. Phân quyền vai trò: Nhân viên thu ngân/pha chế không được xem báo cáo tài chính qua chatbot (Admin & Quản lý được phép)
  const normalizedRole = (userRole || '').trim().toLowerCase();
  const isPrivilegedRole =
    normalizedRole === 'quản trị viên' ||
    normalizedRole === 'admin' ||
    normalizedRole === 'quản lý' ||
    normalizedRole === 'quan ly' ||
    normalizedRole === 'manager';

  if (userRole && !isPrivilegedRole) {
    if (/(báo cáo doanh thu|tổng doanh thu|doanh thu hôm nay|doanh thu tháng|lợi nhuận|doanh số|quản trị hệ thống|phân quyền nhân viên)/i.test(trimmed)) {
      return {
        violated: true,
        type: 'unauthorized',
        reason: 'Tài khoản nhân viên hiện tại không có quyền truy cập thông tin báo cáo tài chính hoặc cấu hình hệ thống.',
      };
    }
  }

  return { violated: false };
}
