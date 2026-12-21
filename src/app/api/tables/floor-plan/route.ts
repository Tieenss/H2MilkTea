import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff } from '@/lib/supabase/server';
import { isPendingOrGuestRole, resolveStaffAccess } from '@/lib/auth/rbac';

export const dynamic = 'force-dynamic';

const VALID_SHAPES = new Set(['square', 'circle', 'rect', 'bar']);
const VALID_FIXTURE_TYPES = new Set(['counter', 'door', 'stairs', 'wc', 'wall', 'plant']);
const VALID_ROTATIONS = new Set([0, 90, 180, 270]);

const DEFAULT_CANVAS_WIDTH = 1200;
const DEFAULT_CANVAS_HEIGHT = 750;
const DEFAULT_GRID_SIZE = 20;
const MAX_FIXTURES_PER_AREA = 50;
const MAX_TABLES_PER_BATCH = 300;

interface ValidatedFixture {
  id: string;
  type: 'counter' | 'door' | 'stairs' | 'wc' | 'wall' | 'plant';
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: 0 | 90 | 180 | 270;
}

interface ValidatedTablePatch {
  IDBAN: string;
  pos_x?: number | null;
  pos_y?: number | null;
  width?: number | null;
  height?: number | null;
  shape?: 'square' | 'circle' | 'rect' | 'bar' | null;
  rotation?: 0 | 90 | 180 | 270;
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function parseFiniteNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : NaN;
}

function validateFixtures(
  rawFixtures: unknown,
  canvasWidth: number,
  canvasHeight: number
): { valid: true; data: ValidatedFixture[] } | { valid: false; error: string } {
  if (!Array.isArray(rawFixtures)) {
    return { valid: false, error: 'Danh sách mốc không gian (fixtures) phải là mảng.' };
  }
  if (rawFixtures.length > MAX_FIXTURES_PER_AREA) {
    return {
      valid: false,
      error: `Mỗi khu vực chỉ được chứa tối đa ${MAX_FIXTURES_PER_AREA} mốc không gian.`,
    };
  }

  const normalized: ValidatedFixture[] = [];
  for (let i = 0; i < rawFixtures.length; i++) {
    const item = rawFixtures[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      return { valid: false, error: `Mốc không gian tại vị trí ${i + 1} không hợp lệ.` };
    }

    const id = String(item.id || '').trim();
    const type = String(item.type || '').trim();
    const label = String(item.label ?? '').trim();

    if (!id || id.length > 80) {
      return { valid: false, error: `Mốc không gian tại vị trí ${i + 1} thiếu mã id hợp lệ.` };
    }
    if (!VALID_FIXTURE_TYPES.has(type)) {
      return {
        valid: false,
        error: `Loại mốc không gian "${type}" không hợp lệ (chỉ nhận counter, door, stairs, wc, wall, plant).`,
      };
    }
    if (label.length > 80) {
      return { valid: false, error: `Nhãn mốc không gian "${id}" vượt quá 80 ký tự.` };
    }

    const x = Number(item.x);
    const y = Number(item.y);
    const w = Number(item.w);
    const h = Number(item.h);
    const rotation = item.rotation === undefined || item.rotation === null ? 0 : Number(item.rotation);

    if (!isFiniteNumber(x) || x < 0 || x > canvasWidth) {
      return {
        valid: false,
        error: `Tọa độ x của mốc "${id}" phải nằm trong [0..${canvasWidth}].`,
      };
    }
    if (!isFiniteNumber(y) || y < 0 || y > canvasHeight) {
      return {
        valid: false,
        error: `Tọa độ y của mốc "${id}" phải nằm trong [0..${canvasHeight}].`,
      };
    }
    if (!isFiniteNumber(w) || w < 10 || w > canvasWidth) {
      return {
        valid: false,
        error: `Chiều rộng w của mốc "${id}" phải nằm trong [10..${canvasWidth}].`,
      };
    }
    if (!isFiniteNumber(h) || h < 10 || h > canvasHeight) {
      return {
        valid: false,
        error: `Chiều cao h của mốc "${id}" phải nằm trong [10..${canvasHeight}].`,
      };
    }
    if (!VALID_ROTATIONS.has(rotation)) {
      return {
        valid: false,
        error: `Góc xoay rotation của mốc "${id}" chỉ nhận 0, 90, 180 hoặc 270.`,
      };
    }

    normalized.push({
      id,
      type: type as ValidatedFixture['type'],
      label,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      w: Math.round(w * 100) / 100,
      h: Math.round(h * 100) / 100,
      rotation: rotation as ValidatedFixture['rotation'],
    });
  }

  return { valid: true, data: normalized };
}

