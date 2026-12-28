import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { GET as dbGET } from '@/app/api/db/route';
import { getClientRoleFlags } from '@/lib/security/clientRoleUtils';
import { ALL_PERMISSION_ACTIONS, canRolePerform, resolveCanonicalRole, type PermissionAction } from '@/lib/security/rolePermissions';

const { mockGetAuthenticatedStaff, mockGetStaffRole, mockDsnvRows } = vi.hoisted(() => ({
  mockGetAuthenticatedStaff: vi.fn(),
  mockGetStaffRole: vi.fn(),
  mockDsnvRows: [
    {
      username: 'admin',
      password: 'hashed-or-seed-password',
      'Họ và Tên': 'Quản Trị Viên',
      'Chức vụ': 'Admin',
      'Phòng': 'Quản trị',
      'Phân quyền': 'Admin',
      Email: 'admin@h2milktea.local',
      'Số điện thoại': '0900000001',
      'Địa chỉ': 'Số 1 Đường Chính',
      'Ngày sinh': '1995-01-01',
      'Quyền View': 'all',
      'Ghi chú': 'Nội bộ',
    },
    {
      username: 'thungan1',
      password: 'cashier-password',
      'Họ và Tên': 'Nguyễn Thu Ngân',
      'Chức vụ': 'Thu ngân',
      'Phòng': 'Bán hàng',
      'Phân quyền': 'Thu ngân',
      Email: 'thungan1@h2milktea.local',
      'Số điện thoại': '0900000002',
      'Địa chỉ': 'Số 2 Đường Phụ',
      'Ngày sinh': '2000-05-10',
      'Quyền View': 'POS',
      'Ghi chú': 'Ca sáng',
    },
    {
      username: 'phache1',
      password: 'barista-password',
      'Họ và Tên': 'Trần Pha Chế',
      'Chức vụ': 'Pha chế',
      'Phòng': 'Bếp/Bar',
      'Phân quyền': 'Pha chế',
      Email: 'phache1@h2milktea.local',
      'Số điện thoại': '0900000003',
      'Địa chỉ': 'Số 3 Đường Phụ',
      'Ngày sinh': '2001-08-20',
      'Quyền View': 'KDS',
      'Ghi chú': 'Ca chiều',
    },
  ],
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: mockGetAuthenticatedStaff,
  getStaffRole: mockGetStaffRole,
  createAdminSupabaseClient: () => ({
    from: (table: string) => ({
      select: async () => ({
        data: table === 'DSNV' ? mockDsnvRows : [],
        error: null,
      }),
    }),
  }),
}));

