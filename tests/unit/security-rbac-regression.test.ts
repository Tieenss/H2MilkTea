import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockSsrGetUser,
  mockCreateAdminClient,
  mockSignInWithPassword,
} = vi.hoisted(() => ({
  mockSsrGetUser: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockSignInWithPassword: vi.fn(),
}));

vi.mock('@supabase/ssr', () => ({
  createBrowserClient: vi.fn(() => ({})),
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockSsrGetUser,
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        or: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        })),
      })),
    })),
  })),
}));

vi.mock('@supabase/supabase-js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@supabase/supabase-js')>();
  return {
    ...actual,
    createClient: vi.fn(() => ({
      auth: {
        signInWithPassword: mockSignInWithPassword,
      },
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          or: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        })),
      })),
    })),
  };
});

import { getAuthenticatedStaff, createAdminSupabaseClient } from '@/lib/supabase/server';
import { middleware } from '@/middleware';
import { VALID_UI_ROUTES, canAccessUiRoute } from '@/lib/auth/rbac';
import { GET as dbGET, POST as dbPOST } from '@/app/api/db/route';
import { GET as meGET } from '@/app/api/auth/me/route';
import { GET as sessionGET, POST as sessionPOST, DELETE as sessionDELETE } from '@/app/api/auth/session/route';
import { POST as registerPOST } from '@/app/api/auth/register/route';
import { POST as createUserPOST } from '@/app/api/auth/create-user/route';
import { POST as forgotPasswordPOST } from '@/app/api/auth/forgot-password/route';
import { POST as changePasswordPOST } from '@/app/api/auth/change-password/route';
import { POST as dbManagePOST } from '@/app/api/db/manage/route';
import { POST as backupRestorePOST } from '@/app/api/backup/restore/route';
import { POST as decisionPOST } from '@/app/api/pos/orders/decision/route';
import { POST as checkoutPOST } from '@/app/api/pos/checkout/route';
import { POST as ordersPOST } from '@/app/api/orders/route';
import sepayWebhookHandler from '@/pages/api/payment/sepay-webhook';
import { generateTableQrToken } from '@/lib/qr/token';
import { memoryOtpStore } from '@/lib/supabase/passwordSync';