function validateTables(
  rawTables: unknown,
  canvasWidth: number,
  canvasHeight: number
): { valid: true; data: ValidatedTablePatch[] } | { valid: false; error: string } {
  if (rawTables === undefined || rawTables === null) {
    return { valid: true, data: [] };
  }
  if (!Array.isArray(rawTables)) {
    return { valid: false, error: 'Danh sách vị trí bàn (tables) phải là mảng.' };
  }
  if (rawTables.length > MAX_TABLES_PER_BATCH) {
    return {
      valid: false,
      error: `Số lượng bàn cập nhật mỗi lần không được vượt quá ${MAX_TABLES_PER_BATCH}.`,
    };
  }

  const normalized: ValidatedTablePatch[] = [];
  for (let i = 0; i < rawTables.length; i++) {
    const item = rawTables[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      return { valid: false, error: `Dữ liệu bàn tại vị trí ${i + 1} không hợp lệ.` };
    }

    const idban = String(item.IDBAN || '').trim();
    if (!idban || idban.length > 80) {
      return { valid: false, error: `Bàn tại vị trí ${i + 1} thiếu mã IDBAN hợp lệ.` };
    }

    const patch: ValidatedTablePatch = { IDBAN: idban };

    if ('pos_x' in item) {
      const posX = parseFiniteNumber(item.pos_x);
      if (Number.isNaN(posX) || (posX !== null && (posX < 0 || posX > canvasWidth))) {
        return {
          valid: false,
          error: `Tọa độ pos_x của bàn "${idban}" phải là null hoặc nằm trong [0..${canvasWidth}].`,
        };
      }
      patch.pos_x = posX === null ? null : Math.round(posX * 100) / 100;
    }

    if ('pos_y' in item) {
      const posY = parseFiniteNumber(item.pos_y);
      if (Number.isNaN(posY) || (posY !== null && (posY < 0 || posY > canvasHeight))) {
        return {
          valid: false,
          error: `Tọa độ pos_y của bàn "${idban}" phải là null hoặc nằm trong [0..${canvasHeight}].`,
        };
      }
      patch.pos_y = posY === null ? null : Math.round(posY * 100) / 100;
    }

    if ('width' in item) {
      const width = parseFiniteNumber(item.width);
      if (Number.isNaN(width) || (width !== null && (width < 20 || width > canvasWidth))) {
        return {
          valid: false,
          error: `Chiều rộng width của bàn "${idban}" phải là null hoặc nằm trong [20..${canvasWidth}].`,
        };
      }
      patch.width = width === null ? null : Math.round(width * 100) / 100;
    }

    if ('height' in item) {
      const height = parseFiniteNumber(item.height);
      if (Number.isNaN(height) || (height !== null && (height < 20 || height > canvasHeight))) {
        return {
          valid: false,
          error: `Chiều cao height của bàn "${idban}" phải là null hoặc nằm trong [20..${canvasHeight}].`,
        };
      }
      patch.height = height === null ? null : Math.round(height * 100) / 100;
    }

    if ('shape' in item) {
      if (item.shape === null || item.shape === undefined || item.shape === '') {
        patch.shape = null;
      } else {
        const shape = String(item.shape).trim();
        if (!VALID_SHAPES.has(shape)) {
          return {
            valid: false,
            error: `Hình dáng shape "${shape}" của bàn "${idban}" không hợp lệ (chỉ nhận square, circle, rect, bar).`,
          };
        }
        patch.shape = shape as ValidatedTablePatch['shape'];
      }
    }

    if ('rotation' in item && item.rotation !== undefined && item.rotation !== null) {
      const rotation = Number(item.rotation);
      if (!VALID_ROTATIONS.has(rotation)) {
        return {
          valid: false,
          error: `Góc xoay rotation của bàn "${idban}" chỉ nhận 0, 90, 180 hoặc 270.`,
        };
      }
      patch.rotation = rotation as ValidatedTablePatch['rotation'];
    }

    normalized.push(patch);
  }

  return { valid: true, data: normalized };
}

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Phiên đăng nhập đã hết hạn.' },
        { status: 401 }
      );
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' },
        { status: 503 }
      );
    }

    const staffAccess = await resolveStaffAccess(supabase, staff as any);
    if (isPendingOrGuestRole(staffAccess.role)) {
      return NextResponse.json(
        { success: false, error: 'Tài khoản chưa được phê duyệt quyền xem sơ đồ mặt bằng.' },
        { status: 403 }
      );
    }

    const area = request.nextUrl.searchParams.get('area')?.trim();

    let query = supabase
      .from('floor_plan_layouts')
      .select('id, area_name, canvas_width, canvas_height, grid_size, fixtures, updated_at, updated_by')
      .order('area_name', { ascending: true });

    if (area) {
      query = query.eq('area_name', area);
    }

    const { data, error } = await query;
    if (error) {
      console.error('GET /api/tables/floor-plan error:', error);
      return NextResponse.json(
        { success: false, error: 'Không thể tải sơ đồ mặt bằng: ' + error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      layouts: data || [],
    });
  } catch (err: any) {
    console.error('GET /api/tables/floor-plan exception:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Lỗi máy chủ khi tải sơ đồ mặt bằng.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Phiên đăng nhập đã hết hạn.' },
        { status: 401 }
      );
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' },
        { status: 503 }
      );
    }

    const staffAccess = await resolveStaffAccess(supabase, staff as any);
    if (!staffAccess.isAdmin && !staffAccess.isManager) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản trị viên (Admin) hoặc Quản lý mới được phép lưu sơ đồ mặt bằng.' },
        { status: 403 }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { success: false, error: 'Dữ liệu JSON không hợp lệ.' },
        { status: 400 }
      );
    }

    const areaName = String(body.area_name || '').trim();
    if (!areaName || areaName.length > 100) {
      return NextResponse.json(
        { success: false, error: 'Tên khu vực (area_name) không hợp lệ.' },
        { status: 400 }
      );
    }

    const canvasWidth =
      body.canvas_width === undefined || body.canvas_width === null
        ? DEFAULT_CANVAS_WIDTH
        : Number(body.canvas_width);
    const canvasHeight =
      body.canvas_height === undefined || body.canvas_height === null
        ? DEFAULT_CANVAS_HEIGHT
        : Number(body.canvas_height);
    const gridSize =
      body.grid_size === undefined || body.grid_size === null
        ? DEFAULT_GRID_SIZE
        : Number(body.grid_size);

    if (!Number.isInteger(canvasWidth) || canvasWidth < 400 || canvasWidth > 4000) {
      return NextResponse.json(
        { success: false, error: 'canvas_width phải là số nguyên trong khoảng [400..4000].' },
        { status: 400 }
      );
    }
    if (!Number.isInteger(canvasHeight) || canvasHeight < 300 || canvasHeight > 3000) {
      return NextResponse.json(
        { success: false, error: 'canvas_height phải là số nguyên trong khoảng [300..3000].' },
        { status: 400 }
      );
    }
    if (!Number.isInteger(gridSize) || gridSize < 5 || gridSize > 100) {
      return NextResponse.json(
        { success: false, error: 'grid_size phải là số nguyên trong khoảng [5..100].' },
        { status: 400 }
      );
    }

    const fixturesCheck = validateFixtures(body.fixtures ?? [], canvasWidth, canvasHeight);
    if (!fixturesCheck.valid) {
      return NextResponse.json({ success: false, error: fixturesCheck.error }, { status: 400 });
    }

    const tablesCheck = validateTables(body.tables, canvasWidth, canvasHeight);
    if (!tablesCheck.valid) {
      return NextResponse.json({ success: false, error: tablesCheck.error }, { status: 400 });
    }

    const updatedBy =
      staffAccess.username ||
      String(staff.user_metadata?.username || staff.email || 'admin').trim();

    // 1. Ưu tiên gọi RPC save_floor_plan_layout (Single-Transaction ACID trong Postgres)
    if (typeof supabase.rpc === 'function') {
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('save_floor_plan_layout', {
          payload: {
            area_name: areaName,
            canvas_width: canvasWidth,
            canvas_height: canvasHeight,
            grid_size: gridSize,
            fixtures: fixturesCheck.data,
            tables: tablesCheck.data,
            updated_by: updatedBy,
          },
        });

        if (!rpcError && rpcData && rpcData.success) {
          return NextResponse.json({
            success: true,
            layout: rpcData.layout,
            updatedTablesCount: Number(rpcData.updatedTablesCount ?? 0),
          });
        }
        if (rpcError) {
          console.warn('RPC save_floor_plan_layout fallback triggered:', rpcError.message);
        }
      } catch (rpcErr) {
        console.warn('RPC save_floor_plan_layout exception, dùng fallback:', rpcErr);
      }
    }

    // 2. Fallback phía Server (khi RPC chưa tồn tại hoặc chạy trong môi trường mock)
    const nowIso = new Date().toISOString();
    const { data: layoutRow, error: layoutError } = await supabase
      .from('floor_plan_layouts')
      .upsert(
        {
          area_name: areaName,
          canvas_width: canvasWidth,
          canvas_height: canvasHeight,
          grid_size: gridSize,
          fixtures: fixturesCheck.data,
          updated_at: nowIso,
          updated_by: updatedBy,
        },
        { onConflict: 'area_name' }
      )
      .select('id, area_name, canvas_width, canvas_height, grid_size, fixtures, updated_at, updated_by')
      .single();

    if (layoutError) {
      console.error('Upsert floor_plan_layouts error:', layoutError);
      return NextResponse.json(
        { success: false, error: 'Không thể lưu layout khu vực: ' + layoutError.message },
        { status: 500 }
      );
    }

    let updatedTablesCount = 0;
    if (tablesCheck.data.length > 0) {
      const updateResults = await Promise.all(
        tablesCheck.data.map(async (t) => {
          const updatePayload: Record<string, unknown> = {};
          if ('pos_x' in t) updatePayload.pos_x = t.pos_x;
          if ('pos_y' in t) updatePayload.pos_y = t.pos_y;
          if ('width' in t) updatePayload.width = t.width;
          if ('height' in t) updatePayload.height = t.height;
          if ('shape' in t) updatePayload.shape = t.shape;
          if ('rotation' in t) updatePayload.rotation = t.rotation;

          if (Object.keys(updatePayload).length === 0) return 0;

          const { data: updatedRows, error: tblErr } = await supabase
            .from('DSBAN')
            .update(updatePayload)
            .eq('IDBAN', t.IDBAN)
            .select('IDBAN');

          if (tblErr) {
            throw new Error(`Lỗi cập nhật tọa độ bàn ${t.IDBAN}: ${tblErr.message}`);
          }
          return Array.isArray(updatedRows) ? updatedRows.length : 1;
        })
      );
      updatedTablesCount = updateResults.reduce((sum, n) => sum + n, 0);
    }

    return NextResponse.json({
      success: true,
      layout: layoutRow,
      updatedTablesCount,
    });
  } catch (err: any) {
    console.error('PUT /api/tables/floor-plan exception:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Lỗi máy chủ khi lưu sơ đồ mặt bằng.' },
      { status: 500 }
    );
  }
}
