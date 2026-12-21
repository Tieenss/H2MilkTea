import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { getAuthenticatedStaff, createAdminSupabaseClient, resolveStaffAccess } = vi.hoisted(() => ({
  getAuthenticatedStaff: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
  resolveStaffAccess: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff,
  createAdminSupabaseClient,
}));

vi.mock('@/lib/auth/rbac', () => ({
  resolveStaffAccess,
  isPendingOrGuestRole: (role: string) =>
    ['pending', 'guest', 'chờ duyệt', 'chưa duyệt'].includes(String(role || '').trim().toLowerCase()),
}));

import {
  autoLayoutTables,
  clampToCanvas,
  computeHybridSnap,
  rectsOverlap,
  snapToGridValue,
} from '@/lib/pos/floorPlanSnap';
import { GET, PUT } from '@/app/api/tables/floor-plan/route';

function makeGetRequest(url = 'http://localhost/api/tables/floor-plan') {
  return new NextRequest(url, { method: 'GET' });
}

function makePutRequest(body: unknown) {
  return new NextRequest('http://localhost/api/tables/floor-plan', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Floor Plan Snap Engine (floorPlanSnap.ts)', () => {
  it('clampToCanvas kẹp chặt tọa độ trong biên canvas [0..canvas - size]', () => {
    expect(clampToCanvas(-25, -10, 100, 80, 1200, 750)).toEqual({ x: 0, y: 0 });
    expect(clampToCanvas(1180, 720, 100, 80, 1200, 750)).toEqual({ x: 1100, y: 670 });
    expect(clampToCanvas(123.456, 45.678, 100, 80, 1200, 750)).toEqual({ x: 123.46, y: 45.68 });
    // Khi đối tượng lớn hơn hoặc bằng canvas
    expect(clampToCanvas(50, 50, 1300, 800, 1200, 750)).toEqual({ x: 0, y: 0 });
  });

  it('snapToGridValue làm tròn đúng theo gridSize và fallback an toàn khi gridSize <= 0', () => {
    expect(snapToGridValue(11, 20)).toBe(20);
    expect(snapToGridValue(9, 20)).toBe(0);
    expect(snapToGridValue(148, 20)).toBe(140);
    expect(snapToGridValue(35, 10)).toBe(40);
    expect(snapToGridValue(29, 0)).toBe(20);
  });

  it('rectsOverlap phát hiện chồng lấn và tôn trọng dung sai cạnh chạm nhau', () => {
    const a = { x: 100, y: 100, width: 100, height: 100 };
    const touching = { x: 200, y: 100, width: 100, height: 100 };
    const slightTouch = { x: 199, y: 100, width: 100, height: 100 };
    const overlapping = { x: 150, y: 120, width: 100, height: 100 };

    expect(rectsOverlap(a, touching, 2)).toBe(false);
    expect(rectsOverlap(a, slightTouch, 2)).toBe(false);
    expect(rectsOverlap(a, overlapping, 2)).toBe(true);
  });

  it('computeHybridSnap hít từ tính (magnetic guides) theo cạnh và tâm trong ngưỡng 8px', () => {
    const peers = [{ id: 'B01', x: 100, y: 100, width: 100, height: 100 }];

    // Gần cạnh trái (x=105, cách 5px <= 8px) và gần cạnh trên (y=104, cách 4px <= 8px)
    const res = computeHybridSnap(
      { id: 'B02', x: 105, y: 104, width: 100, height: 100 },
      peers,
      { snapToGrid: true, magneticThreshold: 8 }
    );
    expect(res.x).toBe(100);
    expect(res.y).toBe(100);
    expect(res.snappedX).toBe(true);
    expect(res.snappedY).toBe(true);
    expect(res.guides).toHaveLength(2);
    expect(res.guides.some((g) => g.orientation === 'vertical' && g.position === 100)).toBe(true);
    expect(res.guides.some((g) => g.orientation === 'horizontal' && g.position === 100)).toBe(true);
    expect(res.overlappingIds).toContain('B01');
  });

  it('computeHybridSnap hít sát cạnh phải peer không tạo chồng lấn và bỏ qua chính mình', () => {
    const peers = [
      { id: 'B01', x: 100, y: 100, width: 100, height: 100 },
      { id: 'B02', x: 205, y: 100, width: 100, height: 100 },
    ];

    const res = computeHybridSnap(
      { id: 'B02', x: 206, y: 100, width: 100, height: 100 },
      peers,
      { snapToGrid: false, magneticThreshold: 8 }
    );
    expect(res.x).toBe(200);
    expect(res.y).toBe(100);
    expect(res.snappedX).toBe(true);
    expect(res.overlappingIds).toEqual([]);
  });

  it('computeHybridSnap tôn trọng tùy chọn snapToGrid bật/tắt khi ngoài ngưỡng từ tính', () => {
    const peers = [{ id: 'B01', x: 0, y: 0, width: 80, height: 80 }];

    const withGrid = computeHybridSnap(
      { id: 'B02', x: 311, y: 209, width: 100, height: 100 },
      peers,
      { snapToGrid: true, gridSize: 20, magneticThreshold: 8 }
    );
    expect(withGrid.snappedX).toBe(false);
    expect(withGrid.snappedY).toBe(false);
    expect(withGrid.x).toBe(320);
    expect(withGrid.y).toBe(200);
    expect(withGrid.guides).toEqual([]);

    const withoutGrid = computeHybridSnap(
      { id: 'B02', x: 311, y: 209, width: 100, height: 100 },
      peers,
      { snapToGrid: false, gridSize: 20, magneticThreshold: 8 }
    );
    expect(withoutGrid.x).toBe(311);
    expect(withoutGrid.y).toBe(209);
    expect(withoutGrid.guides).toEqual([]);
  });

  it('computeHybridSnap kẹp biên canvas kể cả khi kéo vượt ra ngoài', () => {
    const res = computeHybridSnap(
      { id: 'B01', x: 1500, y: -50, width: 120, height: 80 },
      [],
      { canvasWidth: 1200, canvasHeight: 750, snapToGrid: false }
    );
    expect(res.x).toBe(1080);
    expect(res.y).toBe(0);
  });

  it('autoLayoutTables tự xếp gọn bàn, xuống hàng khi đầy và kẹp trong biên canvas', () => {
    const items = Array.from({ length: 6 }, (_, i) => ({
      id: `B0${i + 1}`,
      width: 100,
      height: 100,
    }));

    const layout = autoLayoutTables(items, {
      canvasWidth: 420,
      canvasHeight: 500,
      gridSize: 20,
      padding: 40,
      gapX: 20,
      gapY: 40,
      startY: 60,
    });

    expect(Object.keys(layout)).toHaveLength(6);
    // Hàng 1 bắt đầu tại startY=60, xuống hàng khi tràn chiều ngang
    expect(layout.B01).toEqual({ x: 40, y: 60 });
    expect(layout.B02.y).toBe(60);
    expect(layout.B04.y).toBeGreaterThan(60);

    // Tất cả đều nằm gọn trong canvas và chia hết cho gridSize
    for (const pos of Object.values(layout)) {
      expect(pos.x).toBeGreaterThanOrEqual(0);
      expect(pos.y).toBeGreaterThanOrEqual(0);
      expect(pos.x + 100).toBeLessThanOrEqual(420);
      expect(pos.y + 100).toBeLessThanOrEqual(500);
      expect(pos.x % 20).toBe(0);
      expect(pos.y % 20).toBe(0);
    }
  });
});

