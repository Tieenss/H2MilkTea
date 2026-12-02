import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockGetAuthenticatedStaff,
  mockGetStaffRole,
  mockCreateAdminSupabaseClient,
  mockSupabaseFrom,
} = vi.hoisted(() => ({
  mockGetAuthenticatedStaff: vi.fn(),
  mockGetStaffRole: vi.fn(),
  mockCreateAdminSupabaseClient: vi.fn(),
  mockSupabaseFrom: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: mockGetAuthenticatedStaff,
  getStaffRole: mockGetStaffRole,
  createAdminSupabaseClient: mockCreateAdminSupabaseClient,
}));

import { GET as dbGET, POST as dbPOST } from '@/app/api/db/route';
import { POST as createUserPOST } from '@/app/api/auth/create-user/route';
import { POST as forgotPasswordPOST } from '@/app/api/auth/forgot-password/route';
import { PUT as printPUT } from '@/app/api/print/dispatch/route';
import { POST as productCreatorPOST } from '@/app/api/ai/product-creator/route';
import { POST as inventoryHelperPOST } from '@/app/api/ai/inventory-helper/route';
import kitchenClearStaleHandler from '@/pages/api/kitchen/clear-stale';
import { resetRateLimiter } from '@/lib/security/apiGuards';

type ActorKey = 'anon' | 'admin' | 'manager' | 'warehouse' | 'cashier' | 'kitchen';

const ACTORS: Record<
  ActorKey,
  { staff: any; roleInfo: { role: string; isAdmin: boolean } }
> = {
  anon: { staff: null, roleInfo: { role: 'Khách', isAdmin: false } },
  admin: {
    staff: { id: 'u-admin', email: 'admin@h2.com', user_metadata: { username: 'admin', role: 'Admin' } },
    roleInfo: { role: 'Admin', isAdmin: true },
  },
  manager: {
    staff: { id: 'u-mgr', email: 'quanly@h2.com', user_metadata: { username: 'quanly', role: 'Quản lý' } },
    roleInfo: { role: 'Quản lý', isAdmin: false },
  },
  warehouse: {
    staff: { id: 'u-kho', email: 'thukho@h2.com', user_metadata: { username: 'thukho', role: 'Thủ kho' } },
    roleInfo: { role: 'Thủ kho', isAdmin: false },
  },
  cashier: {
    staff: { id: 'u-pos', email: 'thungan@h2.com', user_metadata: { username: 'thungan', role: 'Thu ngân' } },
    roleInfo: { role: 'Thu ngân', isAdmin: false },
  },
  kitchen: {
    staff: { id: 'u-bar', email: 'phache@h2.com', user_metadata: { username: 'phache', role: 'Pha chế / Bếp' } },
    roleInfo: { role: 'Pha chế / Bếp', isAdmin: false },
  },
};

function makeDbChain(rows: any[] = []) {
  const chain: any = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    upsert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    neq: vi.fn(() => chain),
    or: vi.fn(() => chain),
    ilike: vi.fn(() => chain),
    limit: vi.fn(async () => ({ data: rows, error: null })),
    maybeSingle: vi.fn(async () => ({ data: rows[0] ?? null, error: null })),
    then: (resolve: any) => resolve({ data: rows, error: null }),
  };
  return chain;
}

function setActor(actor: ActorKey) {
  mockGetAuthenticatedStaff.mockResolvedValue(ACTORS[actor].staff);
  mockGetStaffRole.mockResolvedValue(ACTORS[actor].roleInfo);
}

