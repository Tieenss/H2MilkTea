import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockGetAuthenticatedStaff,
  mockGetStaffRole,
  mockCreateAdminSupabaseClient,
  mockSupabaseFrom,
  mockSupabaseAuthAdmin,
} = vi.hoisted(() => ({
  mockGetAuthenticatedStaff: vi.fn(),
  mockGetStaffRole: vi.fn(),
  mockCreateAdminSupabaseClient: vi.fn(),
  mockSupabaseFrom: vi.fn(),
  mockSupabaseAuthAdmin: {
    createUser: vi.fn(),
    listUsers: vi.fn(),
    updateUserById: vi.fn(),
  },
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: mockGetAuthenticatedStaff,
  getStaffRole: mockGetStaffRole,
  createAdminSupabaseClient: mockCreateAdminSupabaseClient,
}));

vi.mock('@/lib/supabase/passwordSync', () => ({
  syncPasswordToSupabaseAuth: vi.fn(async () => ({})),
  memoryOtpStore: new Map(),
}));

import { POST as createUserPOST } from '@/app/api/auth/create-user/route';
import { GET as dbGET, POST as dbPOST } from '@/app/api/db/route';
import { GET as printGET, PUT as printPUT } from '@/app/api/print/dispatch/route';
import { POST as changePasswordPOST } from '@/app/api/auth/change-password/route';
import { POST as productCreatorPOST } from '@/app/api/ai/product-creator/route';
import { POST as inventoryHelperPOST } from '@/app/api/ai/inventory-helper/route';
import { resetRateLimiter } from '@/lib/security/apiGuards';
import { GET as imageProxyGET } from '@/app/api/image-proxy/route';
import { GET as ordersGET } from '@/app/api/orders/route';
import kitchenClearStaleHandler from '@/pages/api/kitchen/clear-stale';
import sepayWebhookHandler, {
  resetProcessedSePayTransactions,
} from '@/pages/api/payment/sepay-webhook';