describe('API /api/tables/floor-plan (GET & PUT)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAuthenticatedStaff.mockResolvedValue({
      id: 'staff-1',
      email: 'admin@h2milktea.local',
      user_metadata: { username: 'admin' },
    });
    resolveStaffAccess.mockResolvedValue({
      role: 'Admin',
      isAdmin: true,
      isManager: false,
      username: 'admin',
    });
  });

  function buildMockSupabase(overrides?: {
    layouts?: unknown[];
    rpcResult?: { data: unknown; error: { message: string } | null };
  }) {
    const eqCalls: Array<[string, unknown]> = [];
    const layoutRow = {
      id: 'layout-1',
      area_name: 'Tầng 1',
      canvas_width: 1200,
      canvas_height: 750,
      grid_size: 20,
      fixtures: [],
      updated_at: '2026-12-21T04:00:00.000Z',
      updated_by: 'admin',
    };

    const queryResult = { data: overrides?.layouts ?? [layoutRow], error: null };
    const getChain = {
      select: vi.fn(() => getChain),
      order: vi.fn(() => getChain),
      eq: vi.fn((col: string, val: unknown) => {
        eqCalls.push([col, val]);
        return getChain;
      }),
      upsert: vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn(async () => ({ data: layoutRow, error: null })),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn(() => ({
          select: vi.fn(async () => ({ data: [{ IDBAN: 'B01' }], error: null })),
        })),
      })),
      then: (resolve: (value: typeof queryResult) => unknown) => resolve(queryResult),
    };

    return {
      eqCalls,
      client: {
        from: vi.fn(() => getChain),
        rpc: overrides?.rpcResult
          ? vi.fn(async () => overrides.rpcResult)
          : vi.fn(async () => ({ data: null, error: { message: 'function not found' } })),
      },
    };
  }

  it('GET từ chối 401 khi chưa đăng nhập và 403 với tài khoản chờ duyệt', async () => {
    getAuthenticatedStaff.mockResolvedValueOnce(null);
    const unauthRes = await GET(makeGetRequest());
    expect(unauthRes.status).toBe(401);

    const mock = buildMockSupabase();
    createAdminSupabaseClient.mockReturnValue(mock.client);
    resolveStaffAccess.mockResolvedValueOnce({ role: 'Chờ duyệt', isAdmin: false, isManager: false });
    const pendingRes = await GET(makeGetRequest());
    expect(pendingRes.status).toBe(403);
  });

  it('GET cho phép Thu ngân xem sơ đồ và lọc theo query ?area=', async () => {
    const mock = buildMockSupabase();
    createAdminSupabaseClient.mockReturnValue(mock.client);
    resolveStaffAccess.mockResolvedValueOnce({ role: 'Thu ngân', isAdmin: false, isManager: false });

    const res = await GET(makeGetRequest('http://localhost/api/tables/floor-plan?area=T%E1%BA%A7ng%201'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(Array.isArray(json.layouts)).toBe(true);
    expect(mock.eqCalls).toContainEqual(['area_name', 'Tầng 1']);
  });

  it('PUT từ chối 401 khi chưa đăng nhập và 403 với Thu ngân', async () => {
    getAuthenticatedStaff.mockResolvedValueOnce(null);
    expect((await PUT(makePutRequest({ area_name: 'Tầng 1' }))).status).toBe(401);

    const mock = buildMockSupabase();
    createAdminSupabaseClient.mockReturnValue(mock.client);
    resolveStaffAccess.mockResolvedValueOnce({
      role: 'Thu ngân',
      isAdmin: false,
      isManager: false,
      username: 'cashier1',
    });

    const cashierRes = await PUT(makePutRequest({ area_name: 'Tầng 1', fixtures: [], tables: [] }));
    expect(cashierRes.status).toBe(403);
  });

  it('PUT cho phép Quản lý lưu thành công qua RPC hoặc fallback', async () => {
    resolveStaffAccess.mockResolvedValueOnce({
      role: 'Quản lý',
      isAdmin: false,
      isManager: true,
      username: 'manager1',
    });

    const mockRpc = buildMockSupabase({
      rpcResult: {
        data: { success: true, layout: { area_name: 'Tầng 1' }, updatedTablesCount: 2 },
        error: null,
      },
    });
    createAdminSupabaseClient.mockReturnValueOnce(mockRpc.client);

    const rpcRes = await PUT(
      makePutRequest({
        area_name: 'Tầng 1',
        canvas_width: 1200,
        canvas_height: 750,
        grid_size: 20,
        fixtures: [{ id: 'f1', type: 'counter', label: 'Quầy', x: 40, y: 40, w: 200, h: 60, rotation: 0 }],
        tables: [
          { IDBAN: 'B01', pos_x: 120, pos_y: 160, width: 100, height: 100, shape: 'square', rotation: 0 },
          { IDBAN: 'B02', pos_x: null, pos_y: null },
        ],
      })
    );
    expect(rpcRes.status).toBe(200);
    const rpcJson = await rpcRes.json();
    expect(rpcJson.success).toBe(true);
    expect(rpcJson.updatedTablesCount).toBe(2);

    // Kiểm tra fallback khi RPC không tồn tại
    const mockFallback = buildMockSupabase();
    createAdminSupabaseClient.mockReturnValueOnce(mockFallback.client);
    const fbRes = await PUT(
      makePutRequest({
        area_name: 'Tầng 1',
        fixtures: [],
        tables: [{ IDBAN: 'B01', pos_x: 80, pos_y: 80, shape: 'circle', rotation: 90 }],
      })
    );
    expect(fbRes.status).toBe(200);
    const fbJson = await fbRes.json();
    expect(fbJson.success).toBe(true);
    expect(fbJson.updatedTablesCount).toBe(1);
  });

  it('PUT validate biên canvas, fixtures và tọa độ/hình dáng bàn', async () => {
    const mock = buildMockSupabase();
    createAdminSupabaseClient.mockReturnValue(mock.client);

    // Thiếu area_name
    expect((await PUT(makePutRequest({ area_name: '   ' }))).status).toBe(400);

    // canvas_width ngoài khoảng [400..4000]
    expect((await PUT(makePutRequest({ area_name: 'Tầng 1', canvas_width: 200 }))).status).toBe(400);

    // grid_size ngoài khoảng [5..100]
    expect((await PUT(makePutRequest({ area_name: 'Tầng 1', grid_size: 200 }))).status).toBe(400);

    // Quá 50 fixtures
    const tooManyFixtures = Array.from({ length: 51 }, (_, i) => ({
      id: `f${i}`,
      type: 'plant',
      label: 'Cây',
      x: 20,
      y: 20,
      w: 40,
      h: 40,
      rotation: 0,
    }));
    expect((await PUT(makePutRequest({ area_name: 'Tầng 1', fixtures: tooManyFixtures }))).status).toBe(400);

    // Loại fixture không hợp lệ
    expect(
      (
        await PUT(
          makePutRequest({
            area_name: 'Tầng 1',
            fixtures: [{ id: 'f1', type: 'bed', label: 'Sai', x: 10, y: 10, w: 40, h: 40, rotation: 0 }],
          })
        )
      ).status
    ).toBe(400);

    // Tọa độ fixture ngoài biên canvas
    expect(
      (
        await PUT(
          makePutRequest({
            area_name: 'Tầng 1',
            canvas_width: 1200,
            fixtures: [{ id: 'f1', type: 'door', label: 'Cửa', x: 1300, y: 10, w: 60, h: 20, rotation: 0 }],
          })
        )
      ).status
    ).toBe(400);

    // Góc xoay fixture không hợp lệ
    expect(
      (
        await PUT(
          makePutRequest({
            area_name: 'Tầng 1',
            fixtures: [{ id: 'f1', type: 'door', label: 'Cửa', x: 10, y: 10, w: 60, h: 20, rotation: 45 }],
          })
        )
      ).status
    ).toBe(400);

    // Tọa độ bàn ngoài biên
    expect(
      (
        await PUT(
          makePutRequest({
            area_name: 'Tầng 1',
            tables: [{ IDBAN: 'B01', pos_x: -5, pos_y: 50 }],
          })
        )
      ).status
    ).toBe(400);

    // Kích thước bàn < 20
    expect(
      (
        await PUT(
          makePutRequest({
            area_name: 'Tầng 1',
            tables: [{ IDBAN: 'B01', width: 10, height: 100 }],
          })
        )
      ).status
    ).toBe(400);

    // Hình dáng bàn không hợp lệ
    expect(
      (
        await PUT(
          makePutRequest({
            area_name: 'Tầng 1',
            tables: [{ IDBAN: 'B01', shape: 'triangle' }],
          })
        )
      ).status
    ).toBe(400);

    // Góc xoay bàn không hợp lệ
    expect(
      (
        await PUT(
          makePutRequest({
            area_name: 'Tầng 1',
            tables: [{ IDBAN: 'B01', rotation: 30 }],
          })
        )
      ).status
    ).toBe(400);
  });
});
