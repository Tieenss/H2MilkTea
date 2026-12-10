import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

function verifyInviteCode(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const supabaseAdmin = createAdminSupabaseClient();
  if (!supabaseAdmin) {
    return NextResponse.json(
      { success: false, error: 'Máy chủ chưa cấu hình kết nối tài khoản (SUPABASE_SERVICE_ROLE_KEY).' },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const cleanUsername = String(body.username || '').trim();
    const cleanPassword = String(body.password || '');
    const fullName = String(body.fullName || '').trim() || cleanUsername;
    const emailInput = String(body.email || '').trim();
    const phoneInput = String(body.phone || '').trim();
    const inviteCode = String(body.inviteCode || request.headers.get('x-invite-code') || '').trim();

    // P0-SEC-04 (1.8): Khóa tự đăng ký công khai nếu chưa có mã mời hợp lệ từ Admin
    const configuredInviteCode = String(process.env.STAFF_INVITE_CODE || '').trim();
    const allowPublicReg = process.env.ALLOW_PUBLIC_REGISTRATION === 'true';

    if (configuredInviteCode) {
      if (!inviteCode || !verifyInviteCode(inviteCode, configuredInviteCode)) {
        return NextResponse.json(
          {
            success: false,
            error: 'Mã mời cửa hàng không hợp lệ hoặc đã hết hạn. Vui lòng liên hệ Quản trị viên.',
          },
          { status: 403 }
        );
      }
    } else if (!allowPublicReg) {
      return NextResponse.json(
        {
          success: false,
          error: 'Chức năng tự đăng ký tài khoản công khai đã bị khóa. Vui lòng liên hệ Quản trị viên để được cấp tài khoản.',
        },
        { status: 403 }
      );
    }

    if (!cleanUsername || cleanUsername.length < 3 || cleanUsername.length > 30) {
      return NextResponse.json(
        { success: false, error: 'Tên đăng nhập phải từ 3 đến 30 ký tự.' },
        { status: 400 }
      );
    }

    const validUsernameRegex = /^[a-zA-Z0-9._-]+$/;
    if (!validUsernameRegex.test(cleanUsername)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Tên đăng nhập không được chứa khoảng trắng hoặc dấu tiếng Việt (chỉ dùng a-z, 0-9, ., _, -).',
        },
        { status: 400 }
      );
    }

    if (!cleanPassword || cleanPassword.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' },
        { status: 400 }
      );
    }

    // 1. Kiểm tra trùng username trong bảng DSNV
    const { data: existingDsnv } = await supabaseAdmin
      .from('DSNV')
      .select('username')
      .ilike('username', cleanUsername)
      .maybeSingle();

    if (existingDsnv) {
      return NextResponse.json(
        { success: false, error: `Tên đăng nhập "${cleanUsername}" đã được sử dụng. Vui lòng chọn tên khác.` },
        { status: 409 }
      );
    }

    const authEmail = `${cleanUsername.toLowerCase()}@h2.com`;
    const contactEmail = emailInput || authEmail;

    // 2. Tạo tài khoản trên Supabase Auth ở trạng thái CHỜ DUYỆT (tuyệt đối không cấp sẵn quyền POS/KDS)
    const { data: createdAuth, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: cleanPassword,
      email_confirm: true,
      user_metadata: {
        username: cleanUsername,
        name: fullName,
        full_name: fullName,
        role: 'Chờ duyệt',
        pending_approval: true,
      },
    });

    if (authError) {
      const msg = String(authError.message || '').toLowerCase();
      if (msg.includes('already') || (authError as any).code === 'email_exists') {
        return NextResponse.json(
          { success: false, error: `Tên đăng nhập "${cleanUsername}" đã tồn tại trên hệ thống.` },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, error: `Không thể tạo tài khoản: ${authError.message}` },
        { status: 400 }
      );
    }

    // 3. Lưu hồ sơ vào bảng DSNV (KHÔNG lưu password plaintext, KHÔNG cấp sẵn Quyền View)
    const todayIso = new Date().toISOString().split('T')[0];
    const dsnvRecord = {
      username: cleanUsername,
      'Họ và Tên': fullName,
      'Chức vụ': 'Chờ phê duyệt',
      'Phòng': 'Chờ phân công',
      'Phân quyền': 'Chờ duyệt',
      Email: contactEmail,
      'Số điện thoại': phoneInput,
      'Quyền View': '',
      'Ngày vào làm': todayIso,
      'Ghi chú': 'Đăng ký với mã mời - Đang chờ Admin phê duyệt quyền RBAC',
    };

    const { error: insertErr } = await supabaseAdmin.from('DSNV').insert([dsnvRecord]);
    if (insertErr) {
      if (createdAuth?.user?.id) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuth.user.id).catch(() => {});
      }
      return NextResponse.json(
        { success: false, error: `Lỗi lưu hồ sơ tài khoản: ${insertErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      pendingApproval: true,
      message: 'Đăng ký thành công! Tài khoản đang ở trạng thái Chờ duyệt — vui lòng liên hệ Quản trị viên để được cấp quyền truy cập.',
      user: {
        username: cleanUsername,
        fullName,
        role: 'Chờ duyệt',
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi máy chủ khi đăng ký tài khoản.' },
      { status: 500 }
    );
  }
}
