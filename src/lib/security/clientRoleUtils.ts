/**
 * Các hàm kiểm tra vai trò phía client, dùng chung trực tiếp bảng quyền `rolePermissions.ts` với API server.
 */
import {
  canRolePerform,
  normalizeRoleText,
  resolveCanonicalRole,
} from './rolePermissions';

export interface ClientRoleFlags {
  role: string;
  isAdmin: boolean;
  isManager: boolean;
  isInventoryRole: boolean;
  isKitchenRole: boolean;
  canOperatePos: boolean;
  canCreateStaff: boolean;
  canManageStaff: boolean;
  canCancelInvoice: boolean;
  canManageMenu: boolean;
  canManageTables: boolean;
  canManageInventory: boolean;
  canClearKitchenStale: boolean;
  canSavePrintConfig: boolean;
  canUseAIProductCreator: boolean;
  canUseAIInventoryHelper: boolean;
}

export function normalizeClientRoleText(role?: string | null): string {
  return normalizeRoleText(role);
}

export function getClientRoleFlags(userData?: Record<string, any> | null): ClientRoleFlags {
  const rawRole = String(userData?.['Phân quyền'] || userData?.role || '').trim();
  const canonical = resolveCanonicalRole(userData || undefined);

  return {
    role: rawRole,
    isAdmin: canonical === 'admin',
    isManager: canonical === 'manager',
    isInventoryRole: canRolePerform('inventory:write', userData),
    isKitchenRole: canonical === 'kitchen',
    canOperatePos: canRolePerform('pos:operate', userData),
    canCreateStaff: canRolePerform('staff:create', userData),
    canManageStaff: canRolePerform('staff:manage', userData),
    canCancelInvoice: canRolePerform('invoice:cancel', userData),
    canManageMenu: canRolePerform('menu:write', userData),
    canManageTables: canRolePerform('tables:write', userData),
    canManageInventory: canRolePerform('inventory:write', userData),
    canClearKitchenStale: canRolePerform('kitchen:clear_stale', userData),
    canSavePrintConfig: canRolePerform('print:config_write', userData),
    canUseAIProductCreator: canRolePerform('ai:product_creator', userData),
    canUseAIInventoryHelper: canRolePerform('ai:inventory_helper', userData),
  };
}