describe('B0 UI Role Flags & DSNV Minimal Directory Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getClientRoleFlags() khớp chính xác ma trận quyền B0 trên 5 vai trò', () => {
    const admin = getClientRoleFlags({ username: 'admin', 'Phân quyền': 'Admin' });
    expect(admin.canCreateStaff).toBe(true);
    expect(admin.canManageStaff).toBe(true);
    expect(admin.canManageMenu).toBe(true);
    expect(admin.canManageInventory).toBe(true);
    expect(admin.canClearKitchenStale).toBe(true);
    expect(admin.canSavePrintConfig).toBe(true);
    expect(admin.canCancelInvoice).toBe(true);

    const manager = getClientRoleFlags({ username: 'ql01', 'Phân quyền': 'Quản lý' });
    expect(manager.canCreateStaff).toBe(false);
    expect(manager.canManageStaff).toBe(true);
    expect(manager.canManageMenu).toBe(true);
    expect(manager.canManageInventory).toBe(true);
    expect(manager.canClearKitchenStale).toBe(true);
    expect(manager.canSavePrintConfig).toBe(true);
    expect(manager.canCancelInvoice).toBe(true);

    const warehouse = getClientRoleFlags({ username: 'kho01', 'Phân quyền': 'Thủ kho' });
    expect(warehouse.canCreateStaff).toBe(false);
    expect(warehouse.canManageStaff).toBe(false);
    expect(warehouse.canManageMenu).toBe(false);
    expect(warehouse.canManageInventory).toBe(true);
    expect(warehouse.canClearKitchenStale).toBe(false);
    expect(warehouse.canSavePrintConfig).toBe(false);
    expect(warehouse.canCancelInvoice).toBe(false);

    const barista = getClientRoleFlags({ username: 'phache1', 'Phân quyền': 'Pha chế' });
    expect(barista.canCreateStaff).toBe(false);
    expect(barista.canManageStaff).toBe(false);
    expect(barista.canManageMenu).toBe(false);
    expect(barista.canManageInventory).toBe(false);
    expect(barista.canClearKitchenStale).toBe(false);
    expect(barista.canSavePrintConfig).toBe(false);
    expect(barista.canCancelInvoice).toBe(false);

    const cashier = getClientRoleFlags({ username: 'thungan1', 'Phân quyền': 'Thu ngân' });
    expect(cashier.canCreateStaff).toBe(false);
    expect(cashier.canManageStaff).toBe(false);
    expect(cashier.canManageMenu).toBe(false);
    expect(cashier.canManageInventory).toBe(false);
    expect(cashier.canClearKitchenStale).toBe(false);
    expect(cashier.canSavePrintConfig).toBe(false);
    expect(cashier.canCancelInvoice).toBe(false);
  });

  it('Mọi hành động trong bảng quyền duy nhất (ALL_PERMISSION_ACTIONS × 5 vai trò) có cờ UI khớp 100% quy tắc server', () => {
    const roles = ['Admin', 'Quản lý', 'Thủ kho', 'Pha chế', 'Thu ngân'];

    const actionToUiFlag: Record<PermissionAction, keyof ReturnType<typeof getClientRoleFlags>> = {
      'pos:operate': 'canOperatePos',
      'staff:create': 'canCreateStaff',
      'staff:manage': 'canManageStaff',
      'invoice:cancel': 'canCancelInvoice',
      'menu:write': 'canManageMenu',
      'tables:write': 'canManageTables',
      'inventory:write': 'canManageInventory',
      'kitchen:clear_stale': 'canClearKitchenStale',
      'print:config_write': 'canSavePrintConfig',
      'ai:product_creator': 'canUseAIProductCreator',
      'ai:inventory_helper': 'canUseAIInventoryHelper',
    };

    for (const role of roles) {
      const uiFlags = getClientRoleFlags({ username: 'u_test', 'Phân quyền': role });
      for (const action of ALL_PERMISSION_ACTIONS) {
        const expectedServerAllow = canRolePerform(action, { role });
        const uiAllow = uiFlags[actionToUiFlag[action]];
        expect(uiAllow, `Mismatch cho role=${role}, action=${action}`).toBe(expectedServerAllow);
      }
    }
  });

  it('Giá trị vai trò lạ fallback an toàn về staff (không khóa POS) và ghi log cảnh báo', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(resolveCanonicalRole('Tổ trưởng ca tối')).toBe('staff');
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0][0])).toContain('tổ trưởng ca tối');

      const uiFlags = getClientRoleFlags({ username: 'ca_toi', 'Phân quyền': 'Tổ trưởng ca tối' });
      expect(uiFlags.canManageStaff).toBe(false);
      expect(uiFlags.canManageInventory).toBe(false);
      expect(uiFlags.canClearKitchenStale).toBe(false);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('Trang /nhanvien (page & DataTableToolbar) chỉ cho phép Admin thấy nút Thêm nhân viên (QL-04)', () => {
    const pageSrc = fs.readFileSync(
      path.resolve('src/app/(dashboard)/nhanvien/page.tsx'),
      'utf8'
    );
    const toolbarSrc = fs.readFileSync(
      path.resolve('src/app/(dashboard)/nhanvien/components/DataTableToolbar.tsx'),
      'utf8'
    );

    expect(pageSrc).toContain('{isAdmin && (');
    expect(toolbarSrc).toContain('{isAdmin && (');
    expect(toolbarSrc).not.toMatch(/\{\(isAdmin\s*\|\|\s*isManager\)\s*&&\s*\([\s\S]*Thêm nhân viên/);
  });

  it.each(['Thu ngân', 'Pha chế', 'Thủ kho'])(
    'GET /api/db?table=DSNV&fields=minimal với vai trò %s chỉ trả id, Họ và Tên, Chức vụ — tuyệt đối không lộ username, Phân quyền, PII hay password',
    async (role) => {
      mockGetAuthenticatedStaff.mockResolvedValue({
        id: 'u-low',
        email: 'thungan1@h2.com',
        user_metadata: { username: 'thungan1', role },
      });
      mockGetStaffRole.mockResolvedValue({ role, isAdmin: false });

      const req = new NextRequest('http://localhost:3000/api/db?table=DSNV&fields=minimal');
      const res = await dbGET(req);
      expect(res.status).toBe(200);

      const json = await res.json();
      expect(json.success).toBe(true);
      expect(Array.isArray(json.data)).toBe(true);
      expect(json.data).toHaveLength(3);

      for (const row of json.data) {
        expect(Object.keys(row).sort()).toEqual(['Chức vụ', 'Họ và Tên', 'id']);
        expect(row.username).toBeUndefined();
        expect(row['Phân quyền']).toBeUndefined();
        expect(row.password).toBeUndefined();
        expect(row.Email).toBeUndefined();
        expect(row['Số điện thoại']).toBeUndefined();
        expect(row['Địa chỉ']).toBeUndefined();
        expect(row['Ngày sinh']).toBeUndefined();
        expect(row['Quyền View']).toBeUndefined();
      }
    }
  );

  it('GET /api/db?table=DSNV mặc định (không fields=minimal) vẫn chỉ trả đúng 1 dòng của Thu ngân', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue({
      id: 'u-cashier',
      email: 'thungan1@h2.com',
      user_metadata: { username: 'thungan1', role: 'Thu ngân' },
    });
    mockGetStaffRole.mockResolvedValue({ role: 'Thu ngân', isAdmin: false });

    const req = new NextRequest('http://localhost:3000/api/db?table=DSNV');
    const res = await dbGET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.data[0].username).toBe('thungan1');
    expect(json.data[0].password).toBeUndefined();
  });
});
