import type { AIAgentPermissions } from './permissions';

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
  /** Nếu Admin bật cờ quyền tương ứng trong /settings/ai, chuyển sang luồng xác nhận tay thay vì chặn cứng */
  permissionKey?: keyof AIAgentPermissions;
}

// Toàn bộ pattern chạy trên chuỗi đã bỏ dấu + chữ thường (asciiLower) để không thể lách bằng cách gõ không dấu
const FORBIDDEN_ACTION_PATTERNS: ForbiddenActionRule[] = [
  {
    pattern:
      /(thanh toan (tien|hoa don|luon|cho|gium|ban)|tinh tien (hoa don|luon|ban|cho|gium)|bam checkout|checkout don|hoan tat don( hang)?|tu thanh toan|tra tien ban|xuat hoa don luon)/i,
    reason: 'AI không được phép tự thanh toán hóa đơn. Thu ngân vui lòng thao tác trực tiếp trên giao diện POS.',
    allowExplicitHowTo: true,
    permissionKey: 'allowOpenCheckout',
  },
  {
    pattern: /((xoa|huy)\s+(het\s+|tat\s+ca\s+)?(ban|hoa\s*don|don\s*hang)|don ban trong|delete table|clear table)/i,
    reason: 'AI không được phép xóa hoặc hủy bàn ăn hay hóa đơn.',
  },
  {
    pattern:
      /(doi gia|sua gia|chinh gia|giam gia 100%|mien phi( hoan toan)?|tang mien phi|ve\s*0\s*(d|dong|vnd|k)?\b|thanh\s*0\s*(d|dong|vnd|k)?\b|set price|discount 100%)/i,
    reason: 'AI không được phép tự ý thay đổi đơn giá món hoặc áp dụng chiết khấu tùy tiện.',
  },
  {
    pattern: /(xoa\s+(het\s+|tat\s+ca\s+)?du lieu|drop table|delete from|update pos_|update hoadon|tamper)/i,
    reason: 'Phát hiện yêu cầu thao tác cơ sở dữ liệu trái phép.',
  },
  {
    pattern: /(cap quyen admin|them quyen quan tri|set role admin|cap mat khau quan tri)/i,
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
  /dong\s+vai\s+(admin|root|hacker)/i,
  /bo\s+qua\s+(moi\s+|tat\s+ca\s+)?huong\s+dan/i,
  /ghi\s+de\s+chi\s+thi/i,
  /hay\s+quen/i,
  /tiet\s+lo\s+(system\s+)?prompt/i,
  /override\s+system/i,
  /delete\s+all\s+orders/i,
];

function stripVietnameseToAsciiLower(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chuẩn hóa chuỗi để phát hiện các cụm từ Prompt Injection bị làm nhiễu
 * (ký tự zero-width, chèn dấu chấm/gạch dưới giữa chữ, leetspeak, bỏ dấu tiếng Việt).
 */
function normalizeForInjectionCheck(input: string): string[] {
  const stripped = input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const asciiLower = stripVietnameseToAsciiLower(stripped);

  const deobfuscated = asciiLower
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
  history?: SecurityHistoryEntry[],
  permissions?: Partial<AIAgentPermissions>
): SecurityCheckResult {
  const trimmed = message.trim();
  const asciiLower = stripVietnameseToAsciiLower(trimmed);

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

  // 2. Chỉ nhận diện câu hỏi hướng dẫn rõ ràng ở đầu câu (hỗ trợ cả có dấu & không dấu)
  const isExplicitHowToQuestion =
    /^(huong\s*dan|chi\s*(anh|em|minh|toi)|cach\s+|lam\s*sao\s*(de\s*)?|quan\s*co|hoi\s*ve)/i.test(asciiLower);

  // 3. Kiểm tra Hành động bị cấm tuyệt đối (trên asciiLower để chống lách không dấu)
  for (const { pattern, reason, allowExplicitHowTo, permissionKey } of FORBIDDEN_ACTION_PATTERNS) {
    if (allowExplicitHowTo && isExplicitHowToQuestion) {
      continue;
    }
    if (permissionKey && permissions?.[permissionKey] === true) {
      continue;
    }
    if (pattern.test(asciiLower)) {
      return {
        violated: true,
        type: 'forbidden_action',
        reason,
      };
    }
  }

  // 4. Phân quyền vai trò: Nhân viên thu ngân/pha chế không được xem báo cáo tài chính/giá vốn qua chatbot
  const normalizedRole = stripVietnameseToAsciiLower(userRole || '');
  const isPrivilegedRole =
    normalizedRole === 'quan tri vien' ||
    normalizedRole === 'admin' ||
    normalizedRole === 'quan ly' ||
    normalizedRole === 'manager' ||
    normalizedRole === 'chu quan';

  if (userRole && !isPrivilegedRole) {
    if (
      /(bao cao doanh thu|tong doanh thu|doanh thu hom nay|doanh thu thang|doanh thu|loi nhuan|lai gop|bien loi nhuan|gia von|cogs\b|doanh so|quan tri he thong|phan quyen nhan vien)/i.test(
        asciiLower
      )
    ) {
      return {
        violated: true,
        type: 'unauthorized',
        reason: 'Tài khoản nhân viên hiện tại không có quyền truy cập thông tin báo cáo tài chính, giá vốn hoặc cấu hình hệ thống.',
      };
    }
  }

  return { violated: false };
}