function buildMockAdminSupabase(overrides: {
  dsnvRows?: any[];
  dsbanRows?: any[];
  dmhhRows?: any[];
  khachhangRows?: any[];
  hoadonRows?: any[];
  posOrdersRows?: any[];
  authUsers?: any[];
  onPosOrdersUpdate?: (payload: any, filters: Record<string, any>) => void;
  onHoadonInsert?: (payload: any) => void;
  onHoadonUpdate?: (payload: any) => void;
  onDsnvInsert?: (payload: any) => void;
} = {}) {
  const otpMap = new Map<string, any>();
  const sepayTxMap = new Map<string, any>();
  const dsnvRows = overrides.dsnvRows || [
    { username: 'admin', 'Họ và Tên': 'Admin', 'Phân quyền': 'Admin', 'Quyền View': '', Email: 'admin@h2.com' },
    { username: 'thungan01', 'Họ và Tên': 'Thu Ngân 01', 'Phân quyền': 'Nhân viên', 'Quyền View': 'POS Bán hàng, Đơn hàng, Bàn', Email: 'thungan01@h2.com', 'Số điện thoại': '0911111111' },
    { username: 'phache01', 'Họ và Tên': 'Pha Chế 01', 'Phân quyền': 'Nhân viên', 'Quyền View': 'Màn hình Bếp / Pha chế', Email: 'phache01@h2.com' },
  ];

  const makeTableHandler = (table: string): any => {
    const filters: Record<string, any> = {};
    const chain: any = {
      select: vi.fn((cols?: string) => chain),
      or: vi.fn((expr: string) => {
        filters.or = expr;
        return chain;
      }),
      eq: vi.fn((col: string, val: any) => {
        filters[col] = val;
        return chain;
      }),
      ilike: vi.fn((col: string, val: any) => {
        filters[col] = val;
        return chain;
      }),
      neq: vi.fn(() => chain),
      not: vi.fn(() => chain),
      in: vi.fn(async () => ({ error: null })),
      limit: vi.fn(async () => {
        if (table === 'HOADON') return { data: overrides.hoadonRows || [], error: null };
        return { data: [], error: null };
      }),
      maybeSingle: vi.fn(async () => {
        if (table === 'DSNV') {
          const orStr = String(filters.or || '').toLowerCase();
          const eqUser = String(filters.username || '').toLowerCase();
          const match = dsnvRows.find((r) => {
            const u = String(r.username || '').toLowerCase();
            const e = String(r.Email || '').toLowerCase();
            if (eqUser && u === eqUser) return true;
            return (orStr && (orStr.includes(`username.ilike.${u}`) || orStr.includes(`email.ilike.${e}`)));
          });
          return { data: match || null, error: null };
        }
        if (table === 'auth_otp_codes') {
          return { data: otpMap.get(String(filters.username || '').toLowerCase()) || null, error: null };
        }
        if (table === 'sepay_processed_transactions') {
          return { data: sepayTxMap.get(String(filters.tx_id || '')) || null, error: null };
        }
        return { data: null, error: null };
      }),
      single: vi.fn(async () => {
        if (table === 'pos_orders') {
          const match = (overrides.posOrdersRows || [])[0] || null;
          return { data: match, error: match ? null : { message: 'Not found' } };
        }
        return { data: { id: 'ord-1', tracking_token: 'tok-1', order_status: 'awaiting_confirmation' }, error: null };
      }),
      insert: vi.fn((payload: any) => {
        if (table === 'HOADON') overrides.onHoadonInsert?.(payload);
        if (table === 'DSNV') overrides.onDsnvInsert?.(payload);
        if (table === 'sepay_processed_transactions') {
          sepayTxMap.set(String(payload.tx_id), payload);
        }
        return {
          select: vi.fn(() => ({
            single: vi.fn(async () => ({
              data: { id: 'ord-1', tracking_token: 'tok-1', order_status: 'awaiting_confirmation' },
              error: null,
            })),
            maybeSingle: vi.fn(async () => ({ data: payload, error: null })),
          })),
          then: (resolve: any) => resolve({ data: [payload], error: null }),
        };
      }),
      upsert: vi.fn((payload: any) => {
        if (table === 'auth_otp_codes') {
          otpMap.set(String(payload.username).toLowerCase(), payload);
        }
        return {
          select: vi.fn(async () => ({ data: Array.isArray(payload) ? payload : [payload], error: null })),
          then: (resolve: any) => resolve({ data: payload, error: null }),
        };
      }),
      update: vi.fn((payload: any) => {
        const updateChain: any = {
          eq: vi.fn((col: string, val: any) => {
            filters[col] = val;
            if (table === 'HOADON') overrides.onHoadonUpdate?.(payload);
            return updateChain;
          }),
          select: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: table === 'pos_orders' ? { ...(overrides.posOrdersRows?.[0] || {}), ...payload } : payload,
              error: null,
            })),
            then: (resolve: any) => resolve({ data: [payload], error: null }),
          })),
          then: (resolve: any) => {
            if (table === 'pos_orders') overrides.onPosOrdersUpdate?.(payload, { ...filters });
            resolve({ data: [payload], error: null });
          },
        };
        return updateChain;
      }),
      delete: vi.fn(() => ({
        eq: vi.fn(async (_col: string, val: any) => {
          if (table === 'auth_otp_codes') otpMap.delete(String(val).toLowerCase());
          return { error: null };
        }),
        not: vi.fn(() => ({ neq: vi.fn(async () => ({ error: null })), then: (resolve: any) => resolve({ error: null }) })),
      })),
      then: (resolve: any) => {
        if (table === 'DSNV') return resolve({ data: dsnvRows, error: null });
        if (table === 'DSBAN') return resolve({ data: overrides.dsbanRows || [], error: null });
        if (table === 'DMHH') return resolve({ data: overrides.dmhhRows || [], error: null });
        if (table === 'KHACHHANG') return resolve({ data: overrides.khachhangRows || [], error: null });
        if (table === 'HOADON') return resolve({ data: overrides.hoadonRows || [], error: null });
        if (table === 'pos_orders') return resolve({ data: overrides.posOrdersRows || [], error: null });
        return resolve({ data: [], error: null });
      },
    };
    return chain;
  };

  return {
    rpc: vi.fn(async () => ({ data: null, error: { message: 'rpc disabled' } })),
    from: vi.fn((table: string) => makeTableHandler(table)),
    channel: vi.fn(() => ({
      subscribe: vi.fn((cb?: any) => {
        if (typeof cb === 'function') cb('SUBSCRIBED');
        return Promise.resolve({});
      }),
      send: vi.fn(async () => ({})),
    })),
    removeChannel: vi.fn(async () => {}),
    auth: {
      admin: {
        listUsers: vi.fn(async () => ({
          data: {
            users: overrides.authUsers || [
              { id: 'uid-admin', email: 'admin@h2.com', user_metadata: { username: 'admin', role: 'Admin' } },
              { id: 'uid-thungan', email: 'thungan01@h2.com', user_metadata: { username: 'thungan01', role: 'Nhân viên' } },
              { id: 'uid-phache', email: 'phache01@h2.com', user_metadata: { username: 'phache01', role: 'Nhân viên' } },
            ],
          },
          error: null,
        })),
        getUserById: vi.fn(async (id: string) => ({
          data: {
            user:
              (overrides.authUsers || []).find((u) => u.id === id) || {
                id,
                email: id === 'uid-admin' ? 'admin@h2.com' : 'thungan01@h2.com',
                user_metadata: { username: id === 'uid-admin' ? 'admin' : 'thungan01' },
              },
          },
          error: null,
        })),
        createUser: vi.fn(async ({ email, user_metadata }: any) => ({
          data: { user: { id: 'uid-new', email, user_metadata } },
          error: null,
        })),
        updateUserById: vi.fn(async (id: string, attrs: any) => ({
          data: { user: { id, ...attrs } },
          error: null,
        })),
        deleteUser: vi.fn(async () => ({ error: null })),
      },
    },
  };
}

