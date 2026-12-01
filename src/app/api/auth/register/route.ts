import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

const DEFAULT_TRIAL_PERMISSIONS = [
  'Tổng quan',
  'Bán hàng POS',
  'Bán hàng',
  'Quản lý bàn',
  'Đơn hàng',
  'Nhà bếp KDS',
  'Thực đơn',
  'Sản phẩm',
  'Khách hàng',
  'Giao diện & Font chữ',
  'Hướng dẫn sử dụng',
].join(', ');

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

    // 2. Tạo tài khoản trên Supabase Auth (luôn gán role = 'Nhân viên' để bảo mật RBAC)
    const { data: createdAuth, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: cleanPassword,
      email_confirm: true,
      user_metadata: {
        username: cleanUsername,
        name: fullName,
        full_name: fullName,
        role: 'Nhân viên',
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

    // 3. Lưu hồ sơ nhân viên mới vào bảng DSNV
    const todayIso = new Date().toISOString().split('T')[0];
    const dsnvRecord = {
      username: cleanUsername,
      password: cleanPassword,
      'Họ và Tên': fullName,
      'Chức vụ': 'Nhân viên trải nghiệm',
      'Phòng': 'Quầy phục vụ',
      'Phân quyền': 'Nhân viên',
      Email: contactEmail,
      'Số điện thoại': phoneInput,
      'Quyền View': DEFAULT_TRIAL_PERMISSIONS,
      'Ngày vào làm': todayIso,
      'Ghi chú': 'Tự đăng ký qua Landing Page H2MilkTea',
    };

    const { error: insertErr } = await supabaseAdmin.from('DSNV').insert([dsnvRecord]);
    if (insertErr) {
      // Rollback Supabase Auth nếu ghi DSNV thất bại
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
      message: 'Đăng ký tài khoản thành công! Bạn có thể đăng nhập ngay.',
      user: {
        username: cleanUsername,
        fullName,
        role: 'Nhân viên',
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi máy chủ khi đăng ký tài khoản.' },
      { status: 500 }
    );
  }
}
