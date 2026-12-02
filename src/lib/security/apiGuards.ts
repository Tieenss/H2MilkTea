/**
 * Các hàm kiểm tra phân quyền (RBAC) và giới hạn tần suất (Rate Limiting) dùng chung cho API routes.
 */

export interface StaffRoleInfo {
  role?: string | null;
  isAdmin?: boolean;
}

const ADMIN_ROLE_SET = new Set(['admin', 'quản trị viên', 'quan tri vien']);

const MANAGER_OR_ADMIN_ROLE_SET = new Set([
  'admin',
  'quản trị viên',
  'quan tri vien',
  'quản lý',
  'quan ly',
  'manager',
  'giám đốc',
  'giam doc',
  'chủ quán',
  'chu quan',
]);

const INVENTORY_ROLE_SET = new Set([
  ...MANAGER_OR_ADMIN_ROLE_SET,
  'thủ kho',
  'thu kho',
  'kho',
]);

/**
 * Chuẩn hóa tên vai trò về chữ thường, loại bỏ khoảng trắng thừa.
 */
export function normalizeRoleText(role?: string | null): string {
  return String(role || '').trim().toLowerCase();
}

/**
 * Kiểm tra tài khoản có phải Quản trị viên (Admin) hay không.
 */
export function isAdminRole(roleInfo?: StaffRoleInfo | null): boolean {
  if (!roleInfo) return false;
  if (roleInfo.isAdmin) return true;
  return ADMIN_ROLE_SET.has(normalizeRoleText(roleInfo.role));
}

/**
 * Kiểm tra tài khoản có quyền Quản lý hoặc Quản trị viên (Admin) hay không.
 */
export function isManagerOrAdminRole(roleInfo?: StaffRoleInfo | null): boolean {
  if (!roleInfo) return false;
  if (roleInfo.isAdmin) return true;
  return MANAGER_OR_ADMIN_ROLE_SET.has(normalizeRoleText(roleInfo.role));
}

/**
 * Kiểm tra tài khoản có quyền thao tác phân hệ Kho & Nguyên liệu (Quản lý, Admin hoặc Thủ kho).
 */
export function isInventoryAllowedRole(roleInfo?: StaffRoleInfo | null): boolean {
  if (!roleInfo) return false;
  if (roleInfo.isAdmin) return true;
  return INVENTORY_ROLE_SET.has(normalizeRoleText(roleInfo.role));
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

const globalRateLimitRegistry = new Map<string, { reset: () => void }>();

/**
 * Bộ giới hạn tần suất lưu trên bộ nhớ tiến trình (in-memory per runtime instance).
 * Lưu ý: Không chia sẻ trạng thái qua nhiều instance serverless độc lập hoặc sau cold start.
 */
export function createInMemoryRateLimiter(options: {
  name?: string;
  windowMs: number;
  maxRequests: number;
}) {
  const store = new Map<string, number[]>();

  const limiter = {
    check(key: string): RateLimitResult {
      const now = Date.now();
      const windowStart = now - options.windowMs;
      const existing = (store.get(key) || []).filter((ts) => ts > windowStart);

      if (existing.length >= options.maxRequests) {
        const oldestValid = existing[0] ?? now;
        const retryAfterMs = Math.max(1000, oldestValid + options.windowMs - now);
        store.set(key, existing);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.ceil(retryAfterMs / 1000),
        };
      }

      existing.push(now);
      store.set(key, existing);
      return {
        allowed: true,
        remaining: Math.max(0, options.maxRequests - existing.length),
        retryAfterSec: 0,
      };
    },
    reset(): void {
      store.clear();
    },
  };

  if (options.name) {
    globalRateLimitRegistry.set(options.name, limiter);
  }

  return limiter;
}

export function resetRateLimiter(name?: string): void {
  if (name) {
    globalRateLimitRegistry.get(name)?.reset();
    return;
  }
  for (const limiter of globalRateLimitRegistry.values()) {
    limiter.reset();
  }
}

/**
 * Trích xuất địa chỉ IP client từ request headers (NextRequest hoặc Node IncomingHttpHeaders).
 */
export function extractClientIp(
  headers: Headers | Record<string, string | string[] | undefined>
): string {
  const getHeader = (name: string): string => {
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(name) || '';
    }
    const raw = (headers as Record<string, string | string[] | undefined>)[name];
    if (Array.isArray(raw)) return raw[0] || '';
    return raw || '';
  };

  const forwarded = getHeader('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = getHeader('x-real-ip').trim();
  return realIp || 'unknown';
}