describe('B0 Permission Matrix — Kiểm thử trực tiếp API theo 6 vai trò', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiter();
    delete process.env.GEMINI_API_KEY;

    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'DSNV') {
        return makeDbChain([
          { username: 'admin', password: 'p1', Email: 'admin@h2.com', 'Phân quyền': 'Admin', 'Số điện thoại': '0900000001' },
          { username: 'quanly', password: 'p2', Email: 'quanly@h2.com', 'Phân quyền': 'Quản lý', 'Số điện thoại': '0900000002' },
          { username: 'thukho', password: 'p3', Email: 'thukho@h2.com', 'Phân quyền': 'Thủ kho', 'Số điện thoại': '0900000003' },
          { username: 'thungan', password: 'p4', Email: 'thungan@h2.com', 'Phân quyền': 'Thu ngân', 'Số điện thoại': '0900000004' },
          { username: 'phache', password: 'p5', Email: 'phache@h2.com', 'Phân quyền': 'Pha chế / Bếp', 'Số điện thoại': '0900000005' },
        ]);
      }
      return makeDbChain([{ ID: '1' }]);
    });

    mockCreateAdminSupabaseClient.mockReturnValue({
      from: mockSupabaseFrom,
      auth: {
        admin: {
          createUser: vi.fn(async () => ({ data: { user: { id: 'new-u' } }, error: null })),
          listUsers: vi.fn(async () => ({ data: { users: [] }, error: null })),
        },
      },
    });
  });

  it('GET /api/db?table=DSNV: Ẩn danh 401; Admin/Quản lý xem đủ (ẩn password); Thủ kho/Thu ngân/Pha chế chỉ thấy đúng 1 dòng của mình', async () => {
    setActor('anon');
    expect((await dbGET(new NextRequest('http://localhost/api/db?table=DSNV'))).status).toBe(401);

    for (const fullRole of ['admin', 'manager'] as const) {
      setActor(fullRole);
      const res = await dbGET(new NextRequest('http://localhost/api/db?table=DSNV'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data).toHaveLength(5);
      expect(json.data.every((r: any) => r.password === undefined)).toBe(true);
    }

    for (const [actor, expectedUsername] of [
      ['warehouse', 'thukho'],
      ['cashier', 'thungan'],
      ['kitchen', 'phache'],
    ] as const) {
      setActor(actor);
      const res = await dbGET(new NextRequest('http://localhost/api/db?table=DSNV'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data).toHaveLength(1);
      expect(json.data[0].username).toBe(expectedUsername);
      expect(json.data[0].password).toBeUndefined();
    }
  });

  it('POST /api/db ma trận quyền ghi/xóa trên DMHH, CAUHINH, Kho, DSBAN, KHACHHANG, HOADON, HOADONDETAIL', async () => {
    const cases: Array<{
      table: string;
      action: 'create' | 'update' | 'delete';
      data: Record<string, any>;
      expected: Record<ActorKey, number>;
    }> = [
      {
        table: 'DMHH',
        action: 'update',
        data: { IDSP: 'SP01', 'Đơn giá': 30000 },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 403, cashier: 403, kitchen: 403 },
      },
      {
        table: 'CAUHINH',
        action: 'create',
        data: { IDCauHinh: 'CH01', IDSP: 'SP01', IDNguyenLieu: 'NVL01' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 403, cashier: 403, kitchen: 403 },
      },
      {
        table: 'NHAPXUATKHO',
        action: 'create',
        data: { IDGiaoDich: 'GD01', LoaiGiaoDich: 'Nhập kho' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 200, cashier: 403, kitchen: 403 },
      },
      {
        table: 'DSBAN',
        action: 'create',
        data: { IDBAN: 'BAN99', 'Tên bàn': 'Bàn 99' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 403, cashier: 403, kitchen: 403 },
      },
      {
        table: 'DSBAN',
        action: 'update',
        data: { IDBAN: 'BAN01', 'Trạng thái': 'Đang sử dụng' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 200, cashier: 200, kitchen: 200 },
      },
      {
        table: 'KHACHHANG',
        action: 'create',
        data: { IDKHACHHANG: 'KH99', 'Tên khách hàng': 'Khách Mới' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 200, cashier: 200, kitchen: 200 },
      },
      {
        table: 'KHACHHANG',
        action: 'delete',
        data: { IDKHACHHANG: 'KH99' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 403, cashier: 403, kitchen: 403 },
      },
      {
        table: 'HOADON',
        action: 'update',
        data: { IDHOADON: 'INV01', 'Trạng thái': 'Đã thanh toán' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 200, cashier: 200, kitchen: 200 },
      },
      {
        table: 'HOADON',
        action: 'update',
        data: { IDHOADON: 'INV01', 'Trạng thái': 'Đã hủy' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 403, cashier: 403, kitchen: 403 },
      },
      {
        table: 'HOADON',
        action: 'delete',
        data: { IDHOADON: 'INV01', forceHardDelete: true },
        expected: { anon: 401, admin: 200, manager: 403, warehouse: 403, cashier: 403, kitchen: 403 },
      },
      {
        table: 'HOADONDETAIL',
        action: 'delete',
        data: { IDHOADONDETAIL: 'HD1_1' },
        expected: { anon: 401, admin: 200, manager: 200, warehouse: 403, cashier: 403, kitchen: 403 },
      },
    ];

    for (const c of cases) {
      for (const actor of Object.keys(ACTORS) as ActorKey[]) {
        setActor(actor);
        const res = await dbPOST(
          new NextRequest('http://localhost/api/db', {
            method: 'POST',
            body: JSON.stringify({ table: c.table, action: c.action, data: c.data }),
          })
        );
        expect(res.status, `${c.table} ${c.action} as ${actor}`).toBe(c.expected[actor]);
      }
    }
  });

  it('Ma trận quyền API nghiệp vụ: create-user (Admin), clear-stale & print PUT (Admin/Quản lý), AI Kho (Admin/Quản lý/Thủ kho)', async () => {
    const expectedCreateUser: Record<ActorKey, number> = {
      anon: 401,
      admin: 400, // qua được auth & RBAC, dừng ở validation body trống
      manager: 403,
      warehouse: 403,
      cashier: 403,
      kitchen: 403,
    };
    const expectedManagerApis: Record<ActorKey, number> = {
      anon: 401,
      admin: 200,
      manager: 200,
      warehouse: 403,
      cashier: 403,
      kitchen: 403,
    };
    const expectedProductAi: Record<ActorKey, number> = {
      anon: 401,
      admin: 500, // qua được auth & RBAC tới check GEMINI_API_KEY
      manager: 500,
      warehouse: 403,
      cashier: 403,
      kitchen: 403,
    };
    const expectedInventoryAi: Record<ActorKey, number> = {
      anon: 401,
      admin: 500, // qua được auth & RBAC tới check GEMINI_API_KEY
      manager: 500,
      warehouse: 500,
      cashier: 403,
      kitchen: 403,
    };

    for (const actor of Object.keys(ACTORS) as ActorKey[]) {
      setActor(actor);

      const resCreate = await createUserPOST(
        new NextRequest('http://localhost/api/auth/create-user', {
          method: 'POST',
          body: JSON.stringify({}),
        })
      );
      expect(resCreate.status, `create-user as ${actor}`).toBe(expectedCreateUser[actor]);

      const resPrintPut = await printPUT(
        new NextRequest('http://localhost/api/print/dispatch', {
          method: 'PUT',
          body: JSON.stringify({ receiptPrinterName: 'XP-80C' }),
        })
      );
      expect(resPrintPut.status, `PUT /api/print/dispatch as ${actor}`).toBe(expectedManagerApis[actor]);

      let clearStatus = 0;
      await kitchenClearStaleHandler(
        { method: 'POST', headers: { cookie: actor === 'anon' ? '' : 'authToken=1' } } as any,
        {
          setHeader: vi.fn(),
          status: (code: number) => {
            clearStatus = code;
            return { json: vi.fn(), end: vi.fn() };
          },
        } as any
      );
      expect(clearStatus, `clear-stale as ${actor}`).toBe(expectedManagerApis[actor]);

      const resProdAi = await productCreatorPOST(
        new NextRequest('http://localhost/api/ai/product-creator', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Trà sữa' }),
        })
      );
      expect(resProdAi.status, `product-creator as ${actor}`).toBe(expectedProductAi[actor]);

      const resInvAi = await inventoryHelperPOST(
        new NextRequest('http://localhost/api/ai/inventory-helper', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Nhập kho' }),
        })
      );
      expect(resInvAi.status, `inventory-helper as ${actor}`).toBe(expectedInventoryAi[actor]);
    }
  });

  it('Luồng Quên mật khẩu (ẩn danh không cookie): POST /api/auth/forgot-password hoạt động không bị B0 chặn', async () => {
    setActor('anon');
    const res = await forgotPasswordPOST(
      new NextRequest('http://localhost/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          action: 'send_otp',
          method: 'email',
          contact: 'thungan@h2.com',
          username: 'thungan',
        }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });
});