function createDbChain(rows: any[] = []) {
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

function makePagesRes() {
  const state = { statusCode: 0, body: null as any };
  const res: any = {
    setHeader: vi.fn(),
    status: vi.fn((code: number) => {
      state.statusCode = code;
      return {
        json: (data: any) => {
          state.body = data;
        },
        end: (data?: any) => {
          state.body = data;
        },
      };
    }),
  };
  return { res, state };
}

describe('B0 Security Hotfix — Auth (401), RBAC (403), Rate Limit (429), Fail-closed & SSRF', () => {
  const originalFetch = global.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalSepayKey = process.env.SEPAY_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiter();
    resetProcessedSePayTransactions();
    delete process.env.GEMINI_API_KEY;
    delete process.env.SEPAY_API_KEY;

    mockSupabaseFrom.mockImplementation(() => createDbChain([]));
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: mockSupabaseFrom,
      auth: { admin: mockSupabaseAuthAdmin },
      channel: vi.fn(() => ({ send: vi.fn(async () => ({})) })),
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalGeminiKey !== undefined) process.env.GEMINI_API_KEY = originalGeminiKey;
    else delete process.env.GEMINI_API_KEY;
    if (originalSepayKey !== undefined) process.env.SEPAY_API_KEY = originalSepayKey;
    else delete process.env.SEPAY_API_KEY;
  });

  describe('1. Chặn hoàn toàn request chưa đăng nhập (401)', () => {
    beforeEach(() => {
      mockGetAuthenticatedStaff.mockResolvedValue(null);
    });

    it('trả về 401 cho các endpoint quản trị, dữ liệu, mật khẩu, bếp, in và AI khi chưa đăng nhập', async () => {
      const resCreateUser = await createUserPOST(
        new NextRequest('http://localhost/api/auth/create-user', {
          method: 'POST',
          body: JSON.stringify({ username: 'hacker', password: 'password123', 'Phân quyền': 'Admin' }),
        })
      );
      expect(resCreateUser.status).toBe(401);

      const resDbGet = await dbGET(new NextRequest('http://localhost/api/db?table=HOADON'));
      expect(resDbGet.status).toBe(401);

      const resDbPost = await dbPOST(
        new NextRequest('http://localhost/api/db', {
          method: 'POST',
          body: JSON.stringify({ table: 'HOADON', action: 'create', data: { IDHOADON: 'INV1' } }),
        })
      );
      expect(resDbPost.status).toBe(401);

      const resPrintGet = await printGET(new NextRequest('http://localhost/api/print/dispatch'));
      expect(resPrintGet.status).toBe(401);

      const resPrintClaim = await printGET(new NextRequest('http://localhost/api/print/dispatch?claim=1'));
      expect(resPrintClaim.status).toBe(401);

      const resPrintPut = await printPUT(
        new NextRequest('http://localhost/api/print/dispatch', {
          method: 'PUT',
          body: JSON.stringify({ receiptPrinterName: 'XP-80C' }),
        })
      );
      expect(resPrintPut.status).toBe(401);

      const resChangePass = await changePasswordPOST(
        new NextRequest('http://localhost/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            username: 'admin',
            currentPassword: '123',
            newPassword: 'NewPassword123',
            confirmPassword: 'NewPassword123',
          }),
        })
      );
      expect(resChangePass.status).toBe(401);

      const { res: resClearStale, state: clearState } = makePagesRes();
      await kitchenClearStaleHandler({ method: 'POST', headers: {} } as any, resClearStale);
      expect(clearState.statusCode).toBe(401);

      const resProductAi = await productCreatorPOST(
        new NextRequest('http://localhost/api/ai/product-creator', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Trà sữa' }),
        })
      );
      expect(resProductAi.status).toBe(401);

      const resInvAi = await inventoryHelperPOST(
        new NextRequest('http://localhost/api/ai/inventory-helper', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Nhập 5kg đường' }),
        })
      );
      expect(resInvAi.status).toBe(401);
    });
  });

  describe('2. Phân quyền RBAC theo vai trò (403)', () => {
    it('create-user: từ chối cả Quản lý lẫn Nhân viên thường (403), chỉ cho phép Admin', async () => {
      mockGetAuthenticatedStaff.mockResolvedValue({
        id: 'mgr-1',
        email: 'quanly@h2.com',
        user_metadata: { username: 'quanly', role: 'Quản lý' },
      });
      mockGetStaffRole.mockResolvedValue({ role: 'Quản lý', isAdmin: false });

      const resMgr = await createUserPOST(
        new NextRequest('http://localhost/api/auth/create-user', {
          method: 'POST',
          body: JSON.stringify({ username: 'newstaff', password: 'password123' }),
        })
      );
      expect(resMgr.status).toBe(403);

      mockGetStaffRole.mockResolvedValue({ role: 'Nhân viên', isAdmin: false });
      const resStaff = await createUserPOST(
        new NextRequest('http://localhost/api/auth/create-user', {
          method: 'POST',
          body: JSON.stringify({ username: 'newstaff', password: 'password123' }),
        })
      );
      expect(resStaff.status).toBe(403);
    });

    it('GET /api/db?table=DSNV: nhân viên thường chỉ nhận được đúng hồ sơ của mình và bị ẩn password', async () => {
      mockGetAuthenticatedStaff.mockResolvedValue({
        id: 'u-staff',
        email: 'thungan@h2.com',
        user_metadata: { username: 'thungan', role: 'Thu ngân' },
      });
      mockGetStaffRole.mockResolvedValue({ role: 'Thu ngân', isAdmin: false });
      mockSupabaseFrom.mockReturnValue(
        createDbChain([
          { username: 'admin', password: 'secret-admin', Email: 'admin@h2.com', 'Phân quyền': 'Admin' },
          { username: 'thungan', password: 'secret-staff', Email: 'thungan@h2.com', 'Phân quyền': 'Thu ngân' },
        ])
      );

      const res = await dbGET(new NextRequest('http://localhost/api/db?table=DSNV'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data).toHaveLength(1);
      expect(json.data[0].username).toBe('thungan');
      expect(json.data[0].password).toBeUndefined();
    });

    it('POST /api/db: chặn nhân viên thường hủy hóa đơn bằng update và sửa bảng thực đơn/kho', async () => {
      mockGetAuthenticatedStaff.mockResolvedValue({
        id: 'u-cashier',
        email: 'thungan@h2.com',
        user_metadata: { username: 'thungan', role: 'Thu ngân' },
      });
      mockGetStaffRole.mockResolvedValue({ role: 'Thu ngân', isAdmin: false });

      const resCancelViaUpdate = await dbPOST(
        new NextRequest('http://localhost/api/db', {
          method: 'POST',
          body: JSON.stringify({
            table: 'HOADON',
            action: 'update',
            data: { IDHOADON: 'INV_1', 'Trạng thái': 'Đã hủy' },
          }),
        })
      );
      expect(resCancelViaUpdate.status).toBe(403);

      const resMenuEdit = await dbPOST(
        new NextRequest('http://localhost/api/db', {
          method: 'POST',
          body: JSON.stringify({
            table: 'DMHH',
            action: 'update',
            data: { IDSP: 'SP01', 'Đơn giá': 1000 },
          }),
        })
      );
      expect(resMenuEdit.status).toBe(403);

      const resInvWrite = await dbPOST(
        new NextRequest('http://localhost/api/db', {
          method: 'POST',
          body: JSON.stringify({
            table: 'NHAPXUATKHO',
            action: 'create',
            data: { IDGiaoDich: 'GD01', LoaiGiaoDich: 'Xuất kho' },
          }),
        })
      );
      expect(resInvWrite.status).toBe(403);

      const resTableCreate = await dbPOST(
        new NextRequest('http://localhost/api/db', {
          method: 'POST',
          body: JSON.stringify({
            table: 'DSBAN',
            action: 'create',
            data: { IDBAN: 'BAN99', 'Tên bàn': 'Bàn 99' },
          }),
        })
      );
      expect(resTableCreate.status).toBe(403);

      // Cho phép Thủ kho thao tác NHAPXUATKHO
      mockGetStaffRole.mockResolvedValue({ role: 'Thủ kho', isAdmin: false });
      const resWarehouseStaff = await dbPOST(
        new NextRequest('http://localhost/api/db', {
          method: 'POST',
          body: JSON.stringify({
            table: 'NHAPXUATKHO',
            action: 'create',
            data: { IDGiaoDich: 'GD02', LoaiGiaoDich: 'Nhập kho' },
          }),
        })
      );
      expect(resWarehouseStaff.status).toBe(200);
    });

    it('chặn nhân viên thường ở PUT /api/print/dispatch, change-password người khác, clear-stale, AI tạo món và AI kho', async () => {
      mockGetAuthenticatedStaff.mockResolvedValue({
        id: 'u-cashier',
        email: 'thungan@h2.com',
        user_metadata: { username: 'thungan', role: 'Thu ngân' },
      });
      mockGetStaffRole.mockResolvedValue({ role: 'Thu ngân', isAdmin: false });

      const resPrintPut = await printPUT(
        new NextRequest('http://localhost/api/print/dispatch', {
          method: 'PUT',
          body: JSON.stringify({ receiptPrinterName: 'XP-80C' }),
        })
      );
      expect(resPrintPut.status).toBe(403);

      const resOtherPass = await changePasswordPOST(
        new NextRequest('http://localhost/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            username: 'admin',
            currentPassword: '123',
            newPassword: 'NewPassword123',
            confirmPassword: 'NewPassword123',
          }),
        })
      );
      expect(resOtherPass.status).toBe(403);

      const { res: resClearStale, state: clearState } = makePagesRes();
      await kitchenClearStaleHandler(
        { method: 'POST', headers: { cookie: 'authToken=1' } } as any,
        resClearStale
      );
      expect(clearState.statusCode).toBe(403);

      const resProductAi = await productCreatorPOST(
        new NextRequest('http://localhost/api/ai/product-creator', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Trà sữa' }),
        })
      );
      expect(resProductAi.status).toBe(403);

      const resInvAi = await inventoryHelperPOST(
        new NextRequest('http://localhost/api/ai/inventory-helper', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Nhập đường' }),
        })
      );
      expect(resInvAi.status).toBe(403);
    });
  });

  describe('3. Giới hạn tần suất Rate Limit (429)', () => {
    it('giới hạn change-password ở 5 lần / cửa sổ (lần thứ 6 trả 429)', async () => {
      mockGetAuthenticatedStaff.mockResolvedValue({
        id: 'u-1',
        email: 'thungan@h2.com',
        user_metadata: { username: 'thungan', role: 'Thu ngân' },
      });
      mockGetStaffRole.mockResolvedValue({ role: 'Thu ngân', isAdmin: false });
      mockSupabaseFrom.mockReturnValue(
        createDbChain([{ username: 'thungan', password: 'CorrectOldPassword', Email: 'thungan@h2.com' }])
      );

      for (let i = 0; i < 5; i++) {
        const res = await changePasswordPOST(
          new NextRequest('http://localhost/api/auth/change-password', {
            method: 'POST',
            headers: { 'x-forwarded-for': '10.0.0.1' },
            body: JSON.stringify({
              username: 'thungan',
              currentPassword: 'WrongPassword',
              newPassword: 'NewPassword123',
              confirmPassword: 'NewPassword123',
            }),
          })
        );
        expect(res.status).toBe(401);
      }

      const resBlocked = await changePasswordPOST(
        new NextRequest('http://localhost/api/auth/change-password', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.0.1' },
          body: JSON.stringify({
            username: 'thungan',
            currentPassword: 'WrongPassword',
            newPassword: 'NewPassword123',
            confirmPassword: 'NewPassword123',
          }),
        })
      );
      expect(resBlocked.status).toBe(429);
      expect(resBlocked.headers.get('Retry-After')).toBeTruthy();
    });

    it('giới hạn tần suất AI product-creator và inventory-helper (lần thứ 11 trả 429)', async () => {
      mockGetAuthenticatedStaff.mockResolvedValue({
        id: 'admin-rl',
        email: 'admin@h2.com',
        user_metadata: { username: 'admin', role: 'Admin' },
      });
      mockGetStaffRole.mockResolvedValue({ role: 'Admin', isAdmin: true });

      for (let i = 0; i < 10; i++) {
        const r1 = await productCreatorPOST(
          new NextRequest('http://localhost/api/ai/product-creator', {
            method: 'POST',
            body: JSON.stringify({ mode: 'prompt', prompt: 'Trà đào' }),
          })
        );
        expect(r1.status).toBe(500); // Vượt qua auth & rate-limit tới bước check GEMINI_API_KEY

        const r2 = await inventoryHelperPOST(
          new NextRequest('http://localhost/api/ai/inventory-helper', {
            method: 'POST',
            body: JSON.stringify({ mode: 'prompt', prompt: 'Nhập 2kg trà' }),
          })
        );
        expect(r2.status).toBe(500);
      }

      const r1Blocked = await productCreatorPOST(
        new NextRequest('http://localhost/api/ai/product-creator', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Trà đào' }),
        })
      );
      expect(r1Blocked.status).toBe(429);

      const r2Blocked = await inventoryHelperPOST(
        new NextRequest('http://localhost/api/ai/inventory-helper', {
          method: 'POST',
          body: JSON.stringify({ mode: 'prompt', prompt: 'Nhập 2kg trà' }),
        })
      );
      expect(r2Blocked.status).toBe(429);
    });
  });

  describe('4. SePay Webhook Fail-closed & lọc unpaid', () => {
    it('trả về 503 khi thiếu SEPAY_API_KEY và chỉ cập nhật pos_orders có payment_status=unpaid', async () => {
      const { res: resMissingKey, state: s1 } = makePagesRes();
      await sepayWebhookHandler(
        { method: 'POST', headers: {}, body: { id: 55501 } } as any,
        resMissingKey
      );
      expect(s1.statusCode).toBe(503);

      process.env.SEPAY_API_KEY = 'secret-sepay-key';
      const eqCalls: Array<[string, unknown]> = [];
      const chain: any = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        limit: vi.fn(async () => ({ data: [], error: null })),
        update: vi.fn(() => chain),
        delete: vi.fn(() => chain),
        eq: vi.fn((col: string, val: unknown) => {
          eqCalls.push([col, val]);
          return chain;
        }),
      };
      mockCreateAdminSupabaseClient.mockReturnValue({
        from: vi.fn(() => chain),
        channel: vi.fn(() => ({ send: vi.fn(async () => ({})) })),
      });

      const { res: resValid, state: s2 } = makePagesRes();
      await sepayWebhookHandler(
        {
          method: 'POST',
          headers: { authorization: 'Apikey secret-sepay-key' },
          body: {
            id: 55502,
            content: 'H2 BAN05',
            transferType: 'in',
            transferAmount: 45000,
          },
        } as any,
        resValid
      );
      expect(s2.statusCode).toBe(200);
      expect(eqCalls).toContainEqual(['table_id', 'BAN05']);
      expect(eqCalls).toContainEqual(['payment_status', 'unpaid']);
    });

    it('trả 401 an toàn khi Authorization header khác độ dài SEPAY_API_KEY (không ném RangeError từ timingSafeEqual)', async () => {
      process.env.SEPAY_API_KEY = 'secret-sepay-key';

      const { res: rShort, state: sShort } = makePagesRes();
      await sepayWebhookHandler(
        { method: 'POST', headers: { authorization: 'Apikey x' }, body: { id: 55503 } } as any,
        rShort
      );
      expect(sShort.statusCode).toBe(401);

      const { res: rLong, state: sLong } = makePagesRes();
      await sepayWebhookHandler(
        {
          method: 'POST',
          headers: { authorization: 'Apikey secret-sepay-key-extra-longer-string' },
          body: { id: 55504 },
        } as any,
        rLong
      );
      expect(sLong.statusCode).toBe(401);
    });
  });

  describe('5. Image Proxy SSRF, DMHH Host Allowlist, MIME type & Size Limit', () => {
    it('chặn thiếu URL (400), domain ngoài allowlist / placeholder / HTTP (403) và redirect (403)', async () => {
      const rMissing = await imageProxyGET(new NextRequest('http://localhost/api/image-proxy'));
      expect(rMissing.status).toBe(400);

      const rHttp = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=http://images.unsplash.com/photo-1')
      );
      expect(rHttp.status).toBe(403);

      const rEvil = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=https://127.0.0.1/secret')
      );
      expect(rEvil.status).toBe(403);

      const rPlaceholder = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=https://placeholder.com/150')
      );
      expect(rPlaceholder.status).toBe(403);

      global.fetch = vi.fn().mockResolvedValue({
        status: 302,
        ok: false,
        headers: new Headers(),
      }) as unknown as typeof fetch;

      const rRedirect = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=https://images.unsplash.com/photo-redirect')
      );
      expect(rRedirect.status).toBe(403);
    });

    it('cho phép các host ảnh thật của DMHH (res.cloudinary.com) và vẫn chặn SVG/quá 5MB', async () => {
      const validBytes = new Uint8Array([1, 2, 3, 4]);
      global.fetch = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'image/png' }),
        arrayBuffer: async () => validBytes.buffer,
      }) as unknown as typeof fetch;

      const rCloudinary = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=https://res.cloudinary.com/demo/image/upload/sample.png')
      );
      expect(rCloudinary.status).toBe(200);
      expect(rCloudinary.headers.get('X-Content-Type-Options')).toBe('nosniff');
    });

    it('chặn SVG / HTML (415) và file vượt quá 5MB (413), cho phép JPEG hợp lệ (200)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'image/svg+xml' }),
        arrayBuffer: async () => new ArrayBuffer(16),
      }) as unknown as typeof fetch;

      const rSvg = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=https://images.unsplash.com/photo-svg')
      );
      expect(rSvg.status).toBe(415);

      global.fetch = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        headers: new Headers({
          'content-type': 'image/jpeg',
          'content-length': String(6 * 1024 * 1024),
        }),
        arrayBuffer: async () => new ArrayBuffer(16),
      }) as unknown as typeof fetch;

      const rTooBigHeader = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=https://images.unsplash.com/photo-big')
      );
      expect(rTooBigHeader.status).toBe(413);

      const validBytes = new Uint8Array([1, 2, 3, 4]);
      global.fetch = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'image/jpeg; charset=utf-8' }),
        arrayBuffer: async () => validBytes.buffer,
      }) as unknown as typeof fetch;

      const rValid = await imageProxyGET(
        new NextRequest('http://localhost/api/image-proxy?url=https://images.unsplash.com/photo-ok')
      );
      expect(rValid.status).toBe(200);
      expect(rValid.headers.get('Content-Type')).toBe('image/jpeg');
      expect(rValid.headers.get('X-Content-Type-Options')).toBe('nosniff');
    });
  });

  describe('6. Hồi quy luồng Khách QR ẩn danh (không cookie)', () => {
    it('khách ẩn danh vẫn lấy được thực đơn qua GET /api/orders?catalog=1 (200) trong khi GET /api/db?table=DMHH bị chặn (401)', async () => {
      mockGetAuthenticatedStaff.mockResolvedValue(null);
      mockSupabaseFrom.mockReturnValue(
        createDbChain([
          {
            IDSP: 'SP01',
            'Tên sản phẩm': 'Trà sữa truyền thống',
            'Đơn giá': 28000,
            'Loại sản phẩm': 'Trà sữa',
            'Trạng thái': 'Hoạt động',
            'Hình ảnh': 'https://res.cloudinary.com/demo/image/upload/ts.png',
          },
        ])
      );

      const resCatalog = await ordersGET(
        new NextRequest('http://localhost/api/orders?catalog=1')
      );
      expect(resCatalog.status).toBe(200);
      const catalogJson = await resCatalog.json();
      expect(catalogJson.success).toBe(true);
      expect(Array.isArray(catalogJson.products)).toBe(true);
      expect(catalogJson.products.length).toBeGreaterThan(0);

      const resDbBlocked = await dbGET(
        new NextRequest('http://localhost/api/db?table=DMHH')
      );
      expect(resDbBlocked.status).toBe(401);
    });
  });
});
