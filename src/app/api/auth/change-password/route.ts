import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff, getStaffRole } from '@/lib/supabase/server';
import { syncPasswordToSupabaseAuth } from '@/lib/supabase/passwordSync';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import dsnvFallback from '@/data/DSNV.json';

export const dynamic = 'force-dynamic';

const SAFE_DSNV_COLS = 'username, "Họ và Tên", "Phân quyền", Email';

export async function POST(request: NextRequest) {
  try {
    // 1. P0-SEC (1.10): Bắt buộc phải có phiên đăng nhập hợp lệ
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Bạn cần đăng nhập hợp lệ để thực hiện đổi mật khẩu.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const username = String(body.username || staff.user_metadata?.username || '').trim();
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (!username) {
      return NextResponse.json(
        { success: false, error: 'Thiếu tên đăng nhập tài khoản.' },
        { status: 400 }
      );
    }

    if (!currentPassword) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng nhập mật khẩu hiện tại!' },
        { status: 400 }
      );
    }

    if (!newPassword || !confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng nhập đầy đủ 2 lần mật khẩu mới!' },
        { status: 400 }
      );
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự!' },
        { status: 400 }
      );
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'Mật khẩu mới nhập 2 lần không khớp nhau!' },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const cleanUserLower = username.toLowerCase();

    // 2. Kiểm tra quyền sở hữu hoặc quyền Admin (ngăn nhân viên A đổi mật khẩu nhân viên B)
    const staffRole = await getStaffRole(admin, staff);
    const actorUsername = String(
      staffRole.username || staff.user_metadata?.username || (staff.email || '').split('@')[0] || ''
    )
      .toLowerCase()
      .trim();
    const actorEmail = String(staff.email || '').toLowerCase().trim();
    const isSelf =
      cleanUserLower === actorUsername ||
      (actorEmail && (cleanUserLower === actorEmail || `${cleanUserLower}@h2.com` === actorEmail));

    if (!isSelf && !staffRole.isAdmin) {
      return NextResponse.json(
        { success: false, error: 'Bạn chỉ có quyền đổi mật khẩu cho chính tài khoản của mình.' },
        { status: 403 }
      );
    }

    // 3. Tìm thông tin nhân viên (KHÔNG select password plaintext)
    let staffRow: any = null;
    if (admin) {
      const sanitizedFilter = cleanUserLower.replace(/[,()]/g, '');
      const { data } = await admin
        .from('DSNV')
        .select(SAFE_DSNV_COLS)
        .or(`username.ilike.${sanitizedFilter},Email.ilike.${sanitizedFilter}`)
        .maybeSingle();
      if (data) staffRow = data;
    }

    if (!staffRow) {
      staffRow = (dsnvFallback as any[]).find(
        (u) =>
          String(u.username || '').trim().toLowerCase() === cleanUserLower ||
          String(u.Email || '').trim().toLowerCase() === cleanUserLower
      );
    }

    // 4. Xác thực mật khẩu hiện tại qua Supabase Auth (KHÔNG còn đối chiếu plaintext DSNV.password)
    let isCurrentPasswordValid = false;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (supabaseUrl && anonKey) {
      try {
        const tempClient = createSupabaseClient(supabaseUrl, anonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const candidateEmails = new Set<string>([
          cleanUserLower.includes('@') ? cleanUserLower : `${cleanUserLower}@h2.com`,
        ]);
        if (staffRow?.Email) {
          candidateEmails.add(String(staffRow.Email).trim().toLowerCase());
        }
        if (isSelf && actorEmail) {
          candidateEmails.add(actorEmail);
        }

        for (const email of candidateEmails) {
          const { data: signInData, error: signInErr } = await tempClient.auth.signInWithPassword({
            email,
            password: currentPassword,
          });
          if (!signInErr && signInData?.user) {
            isCurrentPasswordValid = true;
            break;
          }
        }
      } catch {
        isCurrentPasswordValid = false;
      }
    }

    if (!isCurrentPasswordValid) {
      return NextResponse.json(
        { success: false, error: 'Mật khẩu hiện tại không chính xác!' },
        { status: 401 }
      );
    }

    // 5. Chỉ cập nhật mật khẩu mới lên Supabase Auth (tuyệt đối không lưu plaintext vào DSNV.password)
    const targetUsername = staffRow?.username || username;
    if (admin) {
      await syncPasswordToSupabaseAuth(
        admin,
        targetUsername,
        staffRow?.Email,
        newPassword,
        staffRow?.['Họ và Tên'],
        staffRow?.['Phân quyền']
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Đổi mật khẩu thành công!',
    });
  } catch (error: any) {
    console.error('[POST /api/auth/change-password] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi máy chủ khi đổi mật khẩu.' },
      { status: 500 }
    );
  }
}
