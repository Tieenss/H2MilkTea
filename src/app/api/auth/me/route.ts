import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const SAFE_PROFILE_COLUMNS =
  '_RowNumber, username, "Họ và Tên", "Chức vụ", "Phòng", "Phân quyền", Email, Image, "Quyền View", "Số điện thoại", "Địa chỉ", "Ngày sinh", "Ngày vào làm", "Ghi chú"';

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Phiên đăng nhập chưa được xác thực hoặc đã hết hạn.' },
        { status: 401 }
      );
    }

    const emailLower = String(staff.email || '').toLowerCase().trim();
    const emailPrefix = emailLower.includes('@') ? emailLower.split('@')[0] : emailLower;
    const username = String(staff.user_metadata?.username || emailPrefix || '').trim();
    const cleanUser = username.replace(/[,()]/g, '').toLowerCase();
    const cleanEmail = emailLower.replace(/[,()]/g, '');

    const admin = createAdminSupabaseClient();
    let profile: Record<string, any> | null = null;

    if (admin && (cleanUser || cleanEmail)) {
      const orFilters = [
        cleanUser ? `username.ilike.${cleanUser}` : '',
        cleanEmail ? `Email.ilike.${cleanEmail}` : '',
      ]
        .filter(Boolean)
        .join(',');

      if (orFilters) {
        const { data } = await admin
          .from('DSNV')
          .select(SAFE_PROFILE_COLUMNS)
          .or(orFilters)
          .maybeSingle();
        if (data) {
          profile = { ...data };
        }
      }
    }

    if (!profile) {
      profile = {
        username,
        'Họ và Tên': staff.user_metadata?.name || staff.user_metadata?.fullName || username,
        'Phân quyền': staff.user_metadata?.role || 'Nhân viên',
        'Quyền View': staff.user_metadata?.viewPermissions || '',
        Email: staff.email || `${username}@h2.com`,
      };
    }

    delete profile.password;
    profile.id = staff.id;

    return NextResponse.json({
      success: true,
      user: profile,
    });
  } catch (error: any) {
    console.error('[GET /api/auth/me] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Không thể lấy thông tin người dùng.' },
      { status: 500 }
    );
  }
}
