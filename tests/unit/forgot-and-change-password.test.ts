import crypto from 'crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGetAuthenticatedStaff, mockGetStaffRole, mockSignInWithPassword } = vi.hoisted(() => ({
  mockGetAuthenticatedStaff: vi.fn(),
  mockGetStaffRole: vi.fn(),
  mockSignInWithPassword: vi.fn(),
}));

const mockUpdateUserById = vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
const mockCreateUser = vi.fn().mockResolvedValue({ data: { user: { id: 'u2' } }, error: null });
const mockListUsers = vi.fn().mockResolvedValue({
  data: {
    users: [{ id: 'u1', email: 'thungan@h2.com', user_metadata: { username: 'thungan' } }],
  },
  error: null,
});

const mockStaffList = [
  {
    username: 'thungan',
    'Họ và Tên': 'Thu Ngân 01',
    'Phân quyền': 'Nhân viên',
    Email: 'thungan@gmail.com',
    'Số điện thoại': '0912345678',
  },
];

const mockOtpTable = new Map<string, any>();

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
    },
  })),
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
        };
      }
      if (table === 'auth_otp_codes') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({ data: mockOtpTable.get(val) || null, error: null }),
            }),
          }),
          upsert: async (payload: any) => {
            mockOtpTable.set(payload.username, payload);
            return { data: payload, error: null };
          },
          delete: () => ({
            eq: async (_col: string, val: string) => {
              mockOtpTable.delete(val);
              return { error: null };
            },
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        upsert: async () => ({ data: null, error: null }),
      };
    },
  }),
}));

import { NextRequest } from 'next/server';
import { POST as forgotPasswordPOST } from '@/app/api/auth/forgot-password/route';
import { POST as changePasswordPOST } from '@/app/api/auth/change-password/route';
import { memoryOtpStore } from '@/lib/supabase/passwordSync';

describe('Luồng Quên mật khẩu (OTP Hash SHA-256 trong auth_otp_codes) & Đổi mật khẩu (Bắt buộc Auth)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOtpTable.clear();
    memoryOtpStore.clear();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
    mockGetAuthenticatedStaff.mockResolvedValue({
      id: 'u1',
      email: 'thungan@h2.com',
      user_metadata: { username: 'thungan', role: 'Nhân viên' },
    });
    mockGetStaffRole.mockResolvedValue({ role: 'Nhân viên', isAdmin: false, username: 'thungan' });
  });

  it('Quên mật khẩu: Sinh OTP crypto.randomInt -> Lưu hash SHA-256 vào auth_otp_codes -> Xác thực & đổi mật khẩu', async () => {
    const fixedOtp = 654321;
    const randomIntSpy = vi.spyOn(crypto, 'randomInt').mockImplementation((() => fixedOtp) as any);

    const req1 = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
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
    expect(json1.username).toBe('thungan');
    expect(json1.otpPreview).toBeUndefined();

    // Đảm bảo DB & memoryOtpStore KHÔNG lưu OTP plaintext mà lưu SHA-256 hash
    const dbOtpRow = mockOtpTable.get('thungan');
    expect(dbOtpRow).toBeDefined();
    expect(dbOtpRow.otp_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(dbOtpRow.otp_hash).not.toContain(String(fixedOtp));

    const storedRecord = memoryOtpStore.get('thungan');
    expect(storedRecord).toBeDefined();
    expect((storedRecord as any).otp).toBeUndefined();
    expect(storedRecord!.otpHash).toMatch(/^[a-f0-9]{64}$/);

    randomIntSpy.mockRestore();

    // Nhập sai OTP -> bị chặn 400 và tăng failed_attempts
    const reqWrongOtp = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        action: 'verify_otp',
        username: 'thungan',
        otp: '000000',
      }),
    });
    const resWrongOtp = await forgotPasswordPOST(reqWrongOtp);
    expect(resWrongOtp.status).toBe(400);
    expect(mockOtpTable.get('thungan')?.failed_attempts).toBe(1);

    // Nhập đúng OTP -> thành công
    const req2 = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        action: 'verify_otp',
        username: 'thungan',
        otp: String(fixedOtp),
      }),
    });
    const res2 = await forgotPasswordPOST(req2);
    const json2 = await res2.json();
    expect(res2.status).toBe(200);
    expect(json2.success).toBe(true);

    // Nhập 2 lần mật khẩu mới không khớp -> bị chặn
    const reqMismatch = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        action: 'reset_password',
        username: 'thungan',
        otp: String(fixedOtp),
        newPassword: 'NewPassword999!',
        confirmPassword: 'MismatchPassword!',
      }),
    });
    const resMismatch = await forgotPasswordPOST(reqMismatch);
    expect(resMismatch.status).toBe(400);

    // Nhập đúng -> đổi mật khẩu qua Supabase Auth & xóa OTP khỏi DB
    const req3 = new NextRequest('http://localhost:3000/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        action: 'reset_password',
        username: 'thungan',
        otp: String(fixedOtp),
        newPassword: 'NewPassword999!',
        confirmPassword: 'NewPassword999!',
      }),
    });
    const res3 = await forgotPasswordPOST(req3);
    const json3 = await res3.json();
    expect(res3.status).toBe(200);
    expect(json3.success).toBe(true);
    expect(mockUpdateUserById).toHaveBeenCalled();
    expect(mockOtpTable.has('thungan')).toBe(false);
  });

  it('Sửa tài khoản / Đổi mật khẩu: Bắt buộc đăng nhập, đúng mật khẩu hiện tại qua Supabase Auth và khớp 2 lần mật khẩu mới', async () => {
    // 1. Nhập sai mật khẩu hiện tại (Supabase Auth từ chối) -> bị từ chối HTTP 401
    mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Invalid login credentials' } });
    mockSignInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Invalid login credentials' } });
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

    // 2. Nhập 2 lần mật khẩu mới lệch nhau -> bị từ chối HTTP 400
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

    // 3. Đăng nhập hợp lệ + đúng mật khẩu hiện tại qua Supabase Auth -> thành công HTTP 200
    mockSignInWithPassword.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null });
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
    expect(mockUpdateUserById).toHaveBeenCalled();
  });
});
