import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff, getStaffRole } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const EXPORT_TABLES = [
  'DSNV',
  'DSBAN',
  'DMHH',
  'NGUYENLIEU',
  'CAUHINH',
  'KHACHHANG',
  'NHACUNGCAP',
  'NHAPXUATKHO',
  'KIEMKEKHO',
  'HOADON',
  'HOADONDETAIL',
  'pos_orders',
  'pos_cart_drafts',
  'app_settings',
] as const;

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để xuất bản sao lưu.' },
        { status: 401 }
      );
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        {
          success: false,
          error: 'Dịch vụ cơ sở dữ liệu máy chủ chưa được cấu hình (SUPABASE_SERVICE_ROLE_KEY).',
        },
        { status: 503 }
      );
    }

    const roleInfo = await getStaffRole(supabase, staff);
    const normalizedRole = String(roleInfo?.role || '').toLowerCase();
    if (!roleInfo?.isAdmin && !['quản lý', 'giám đốc'].includes(normalizedRole)) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Admin hoặc Quản lý mới có quyền xuất dữ liệu sao lưu.' },
        { status: 403 }
      );
    }

    const exportedData: Record<string, any[]> = {};
    const tableCounts: Record<string, number> = {};

    const results = await Promise.allSettled(
      EXPORT_TABLES.map(async (table) => {
        const { data, error } = await supabase.from(table).select('*');
        if (error) {
          console.warn(`Could not export table ${table}:`, error.message);
          return { table, rows: [] as any[] };
        }
        let rows = Array.isArray(data) ? data : [];
        // Bảo mật: Không xuất mật khẩu thô của nhân viên ra file backup JSON
        if (table === 'DSNV') {
          rows = rows.map((r: any) => {
            const safe = { ...r };
            delete safe.password;
            return safe;
          });
        }
        return { table, rows };
      })
    );

    results.forEach((res, idx) => {
      const table = EXPORT_TABLES[idx];
      if (res.status === 'fulfilled') {
        exportedData[res.value.table] = res.value.rows;
        tableCounts[res.value.table] = res.value.rows.length;
      } else {
        console.warn(`Error querying table ${table}:`, res.reason);
        exportedData[table] = [];
        tableCounts[table] = 0;
      }
    });

    const payload = {
      app: 'H2MilkTea',
      version: '2.1.0',
      exportedAt: new Date().toISOString(),
      summary: tableCounts,
      data: exportedData,
    };

    return NextResponse.json({
      success: true,
      message: 'Xuất dữ liệu hệ thống từ Supabase Cloud thành công!',
      backup: payload,
    });
  } catch (error: any) {
    console.error('Export backup API error:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Lỗi khi xuất dữ liệu sao lưu' },
      { status: 500 }
    );
  }
}
