import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as forgotPasswordPOST } from '@/app/api/auth/forgot-password/route';
import { POST as changePasswordPOST } from '@/app/api/auth/change-password/route';
import { memoryOtpStore } from '@/lib/supabase/passwordSync';
import { resetRateLimiter } from '@/lib/security/apiGuards';

const mockUpdateUserById = vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
const mockCreateUser = vi.fn().mockResolvedValue({ data: { user: { id: 'u2' } }, error: null });
const mockListUsers = vi.fn().mockResolvedValue({
  data: {
    users: [
      { id: 'u1', email: 'thungan@h2.com', user_metadata: { username: 'thungan' } },
    ],
  },
  error: null,
});

const mockStaffList = [
  {
    username: 'thungan',
    password: 'OldPassword123!',
    'Họ và Tên': 'Thu Ngân 01',
    'Phân quyền': 'Nhân viên',
    Email: 'thungan@gmail.com',
    'Số điện thoại': '0912345678',
  },
];

const { mockGetAuthenticatedStaff, mockGetStaffRole, mockAppSettingsRef, mockSignInWithOtp } = vi.hoisted(() => ({
  mockGetAuthenticatedStaff: vi.fn(),
  mockGetStaffRole: vi.fn(),
  mockAppSettingsRef: { current: null as Record<string, any> | null },
  mockSignInWithOtp: vi.fn().mockResolvedValue({ data: {}, error: { message: 'Signups not allowed for otp' } }),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      signInWithOtp: mockSignInWithOtp,
    },
  }),
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: mockGetAuthenticatedStaff,
  getStaffRole: mockGetStaffRole,
  createAdminSupabaseClient: () => ({
    auth: {
      admin: {
        listUsers: mockListUsers,
        updateUserById: mockUpdateUserById,
        createUser: mockCreateUser,
      },
    },
    from: (table: string) => {
      if (table === 'DSNV') {
        return {
          select: () => ({
            or: () => ({
              maybeSingle: async () => ({ data: mockStaffList[0], error: null }),
            }),
            eq: () => ({
              maybeSingle: async () => ({ data: mockStaffList[0], error: null }),
            }),
            then: (resolve: any) => resolve({ data: mockStaffList, error: null }),
          }),
          update: (payload: any) => ({
            eq: async (_col: string, val: string) => {
              if (val === 'thungan' && payload.password) {
                mockStaffList[0].password = payload.password;
              }
              return { data: [mockStaffList[0]], error: null };
            },
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: mockAppSettingsRef.current !== null ? { value: mockAppSettingsRef.current } : null,
              error: null,
            }),
          }),
        }),
        upsert: async (payload: any) => {
          if (mockAppSettingsRef.current !== null && payload?.value) {
            mockAppSettingsRef.current = payload.value;
          }
          return { data: null, error: null };
        },
      };
    },
  }),
}));

