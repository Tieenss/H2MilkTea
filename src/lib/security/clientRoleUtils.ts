/**
 * Các hàm kiểm tra vai trò phía client (tương đồng với phân quyền B0 ở src/lib/security/apiGuards.ts).
 * Lưu ý: Chỉ dùng để ẩn/hiện UI và hiển thị thông báo rõ ràng; bảo mật thực sự luôn được kiểm tra ở API server.
 */

export interface ClientRoleFlags {
  role: string;
  isAdmin: boolean;
  isManager: boolean;
  isInventoryRole: boolean;
  isKitchenRole: boolean;
  canCreateStaff: boolean;
  canManageStaff: boolean;
  canCancelInvoice: boolean;
  canManageMenu: boolean;
  canManageTables: boolean;
  canManageInventory: boolean;
  canClearKitchenStale: boolean;
  canSavePrintConfig: boolean;
}

const ADMIN_ROLE_SET = new Set(['admin', 'quản trị viên', 'quan tri vien']);

const MANAGER_ROLE_SET = new Set([
  'quản lý',
  'quan ly',
  'manager',
  'giám đốc',
  'giam doc',
  'chủ quán',
  'chu quan',
]);

const INVENTORY_ONLY_ROLE_SET = new Set(['thủ kho', 'thu kho', 'kho', 'inventory']);

const KITCHEN_ONLY_ROLE_SET = new Set(['pha chế', 'pha che', 'bếp', 'bep', 'barista', 'kitchen']);

export function normalizeClientRoleText(role?: string | null): string {
  return String(role || '').trim().toLowerCase();
}

export function getClientRoleFlags(userData?: Record<string, any> | null): ClientRoleFlags {
  const rawRole = String(userData?.['Phân quyền'] || userData?.role || '').trim();
  const normRole = normalizeClientRoleText(rawRole);
  const normUsername = normalizeClientRoleText(userData?.username);

  const isAdmin =
    Boolean(userData?.isAdmin) ||
    ADMIN_ROLE_SET.has(normRole) ||
    normUsername === 'admin';
  const isManager = !isAdmin && MANAGER_ROLE_SET.has(normRole);
  const isInventoryRole = isAdmin || isManager || INVENTORY_ONLY_ROLE_SET.has(normRole);
  const isKitchenRole = isAdmin || isManager || KITCHEN_ONLY_ROLE_SET.has(normRole);

  const isManagerOrAdmin = isAdmin || isManager;

  return {
    role: rawRole,
    isAdmin,
    isManager,
    isInventoryRole,
    isKitchenRole,
    canCreateStaff: isAdmin,
    canManageStaff: isManagerOrAdmin,
    canCancelInvoice: isManagerOrAdmin,
    canManageMenu: isManagerOrAdmin,
    canManageTables: isManagerOrAdmin,
    canManageInventory: isInventoryRole,
    canClearKitchenStale: isKitchenRole,
    canSavePrintConfig: isManagerOrAdmin,
  };
}