describe('Đợt 1 (P0): Bộ kiểm thử hồi quy Bảo mật, Auth SSR & Phân quyền RBAC (Mục 1.1 → 1.15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoryOtpStore.clear();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
    delete process.env.STAFF_INVITE_CODE;
    delete process.env.ALLOW_PUBLIC_REGISTRATION;
    delete process.env.DATA_RESET_PIN;
    delete process.env.FEATURE_QR_TOKEN;
    process.env.SEPAY_API_KEY = 'sepay-secret-key-2026';
  });

  // 1.1 Auth SSR không tin cookie giả
  it('1.1a: getAuthenticatedStaff() từ chối hoàn toàn cookie staffUser / authToken giả khi không có phiên Supabase JWT', async () => {
    mockSsrGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const req = new NextRequest('http://localhost:3000/api/db/manage', {
      headers: {
        cookie: 'staffUser=' + encodeURIComponent(JSON.stringify({ username: 'admin', role: 'Admin' })) + '; authToken=Bearer%20fake',
      },
    });
    const staff = await getAuthenticatedStaff(req);
    expect(staff).toBeNull();
  });

  it('1.1b: getAuthenticatedStaff() chặn tài khoản có vai trò "Chờ duyệt" dù đã có JWT Supabase', async () => {
    mockSsrGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'uid-pending',
          email: 'stranger@h2.com',
          user_metadata: { username: 'stranger', role: 'Chờ duyệt', pending_approval: true },
        },
      },
      error: null,
    });
    const req = new NextRequest('http://localhost:3000/api/db', {
      headers: { cookie: 'sb-test-auth-token=valid' },
    });
    const staff = await getAuthenticatedStaff(req);
    expect(staff).toBeNull();
  });

  // 1.2 Middleware + ROLE_ROUTE_GUARD + xóa 6 route chết
  it('1.2a: Xóa sạch 6 route chết khỏi VALID_UI_ROUTES và middleware chặn user chưa đăng nhập dù gửi cookie authToken giả', async () => {
    const deadRoutes = [
      '/inventory/products',
      '/inventory/categories',
      '/inventory/customers',
      '/inventory/orders',
      '/inventory/reports',
      '/settings/store-info',
    ];
    for (const dead of deadRoutes) {
      expect(VALID_UI_ROUTES).not.toContain(dead);
    }

    mockSsrGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const req = new NextRequest('http://localhost:3000/reports/sales', {
      headers: { cookie: 'authToken=Bearer%20fake; staffUser={"username":"admin"}' },
    });
    const res = await middleware(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/login');
  });

  it('1.2b: ROLE_ROUTE_GUARD chặn Pha chế gõ trực tiếp /reports/sales, /nhanvien, /settingdata, /settings/ai, /pos', () => {
    const baristaPerms = 'Màn hình Bếp / Pha chế';
    expect(canAccessUiRoute('/kitchen', 'Nhân viên', baristaPerms, 'phache01').allowed).toBe(true);
    expect(canAccessUiRoute('/reports/sales', 'Nhân viên', baristaPerms, 'phache01').allowed).toBe(false);
    expect(canAccessUiRoute('/nhanvien', 'Nhân viên', baristaPerms, 'phache01').allowed).toBe(false);
    expect(canAccessUiRoute('/settingdata', 'Nhân viên', baristaPerms, 'phache01').allowed).toBe(false);
    expect(canAccessUiRoute('/settings/ai', 'Nhân viên', baristaPerms, 'phache01').allowed).toBe(false);
    expect(canAccessUiRoute('/pos', 'Nhân viên', baristaPerms, 'phache01').allowed).toBe(false);
  });

  it('1.2c: ROLE_ROUTE_GUARD cho phép Thu ngân vào /pos, /orders, /tables nhưng chặn /reports/*, /nhanvien, /settingdata, /settings/*', () => {
    const cashierPerms = 'POS Bán hàng, Đơn hàng, Bàn';
    expect(canAccessUiRoute('/pos', 'Nhân viên', cashierPerms, 'thungan01').allowed).toBe(true);
    expect(canAccessUiRoute('/orders', 'Nhân viên', cashierPerms, 'thungan01').allowed).toBe(true);
    expect(canAccessUiRoute('/tables', 'Nhân viên', cashierPerms, 'thungan01').allowed).toBe(true);
    expect(canAccessUiRoute('/reports/comprehensive', 'Nhân viên', cashierPerms, 'thungan01').allowed).toBe(false);
    expect(canAccessUiRoute('/nhanvien', 'Nhân viên', cashierPerms, 'thungan01').allowed).toBe(false);
    expect(canAccessUiRoute('/settingdata', 'Nhân viên', cashierPerms, 'thungan01').allowed).toBe(false);
    expect(canAccessUiRoute('/settings/features', 'Nhân viên', cashierPerms, 'thungan01').allowed).toBe(false);
  });

  it('1.2d: Middleware thực tế chặn Pha chế truy cập /reports/sales và /pos (redirect /dashboard?forbidden=1) và cho qua /kitchen', async () => {
    const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    mockSsrGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'uid-phache',
          email: 'phache01@h2.com',
          user_metadata: {
            username: 'phache01',
            role: 'Nhân viên',
            viewPermissions: 'Màn hình Bếp / Pha chế',
          },
        },
      },
      error: null,
    });

    const resSales = await middleware(new NextRequest('http://localhost:3000/reports/sales'));
    expect(resSales.status).toBe(307);
    expect(resSales.headers.get('location')).toContain('/dashboard?forbidden=1');

    const resPos = await middleware(new NextRequest('http://localhost:3000/pos'));
    expect(resPos.status).toBe(307);
    expect(resPos.headers.get('location')).toContain('/dashboard?forbidden=1');

    const resKitchen = await middleware(new NextRequest('http://localhost:3000/kitchen'));
    expect(resKitchen.status).toBe(200);

    process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;
  });

  it('1.1c: GET /api/auth/me trả 401 khi chưa đăng nhập và trả hồ sơ an toàn (không chứa password) cho nhân viên hợp lệ', async () => {
    mockSsrGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const unauthRes = await meGET(new NextRequest('http://localhost:3000/api/auth/me'));
    expect(unauthRes.status).toBe(401);

    const serverMod = await import('@/lib/supabase/server');
    const adminMock = buildMockAdminSupabase();
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);
    mockSsrGetUser.mockResolvedValueOnce({
      data: {
        user: {
          id: 'uid-thungan',
          email: 'thungan01@h2.com',
          user_metadata: { username: 'thungan01', role: 'Nhân viên' },
        },
      },
      error: null,
    });

    const okRes = await meGET(new NextRequest('http://localhost:3000/api/auth/me'));
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.user.username).toBe('thungan01');
    expect(okJson.user.password).toBeUndefined();
    vi.restoreAllMocks();
  });

  // 1.3 GET/POST /api/db
  it('1.3a: GET /api/db trả 401 khi chưa đăng nhập cho HOADON, KHACHHANG, DSNV', async () => {
    mockSsrGetUser.mockResolvedValue({ data: { user: null }, error: null });
    for (const t of ['HOADON', 'KHACHHANG', 'DSNV']) {
      const res = await dbGET(new NextRequest(`http://localhost:3000/api/db?table=${t}`));
      expect(res.status).toBe(401);
    }
  });

  it('1.3b: POST /api/db chặn nhân viên thường sửa/xóa HOADON, DMHH, CAUHINH, NGUYENLIEU, NHAPXUATKHO, KIEMKEKHO, NHACUNGCAP, DSNV (403)', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const adminMock = buildMockAdminSupabase();
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-thungan', email: 'thungan01@h2.com', user_metadata: { username: 'thungan01', role: 'Nhân viên' } } },
      error: null,
    });

    // Kiểm tra GET DSNV -> 403 & GET DMHH ẩn Giá vốn
    adminMock.from.mockImplementationOnce(() => ({
      select: vi.fn(() => ({
        or: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({
            data: { username: 'thungan01', 'Phân quyền': 'Nhân viên', 'Quyền View': 'POS Bán hàng' },
            error: null,
          })),
        })),
      })),
    }));
    const resDsnv = await dbGET(new NextRequest('http://localhost:3000/api/db?table=DSNV'));
    expect(resDsnv.status).toBe(403);

    const dmhhAdminMock = buildMockAdminSupabase({
      dmhhRows: [{ IDSP: 'SP001', 'Tên sản phẩm': 'Ép dưa hấu', 'Đơn giá': 20000, 'Giá vốn': 5000 }],
    });
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(dmhhAdminMock as any);
    const resDmhh = await dbGET(new NextRequest('http://localhost:3000/api/db?table=DMHH'));
    expect(resDmhh.status).toBe(200);
    const jsonDmhh = await resDmhh.json();
    expect(jsonDmhh.data[0]['Đơn giá']).toBe(20000);
    expect(jsonDmhh.data[0]['Giá vốn']).toBeUndefined();

    // Kiểm tra POST chặn các bảng/action nhạy cảm
    const forbiddenOps = [
      { table: 'HOADON', action: 'update', data: { IDHOADON: 'HD1', 'Tổng tiền': 0 } },
      { table: 'HOADONDETAIL', action: 'delete', data: { IDHOADONDETAIL: 'DT1' } },
      { table: 'DMHH', action: 'update', data: { IDSP: 'SP001', 'Đơn giá': 1 } },
      { table: 'CAUHINH', action: 'delete', data: { IDCauHinh: 'CFG1' } },
      { table: 'NGUYENLIEU', action: 'create', data: { IDNguyenLieu: 'NL1' } },
      { table: 'NHAPXUATKHO', action: 'delete', data: { IDGiaoDich: 'GD1' } },
      { table: 'KIEMKEKHO', action: 'update', data: { IDKiemKe: 'KK1' } },
      { table: 'NHACUNGCAP', action: 'delete', data: { IDNhaCungCap: 'NCC1' } },
      { table: 'DSNV', action: 'update', data: { username: 'thungan01', 'Phân quyền': 'Admin' } },
    ];

    for (const op of forbiddenOps) {
      const res = await dbPOST(
        new NextRequest('http://localhost:3000/api/db', {
          method: 'POST',
          body: JSON.stringify(op),
        })
      );
      expect(res.status).toBe(403);
    }
    vi.restoreAllMocks();
  });

  // 1.4 /api/auth/session
  it('1.4: /api/auth/session bắt buộc Auth 401 ở GET/POST/DELETE và chặn non-Admin liệt kê hoặc thao tác phiên người khác (403)', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const adminMock = buildMockAdminSupabase();
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);

    // Unauthenticated -> 401
    mockSsrGetUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await sessionGET(new NextRequest('http://localhost:3000/api/auth/session?action=list'))).status).toBe(401);
    expect(
      (await sessionPOST(new NextRequest('http://localhost:3000/api/auth/session', { method: 'POST', body: JSON.stringify({ username: 'admin', sessionId: 's1' }) }))).status
    ).toBe(401);
    expect(
      (await sessionDELETE(new NextRequest('http://localhost:3000/api/auth/session', { method: 'DELETE', body: JSON.stringify({ username: 'admin', revokeAll: true }) }))).status
    ).toBe(401);

    // Non-Admin -> 403 khi list hoặc đá phiên của admin
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-thungan', email: 'thungan01@h2.com', user_metadata: { username: 'thungan01', role: 'Nhân viên' } } },
      error: null,
    });
    expect((await sessionGET(new NextRequest('http://localhost:3000/api/auth/session?action=list'))).status).toBe(403);
    expect(
      (await sessionDELETE(
        new NextRequest('http://localhost:3000/api/auth/session', {
          method: 'DELETE',
          body: JSON.stringify({ username: 'admin', revokeAll: true, revokedByAdmin: true }),
        })
      )).status
    ).toBe(403);

    vi.restoreAllMocks();
  });

  // 1.5 & 1.8 create-user + register
  it('1.5 & 1.8: /api/auth/register khóa công khai khi thiếu mã mời (403), với mã mời chỉ gán "Chờ duyệt" và KHÔNG ghi plaintext DSNV.password', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const insertedDsnv: any[] = [];
    const adminMock = buildMockAdminSupabase({
      onDsnvInsert: (payload) => insertedDsnv.push(payload),
    });
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);

    // 1. Chưa cấu hình STAFF_INVITE_CODE -> khóa 403
    const resLocked = await registerPOST(
      new NextRequest('http://localhost:3000/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username: 'hacker01', password: 'Password123!', fullName: 'Hacker' }),
      })
    );
    expect(resLocked.status).toBe(403);

    // 2. Có STAFF_INVITE_CODE nhưng gửi sai mã -> 403
    process.env.STAFF_INVITE_CODE = 'H2-SECRET-2026';
    const resWrongInvite = await registerPOST(
      new NextRequest('http://localhost:3000/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username: 'hacker01', password: 'Password123!', inviteCode: 'WRONG' }),
      })
    );
    expect(resWrongInvite.status).toBe(403);

    // 3. Mã mời đúng -> chỉ gán 'Chờ duyệt' & Quyền View rỗng, không ghi password vào DSNV
    const resValidInvite = await registerPOST(
      new NextRequest('http://localhost:3000/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username: 'newstaff01', password: 'Password123!', fullName: 'New Staff', inviteCode: 'H2-SECRET-2026' }),
      })
    );
    expect(resValidInvite.status).toBe(200);
    const jsonValid = await resValidInvite.json();
    expect(jsonValid.pendingApproval).toBe(true);
    expect(jsonValid.user.role).toBe('Chờ duyệt');
    expect(insertedDsnv[0][0]['Phân quyền']).toBe('Chờ duyệt');
    expect(insertedDsnv[0][0]['Quyền View']).toBe('');
    expect(insertedDsnv[0][0].password).toBeUndefined();

    // 4. create-user: Quản lý không được tạo tài khoản Admin (403)
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-mgr', email: 'mgr@h2.com', user_metadata: { username: 'mgr', role: 'Quản lý' } } },
      error: null,
    });
    const resCreateAdminByMgr = await createUserPOST(
      new NextRequest('http://localhost:3000/api/auth/create-user', {
        method: 'POST',
        body: JSON.stringify({ username: 'rogueadmin', password: 'Password123!', 'Phân quyền': 'Admin' }),
      })
    );
    expect(resCreateAdminByMgr.status).toBe(403);

    vi.restoreAllMocks();
  });

  // 1.6 decision RBAC + bỏ gán paid ở dismiss/complete
  it('1.6: /api/pos/orders/decision chặn Pha chế (403) và nhánh dismiss/complete không gán payment_status = "paid"', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const updatedPayloads: any[] = [];
    const adminMock = buildMockAdminSupabase({
      posOrdersRows: [
        {
          id: 'qr-ord-1',
          source: 'QR_TABLE',
          table_id: 'BAN01',
          order_status: 'accepted',
          kitchen_status: 'ready',
          payment_status: 'unpaid',
          status_version: 1,
          items: [],
        },
      ],
      onPosOrdersUpdate: (payload) => updatedPayloads.push(payload),
    });
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);

    // Pha chế cố gọi decision -> 403
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-phache', email: 'phache01@h2.com', user_metadata: { username: 'phache01', role: 'Nhân viên' } } },
      error: null,
    });
    const resBarista = await decisionPOST(
      new NextRequest('http://localhost:3000/api/pos/orders/decision', {
        method: 'POST',
        body: JSON.stringify({ id: 'qr-ord-1', decision: 'dismiss' }),
      })
    );
    expect(resBarista.status).toBe(403);

    // Thu ngân gọi dismiss -> 200 nhưng KHÔNG gán payment_status = 'paid'
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-thungan', email: 'thungan01@h2.com', user_metadata: { username: 'thungan01', role: 'Nhân viên' } } },
      error: null,
    });
    const resCashier = await decisionPOST(
      new NextRequest('http://localhost:3000/api/pos/orders/decision', {
        method: 'POST',
        body: JSON.stringify({ id: 'qr-ord-1', decision: 'dismiss' }),
      })
    );
    expect(resCashier.status).toBe(200);
    const jsonCashier = await resCashier.json();
    expect(jsonCashier.order.order_status).toBe('completed');
    expect(jsonCashier.order.payment_status).toBe('unpaid');

    vi.restoreAllMocks();
  });

  // 1.7 & 1.15 db/manage + backup/restore + PIN server
  it('1.7 & 1.15: /api/db/manage và /api/backup/restore từ chối cookie giả (401), nhận diện staff.user_metadata.username, và kiểm tra DATA_RESET_PIN trên server', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const adminMock = buildMockAdminSupabase();
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);

    // 1. Cookie giả -> 401
    mockSsrGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const resForged = await dbManagePOST(
      new NextRequest('http://localhost:3000/api/db/manage', {
        method: 'POST',
        headers: { cookie: 'staffUser={"username":"admin"}' },
        body: JSON.stringify({ action: 'selective_clear', tables: ['HOADON'] }),
      })
    );
    expect(resForged.status).toBe(401);

    // 2. Admin với user_metadata.username = 'admin' (kể cả khi DSNV trống) + DATA_RESET_PIN sai -> 403, đúng -> 200
    process.env.DATA_RESET_PIN = '998877';
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-admin', email: 'admin@h2.com', user_metadata: { username: 'admin', role: 'Admin' } } },
      error: null,
    });

    const resWrongPin = await dbManagePOST(
      new NextRequest('http://localhost:3000/api/db/manage', {
        method: 'POST',
        body: JSON.stringify({ action: 'selective_clear', tables: ['HOADON'], confirmPin: '2026' }),
      })
    );
    expect(resWrongPin.status).toBe(403);

    const resRestore = await backupRestorePOST(
      new NextRequest('http://localhost:3000/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify({ data: { DSBAN: [] } }),
      })
    );
    expect(resRestore.status).toBe(200);

    // 3. UI settingdata/page.tsx không còn hiển thị chuỗi PIN cứng '2026'
    const settingDataSource = fs.readFileSync(
      path.join(process.cwd(), 'src/app/(dashboard)/settingdata/page.tsx'),
      'utf8'
    );
    expect(settingDataSource).not.toContain('2026');

    vi.restoreAllMocks();
  });

  // 1.9 & 1.10 DSNV.json sạch password + OTP limit 5 + change-password auth
  it('1.9 & 1.10: DSNV.json không lưu plaintext password; OTP khóa sau 5 lần nhập sai (429); change-password chặn 401/403', async () => {
    const dsnvJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/data/DSNV.json'), 'utf8'));
    for (const row of dsnvJson) {
      expect(row.password).toBeUndefined();
    }

    const serverMod = await import('@/lib/supabase/server');
    const adminMock = buildMockAdminSupabase();
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);

    // OTP limit 5 lần sai -> 429
    const randomIntSpy = vi.spyOn(crypto, 'randomInt').mockImplementation((() => 777888) as any);
    const sendRes = await forgotPasswordPOST(
      new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ action: 'send_otp', method: 'phone', contact: '0911111111' }),
      })
    );
    expect(sendRes.status).toBe(200);
    randomIntSpy.mockRestore();

    for (let i = 1; i <= 4; i++) {
      const r = await forgotPasswordPOST(
        new NextRequest('http://localhost:3000/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ action: 'verify_otp', username: 'thungan01', otp: '111111' }),
        })
      );
      expect(r.status).toBe(400);
    }
    const fifthTry = await forgotPasswordPOST(
      new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ action: 'verify_otp', username: 'thungan01', otp: '111111' }),
      })
    );
    expect(fifthTry.status).toBe(429);

    // change-password: 401 unauthenticated
    mockSsrGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const cpUnauth = await changePasswordPOST(
      new NextRequest('http://localhost:3000/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ username: 'admin', currentPassword: 'a', newPassword: 'newpass123', confirmPassword: 'newpass123' }),
      })
    );
    expect(cpUnauth.status).toBe(401);

    // change-password: 403 nhân viên cố đổi mật khẩu của Admin
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-thungan', email: 'thungan01@h2.com', user_metadata: { username: 'thungan01', role: 'Nhân viên' } } },
      error: null,
    });
    const cpCrossUser = await changePasswordPOST(
      new NextRequest('http://localhost:3000/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ username: 'admin', currentPassword: 'a', newPassword: 'newpass123', confirmPassword: 'newpass123' }),
      })
    );
    expect(cpCrossUser.status).toBe(403);

    vi.restoreAllMocks();
  });

  // 1.11 Migration RLS
  it('1.11: Kiểm tra tồn tại migration 202612100001_harden_rls.sql + rollback và thu hồi quyền thực thi pos_pay_order của authenticated', () => {
    const migPath = path.join(process.cwd(), 'supabase/migrations/202612100001_harden_rls.sql');
    const downPath = path.join(process.cwd(), 'supabase/rollbacks/202612100001_harden_rls.down.sql');
    expect(fs.existsSync(migPath)).toBe(true);
    expect(fs.existsSync(downPath)).toBe(true);

    const migSql = fs.readFileSync(migPath, 'utf8').toLowerCase();
    expect(migSql).toContain('create table if not exists public.auth_otp_codes');
    expect(migSql).toContain('drop policy if exists "authenticated read dsnv"');
    expect(migSql).toContain('drop policy if exists "authenticated all hoadon"');
    expect(migSql).toContain('revoke all on function public.pos_pay_order(jsonb) from public, anon, authenticated');
    expect(migSql).toContain('grant execute on function public.pos_pay_order(jsonb) to service_role');
  });

  // 1.12 Checkout Price Tampering & Discount RBAC
  it('1.12: /api/pos/checkout chặn price <= 0 & quantity <= 0 (400), ép tính lại giá từ DMHH, và chặn Thu ngân giảm giá vượt quyền (403)', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const insertedInvoices: any[] = [];
    const adminMock = buildMockAdminSupabase({
      dmhhRows: [{ IDSP: 'SP001', 'Tên sản phẩm': 'Ép dưa hấu', 'Đơn giá': 20000, 'Loại sản phẩm': 'Nước ép', 'Đơn vị tính': 'Ly' }],
      khachhangRows: [{ IDKHACHHANG: 'KH_VIP', 'Tên khách hàng': 'Khách Kim Cương', 'Loại khách hàng': 'Khách kim cương' }],
      onHoadonInsert: (payload) => insertedInvoices.push(payload),
    });
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-thungan', email: 'thungan01@h2.com', user_metadata: { username: 'thungan01', role: 'Nhân viên' } } },
      error: null,
    });

    // 1. price: 0 -> 400
    const resZeroPrice = await checkoutPOST(
      new NextRequest('http://localhost:3000/api/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: 'INV_ZERO',
          cart: [{ id: 'SP001', price: 0, quantity: 1 }],
          paymentForm: { paidAmount: 20000 },
        }),
      })
    );
    expect(resZeroPrice.status).toBe(400);

    // 2. quantity: -5 -> 400
    const resNegQty = await checkoutPOST(
      new NextRequest('http://localhost:3000/api/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: 'INV_NEG',
          cart: [{ id: 'SP001', price: 20000, quantity: -5 }],
          paymentForm: { paidAmount: 20000 },
        }),
      })
    );
    expect(resNegQty.status).toBe(400);

    // 3. Client sửa giá xuống 1.000đ nhưng server ép lại 20.000đ -> paidAmount 1.000đ bị từ chối 400
    const resTamperedLow = await checkoutPOST(
      new NextRequest('http://localhost:3000/api/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: 'INV_TAMPER_1',
          cart: [{ id: 'SP001', price: 1000, quantity: 1 }],
          paymentForm: { paidAmount: 1000, totalAmount: 1000 },
        }),
      })
    );
    expect(resTamperedLow.status).toBe(400);

    // 4. Thu ngân giảm giá tay 50% cho Khách lẻ -> 403
    const resExcessDiscount = await checkoutPOST(
      new NextRequest('http://localhost:3000/api/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: 'INV_DISC_403',
          cart: [{ id: 'SP001', price: 20000, quantity: 2 }], // 40.000đ
          paymentForm: { customer: 'Khách lẻ', discount: 20000, paidAmount: 20000 },
        }),
      })
    );
    expect(resExcessDiscount.status).toBe(403);

    // 5. Khách Kim Cương thật trong KHACHHANG được giảm 20% hợp lệ -> 200
    const resDiamondOk = await checkoutPOST(
      new NextRequest('http://localhost:3000/api/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: 'INV_DIAMOND_OK',
          cart: [{ id: 'SP001', price: 20000, quantity: 2 }], // 40.000đ, giảm 8.000đ = 32.000đ
          paymentForm: { customer: 'Khách Kim Cương', customerId: 'KH_VIP', discount: 8000, paidAmount: 32000 },
        }),
      })
    );
    expect(resDiamondOk.status).toBe(200);
    expect(insertedInvoices[0]['Tạm tính']).toBe(40000);
    expect(insertedInvoices[0]['Tổng tiền']).toBe(32000);
    expect(insertedInvoices[0]['Giảm giá']).toBe(8000);

    vi.restoreAllMocks();
  });

  // 1.13 SePay Webhook
  it('1.13: SePay Webhook từ chối 400 nếu chuyển thiếu tiền (1.000đ cho đơn 500.000đ) và lọc payment_status=unpaid khi cập nhật pos_orders', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const posUpdates: Array<{ payload: any; filters: Record<string, any> }> = [];
    const hoadonUpdates: any[] = [];
    const adminMock = buildMockAdminSupabase({
      hoadonRows: [{ IDHOADON: 'HD9999', IDBAN: 'BAN05', 'Tổng tiền': 500000, VAT: 0, 'Giảm giá': 0, 'Trạng thái': 'Chờ thanh toán' }],
      onHoadonUpdate: (p) => hoadonUpdates.push(p),
      onPosOrdersUpdate: (p, f) => posUpdates.push({ payload: p, filters: f }),
    });
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);

    // Chuyển 1.000đ cho đơn 500.000đ -> 400, không cập nhật HOADON/pos_orders
    let statusUnderpaid = 0;
    const resUnderpaid: any = {
      status: vi.fn((code: number) => {
        statusUnderpaid = code;
        return { json: vi.fn() };
      }),
    };
    await sepayWebhookHandler(
      {
        method: 'POST',
        headers: { authorization: 'Apikey sepay-secret-key-2026' },
        body: { id: 50001, gateway: 'MBBank', content: 'H2 HD9999 BAN05', transferType: 'in', transferAmount: 1000 },
      } as any,
      resUnderpaid
    );
    expect(statusUnderpaid).toBe(400);
    expect(hoadonUpdates).toHaveLength(0);
    expect(posUpdates).toHaveLength(0);

    // Chuyển đủ 500.000đ -> 200 và lọc payment_status = 'unpaid'
    let statusPaid = 0;
    const resPaid: any = {
      status: vi.fn((code: number) => {
        statusPaid = code;
        return { json: vi.fn() };
      }),
    };
    await sepayWebhookHandler(
      {
        method: 'POST',
        headers: { authorization: 'Apikey sepay-secret-key-2026' },
        body: { id: 50002, gateway: 'MBBank', content: 'H2 HD9999 BAN05', transferType: 'in', transferAmount: 500000 },
      } as any,
      resPaid
    );
    expect(statusPaid).toBe(200);
    expect(posUpdates).toHaveLength(1);
    expect(posUpdates[0].filters.payment_status).toBe('unpaid');
    expect(posUpdates[0].filters.table_id).toBe('BAN05');

    vi.restoreAllMocks();
  });

  // 1.14 QR Token HMAC Enforcement
  it('1.14: /api/orders trả 403 khi FEATURE_QR_TOKEN=true mà thiếu/sai/hết hạn HMAC qrToken, và cho qua 200 khi token hợp lệ', async () => {
    process.env.FEATURE_QR_TOKEN = 'true';
    const serverMod = await import('@/lib/supabase/server');
    const adminMock = buildMockAdminSupabase({
      dsbanRows: [{ IDBAN: 'BAN01', 'Tên bàn': 'Bàn 01', 'Trạng thái': 'Hoạt động' }],
      dmhhRows: [{ IDSP: 'SP001', 'Tên sản phẩm': 'Ép dưa hấu', 'Đơn giá': 20000, 'Loại sản phẩm': 'Nước ép', 'Đơn vị tính': 'Ly', 'Trạng thái': 'Hoạt động' }],
    });
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);

    const makeOrderReq = (qrToken?: string, idem?: string) =>
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 200) + 1}` },
        body: JSON.stringify({
          source: 'QR_TABLE',
          tableId: 'BAN01',
          ...(qrToken !== undefined ? { qrToken } : {}),
          idempotencyKey: idem || `idem-${Date.now()}-${Math.random()}`,
          items: [{ productId: 'SP001', quantity: 1 }],
        }),
      });

    // 1. Thiếu token -> 403
    expect((await ordersPOST(makeOrderReq(undefined))).status).toBe(403);
    // 2. Token giả -> 403
    expect((await ordersPOST(makeOrderReq('forged-invalid-token'))).status).toBe(403);
    // 3. Token của bàn khác -> 403
    expect((await ordersPOST(makeOrderReq(generateTableQrToken('BAN02')))).status).toBe(403);
    // 4. Token hợp lệ của đúng bàn BAN01 -> 200
    expect((await ordersPOST(makeOrderReq(generateTableQrToken('BAN01')))).status).toBe(200);

    vi.restoreAllMocks();
  });

  // 1.17 Regression từ Live QA: Pha chế có Phân quyền="Nhân viên", Chức vụ="Pha chế / Bếp", Quyền View=""
  it('1.17: Chặn 403 tài khoản Bếp có Phân quyền="Nhân viên" + Chức vụ="Pha chế / Bếp" + Quyền View="" ở orders/decision, checkout và /pos', async () => {
    const serverMod = await import('@/lib/supabase/server');
    const adminMock = buildMockAdminSupabase({
      dsnvRows: [
        {
          username: 'bep',
          'Họ và Tên': 'Nhân Viên Bếp',
          'Chức vụ': 'Pha chế / Bếp',
          'Phân quyền': 'Nhân viên',
          'Quyền View': '',
          Email: 'bep@h2.com',
        },
      ],
    });
    vi.spyOn(serverMod, 'createAdminSupabaseClient').mockReturnValue(adminMock as any);
    mockSsrGetUser.mockResolvedValue({
      data: { user: { id: 'uid-bep', email: 'bep@h2.com', user_metadata: { username: 'bep' } } },
      error: null,
    });

    // 1. POST /api/pos/orders/decision phải trả 403 ngay cả khi Quyền View rỗng
    const decRes = await decisionPOST(
      new NextRequest('http://localhost:3000/api/pos/orders/decision', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: '00000000-0000-0000-0000-000000000000', decision: 'accept' }),
      })
    );
    expect(decRes.status).toBe(403);

    // 2. POST /api/pos/checkout phải trả 403 trước cả bước check thiếu invoiceId / giỏ hàng trống
    const checkoutRes = await checkoutPOST(
      new NextRequest('http://localhost:3000/api/pos/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tableId: 'BAN01', cart: [] }),
      })
    );
    expect(checkoutRes.status).toBe(403);

    // 3. UI Guard: kể cả khi bị gán nhầm Quyền View "POS Bán hàng", Chức vụ "Pha chế / Bếp" vẫn bị chặn /pos
    expect(canAccessUiRoute('/pos', 'Nhân viên', 'POS Bán hàng', 'bep', 'Pha chế / Bếp').allowed).toBe(false);
    // 4. Khi được cấp đúng Phân quyền "Pha chế / Bếp" và Quyền View "Màn hình Bếp / Pha chế" -> vào được /kitchen, vẫn bị chặn /pos
    expect(canAccessUiRoute('/kitchen', 'Pha chế / Bếp', 'Màn hình Bếp / Pha chế', 'bep', 'Pha chế / Bếp').allowed).toBe(true);
    expect(canAccessUiRoute('/pos', 'Pha chế / Bếp', 'Màn hình Bếp / Pha chế', 'bep', 'Pha chế / Bếp').allowed).toBe(false);

    vi.restoreAllMocks();
  });
});