describe('Luồng Quên mật khẩu (OTP Email/SĐT) & Đổi mật khẩu khi Sửa tài khoản', () => {
  beforeEach(() => {
    mockStaffList[0].password = 'OldPassword123!';
    mockAppSettingsRef.current = null;
    memoryOtpStore.clear();
    vi.clearAllMocks();
    resetRateLimiter();
    mockGetAuthenticatedStaff.mockResolvedValue({
      id: 'u1',
      email: 'thungan@gmail.com',
      user_metadata: { username: 'thungan', role: 'Nhân viên' },
    });
    mockGetStaffRole.mockResolvedValue({ role: 'Nhân viên', isAdmin: false });
  });

  it('Quên mật khẩu: Gửi OTP qua Số điện thoại (không lộ username) -> Xác thực OTP -> Đổi mật khẩu thành công', async () => {
    // Bước 1: Yêu cầu gửi OTP tới SĐT đăng ký
    const req1 = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        action: 'send_otp',
        method: 'phone',
        contact: '0912345678',
      }),
    });
    const res1 = await forgotPasswordPOST(req1);
    const json1 = await res1.json();
    expect(res1.status).toBe(200);
    expect(json1.success).toBe(true);
    // Tuyệt đối không lộ username / fullName / destinationMasked ở bước send_otp
    expect(json1.username).toBeUndefined();
    expect(json1.fullName).toBeUndefined();
    expect(json1.destinationMasked).toBeUndefined();
    // Đảm bảo API tuyệt đối không trả mã OTP về client
    expect(json1.otpPreview).toBeUndefined();

    const storedRecord = memoryOtpStore.get('thungan');
    expect(storedRecord).toBeDefined();
    const otp = storedRecord!.otp;
    expect(otp).toMatch(/^\d{6}$/);

    // Bước 2: Nhập sai OTP -> bị chặn
    const reqWrongOtp = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        action: 'verify_otp',
        method: 'phone',
        contact: '0912345678',
        otp: '000000',
      }),
    });
    const resWrongOtp = await forgotPasswordPOST(reqWrongOtp);
    expect(resWrongOtp.status).toBe(400);

    // Bước 2b: Nhập đúng OTP -> thành công
    const req2 = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        action: 'verify_otp',
        method: 'phone',
        contact: '0912345678',
        otp,
      }),
    });
    const res2 = await forgotPasswordPOST(req2);
    const json2 = await res2.json();
    expect(res2.status).toBe(200);
    expect(json2.success).toBe(true);
    expect(json2.username).toBe('thungan');

    // Bước 3a: Nhập 2 lần mật khẩu mới không khớp -> bị chặn
    const reqMismatch = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        action: 'reset_password',
        method: 'phone',
        contact: '0912345678',
        otp,
        newPassword: 'NewPassword999!',
        confirmPassword: 'MismatchPassword!',
      }),
    });
    const resMismatch = await forgotPasswordPOST(reqMismatch);
    expect(resMismatch.status).toBe(400);

    // Bước 3b: Nhập 2 lần mật khẩu mới khớp nhau -> đổi thành công
    const req3 = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        action: 'reset_password',
        method: 'phone',
        contact: '0912345678',
        otp,
        newPassword: 'NewPassword999!',
        confirmPassword: 'NewPassword999!',
      }),
    });
    const res3 = await forgotPasswordPOST(req3);
    const json3 = await res3.json();
    expect(res3.status).toBe(200);
    expect(json3.success).toBe(true);
    expect(mockStaffList[0].password).toBe('NewPassword999!');
    expect(mockUpdateUserById).toHaveBeenCalled();
  });

  it('Quên mật khẩu: Không lộ tài khoản tồn tại khi nhập email/SĐT không khớp', async () => {
    const reqExisting = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        action: 'send_otp',
        method: 'email',
        contact: 'thungan@gmail.com',
      }),
    });
    const reqUnknown = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.12' },
      body: JSON.stringify({
        action: 'send_otp',
        method: 'email',
        contact: 'khongtontai@example.com',
      }),
    });

    const resExisting = await forgotPasswordPOST(reqExisting);
    const resUnknown = await forgotPasswordPOST(reqUnknown);
    const jsonExisting = await resExisting.json();
    const jsonUnknown = await resUnknown.json();

    expect(resExisting.status).toBe(200);
    expect(resUnknown.status).toBe(200);
    expect(jsonUnknown).toEqual(jsonExisting);
  });

  it('Quên mật khẩu: Giới hạn tần suất gửi OTP (429) và hủy OTP khi nhập sai quá 5 lần', async () => {
    // 1. Gửi quá 3 lần cùng một liên hệ -> lần thứ 4 bị chặn 429
    for (let i = 0; i < 3; i++) {
      const req = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'x-forwarded-for': `203.0.113.${20 + i}` },
        body: JSON.stringify({
          action: 'send_otp',
          method: 'phone',
          contact: '0912345678',
        }),
      });
      const res = await forgotPasswordPOST(req);
      expect(res.status).toBe(200);
    }

    const reqBlocked = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.29' },
      body: JSON.stringify({
        action: 'send_otp',
        method: 'phone',
        contact: '0912345678',
      }),
    });
    const resBlocked = await forgotPasswordPOST(reqBlocked);
    expect(resBlocked.status).toBe(429);
    expect(resBlocked.headers.get('Retry-After')).toBeTruthy();

    // 2. Nhập sai OTP 5 lần -> khóa & xóa mã OTP
    const realOtp = memoryOtpStore.get('thungan')!.otp;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const badReq = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.30' },
        body: JSON.stringify({
          action: 'verify_otp',
          method: 'phone',
          contact: '0912345678',
          otp: '000001',
        }),
      });
      const badRes = await forgotPasswordPOST(badReq);
      expect(badRes.status).toBe(400);
    }

    const fifthBadReq = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.30' },
      body: JSON.stringify({
        action: 'verify_otp',
        method: 'phone',
        contact: '0912345678',
        otp: '000001',
      }),
    });
    const fifthBadRes = await forgotPasswordPOST(fifthBadReq);
    expect(fifthBadRes.status).toBe(429);
    expect(memoryOtpStore.get('thungan')).toBeUndefined();

    // Sau khi bị hủy, ngay cả nhập lại OTP cũ đúng cũng không còn hiệu lực
    const retryRealReq = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.30' },
      body: JSON.stringify({
        action: 'verify_otp',
        method: 'phone',
        contact: '0912345678',
        otp: realOtp,
      }),
    });
    const retryRealRes = await forgotPasswordPOST(retryRealReq);
    expect(retryRealRes.status).toBe(400);
  });

  it('Quên mật khẩu đa instance: đồng bộ failedAttempts và trạng thái xóa OTP từ DB app_settings thay vì tin memoryOtpStore cũ', async () => {
    const future = Date.now() + 300_000;
    // Instance A đang giữ OTP trong RAM với failedAttempts = 0
    memoryOtpStore.set('thungan', {
      username: 'thungan',
      email: 'thungan@gmail.com',
      phone: '0912345678',
      method: 'phone',
      contact: '0912345678',
      otp: '654321',
      usedSupabaseOtp: false,
      verified: false,
      failedAttempts: 0,
      createdAt: Date.now(),
      expiresAt: future,
    });

    // Instance B đã ghi nhận failedAttempts = 4 trong DB app_settings
    mockAppSettingsRef.current = {
      thungan: {
        ...memoryOtpStore.get('thungan')!,
        failedAttempts: 4,
      },
    };

    // Thêm 1 lần nhập sai trên Instance A -> phải đọc failedAttempts=4 từ DB để khóa ngay ở lần thứ 5 (429)
    const req5 = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.40' },
      body: JSON.stringify({
        action: 'verify_otp',
        method: 'phone',
        contact: '0912345678',
        otp: '000001',
      }),
    });
    const res5 = await forgotPasswordPOST(req5);
    expect(res5.status).toBe(429);
    expect(mockAppSettingsRef.current).toEqual({});
    expect(memoryOtpStore.get('thungan')).toBeUndefined();

    // Nếu RAM cục bộ vẫn còn cache cũ nhưng DB đã xóa ({}) -> không cho dùng lại OTP cũ
    memoryOtpStore.set('thungan', {
      username: 'thungan',
      email: 'thungan@gmail.com',
      phone: '0912345678',
      method: 'phone',
      contact: '0912345678',
      otp: '654321',
      usedSupabaseOtp: false,
      verified: false,
      failedAttempts: 0,
      createdAt: Date.now(),
      expiresAt: future,
    });

    const staleReq = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.40' },
      body: JSON.stringify({
        action: 'verify_otp',
        method: 'phone',
        contact: '0912345678',
        otp: '654321',
      }),
    });
    const staleRes = await forgotPasswordPOST(staleReq);
    expect(staleRes.status).toBe(400);
    expect(memoryOtpStore.get('thungan')).toBeUndefined();
  });

  it('Quên mật khẩu (send_otp) tuyệt đối KHÔNG tạo tài khoản Auth mới kể cả ở nhánh fallback Supabase Auth', async () => {
    const prevVitest = process.env.VITEST;
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.VITEST;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://staging.example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-mock';

    try {
      const req = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.55' },
        body: JSON.stringify({
          action: 'send_otp',
          method: 'email',
          contact: 'thungan@gmail.com',
        }),
      });
      const res = await forgotPasswordPOST(req);
      expect(res.status).toBe(200);
      expect(mockCreateUser).not.toHaveBeenCalled();
      expect(mockSignInWithOtp).toHaveBeenCalledWith({
        email: 'thungan@gmail.com',
        options: { shouldCreateUser: false },
      });
    } finally {
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
      else delete process.env.VITEST;
      if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (prevAnon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
      else delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    }
  });

  it('Sửa tài khoản / Đổi mật khẩu: Bắt buộc đúng mật khẩu hiện tại và khớp 2 lần mật khẩu mới', async () => {
    // 1. Nhập sai mật khẩu hiện tại -> bị từ chối (HTTP 401)
    const reqWrongCurrent = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        username: 'thungan',
        currentPassword: 'WrongCurrentPassword',
        newPassword: 'UpdatedPass123!',
        confirmPassword: 'UpdatedPass123!',
      }),
    });
    const resWrongCurrent = await changePasswordPOST(reqWrongCurrent);
    expect(resWrongCurrent.status).toBe(401);

    // 2. Nhập đúng mật khẩu hiện tại nhưng 2 lần mật khẩu mới lệch nhau -> bị từ chối (HTTP 400)
    const reqMismatch = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        username: 'thungan',
        currentPassword: 'OldPassword123!',
        newPassword: 'UpdatedPass123!',
        confirmPassword: 'DifferentPass123!',
      }),
    });
    const resMismatch = await changePasswordPOST(reqMismatch);
    expect(resMismatch.status).toBe(400);

    // 3. Nhập đúng mật khẩu hiện tại + 2 lần mật khẩu mới khớp nhau -> thành công (HTTP 200)
    const reqValid = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        username: 'thungan',
        currentPassword: 'OldPassword123!',
        newPassword: 'UpdatedPass123!',
        confirmPassword: 'UpdatedPass123!',
      }),
    });
    const resValid = await changePasswordPOST(reqValid);
    const jsonValid = await resValid.json();
    expect(resValid.status).toBe(200);
    expect(jsonValid.success).toBe(true);
    expect(mockStaffList[0].password).toBe('UpdatedPass123!');
  });
});
