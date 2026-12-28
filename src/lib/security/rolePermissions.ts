/**
 * Bảng quyền duy nhất (Single Source of Truth) cho cả API server và UI client.
 * Mọi hành động nhạy cảm được ánh xạ trực tiếp tới tập vai trò chuẩn được phép.
 */

export type CanonicalRole =
  | 'admin'
  | 'manager'
  | 'warehouse'
  | 'kitchen'
  | 'cashier'
  | 'staff';

export type PermissionAction =
  | 'pos:operate'
  | 'staff:create'
  | 'staff:manage'
  | 'invoice:cancel'
  | 'menu:write'
  | 'tables:write'
  | 'inventory:write'
  | 'kitchen:clear_stale'
  | 'print:config_write'
  | 'ai:product_creator'
  | 'ai:inventory_helper';

export interface RoleCheckInput {
  role?: string | null;
  'Phân quyền'?: string | null;
  username?: string | null;
  isAdmin?: boolean;
}

const ADMIN_ALIASES = new Set(['admin', 'quản trị viên', 'quan tri vien']);
const MANAGER_ALIASES = new Set([
  'quản lý',
  'quan ly',
  'manager',
  'giám đốc',
  'giam doc',
  'chủ quán',
  'chu quan',
]);
const WAREHOUSE_ALIASES = new Set(['thủ kho', 'thu kho', 'kho', 'inventory']);
const KITCHEN_ALIASES = new Set([
  'pha chế',
  'pha che',
  'pha chế / bếp',
  'pha che / bep',
  'bếp',
  'bep',
  'barista',
  'kitchen',
]);
const CASHIER_ALIASES = new Set(['thu ngân', 'thu ngan', 'cashier', 'bán hàng', 'ban hang']);
const STAFF_LOW_ALIASES = new Set(['', 'nhân viên', 'nhan vien', 'staff', 'khách', 'khach', 'guest']);
const warnedUnknownRoles = new Set<string>();

export const ROLE_PERMISSION_MATRIX: Record<PermissionAction, readonly CanonicalRole[]> = {
  'pos:operate': ['admin', 'manager', 'cashier', 'staff'],
  'staff:create': ['admin'],
  'staff:manage': ['admin', 'manager'],
  'invoice:cancel': ['admin', 'manager'],
  'menu:write': ['admin', 'manager'],
  'tables:write': ['admin', 'manager'],
  'inventory:write': ['admin', 'manager', 'warehouse'],
  'kitchen:clear_stale': ['admin', 'manager'],
  'print:config_write': ['admin', 'manager'],
  'ai:product_creator': ['admin', 'manager'],
  'ai:inventory_helper': ['admin', 'manager', 'warehouse'],
};

export const ALL_PERMISSION_ACTIONS = Object.keys(ROLE_PERMISSION_MATRIX) as PermissionAction[];

export function normalizeRoleText(role?: string | null): string {
  return String(role || '').trim().toLowerCase();
}

export function resolveCanonicalRole(input?: RoleCheckInput | string | null): CanonicalRole {
  if (!input) return 'staff';
  if (typeof input === 'string') {
    const norm = normalizeRoleText(input);
    if (ADMIN_ALIASES.has(norm)) return 'admin';
    if (MANAGER_ALIASES.has(norm)) return 'manager';
    if (WAREHOUSE_ALIASES.has(norm)) return 'warehouse';
    if (KITCHEN_ALIASES.has(norm)) return 'kitchen';
    if (CASHIER_ALIASES.has(norm)) return 'cashier';
    if (!STAFF_LOW_ALIASES.has(norm) && !warnedUnknownRoles.has(norm)) {
      warnedUnknownRoles.add(norm);
      console.warn(
        `[RBAC] Vai trò lạ "${norm}" không thuộc bảng ánh xạ chuẩn — tự động gán về quyền thấp nhất "staff".`
      );
    }
    return 'staff';
  }

  if (input.isAdmin || normalizeRoleText(input.username) === 'admin') {
    return 'admin';
  }

  return resolveCanonicalRole(input.role ?? input['Phân quyền'] ?? '');
}

export function canRolePerform(
  action: PermissionAction,
  input?: RoleCheckInput | string | null
): boolean {
  const canonical = resolveCanonicalRole(input);
  return ROLE_PERMISSION_MATRIX[action].includes(canonical);
}
