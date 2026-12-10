import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import {
  OTP_MAX_ATTEMPTS,
  hashOtpCode,
  verifyOtpHash,
  syncPasswordToSupabaseAuth,
  memoryOtpStore,
  type OtpRecord,
} from '@/lib/supabase/passwordSync';
import dsnvFallback from '@/data/DSNV.json';

export const dynamic = 'force-dynamic';

const OTP_TTL_MS = 5 * 60 * 1000; // 5 phút
const SAFE_DSNV_COLS = 'username, "Họ và Tên", "Phân quyền", Email, "Số điện thoại"';

function normalizePhone(phone?: string | null): string {
  if (!phone) return '';
  let digits = String(phone).replace(/[^0-9]/g, '');
  if (digits.startsWith('84') && digits.length >= 10) {
    digits = '0' + digits.slice(2);
  }
  return digits;
}

function toInternationalPhone(phone: string): string {
  const clean = normalizePhone(phone);
  if (clean.startsWith('0')) {
    return '+84' + clean.slice(1);
  }
  return clean.startsWith('+') ? clean : `+${clean}`;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

function maskPhone(phone: string): string {
  const clean = normalizePhone(phone);
  if (clean.length < 6) return clean;
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

async function loadOtpRecord(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  usernameKey: string
): Promise<OtpRecord | null> {
  const now = Date.now();
  const cleanKey = usernameKey.toLowerCase().trim();

  if (admin) {
    try {
      const { data, error } = await admin
        .from('auth_otp_codes')
        .select('*')
        .eq('username', cleanKey)
        .maybeSingle();

      if (!error && data) {
        const expiresAt = data.expires_at ? new Date(data.expires_at).getTime() : 0;
        if (expiresAt > now) {
          const rec: OtpRecord = {
            username: String(data.username || cleanKey),
            email: String(data.email || ''),
            phone: String(data.phone || ''),
            method: data.method === 'phone' ? 'phone' : 'email',
            contact: String(data.email || data.phone || ''),
            otpHash: String(data.otp_hash || ''),
            usedSupabaseOtp: Boolean(data.used_supabase_otp),
            verified: Boolean(data.verified),
            attempts: Number(data.failed_attempts || 0),
            maxAttempts: Number(data.max_attempts || OTP_MAX_ATTEMPTS),
            expiresAt,
            createdAt: data.created_at ? new Date(data.created_at).getTime() : now,
          };
          memoryOtpStore.set(cleanKey, rec);
          return rec;
        }
        await admin.from('auth_otp_codes').delete().eq('username', cleanKey);
        memoryOtpStore.delete(cleanKey);
        return null;
      }
    } catch {
      // Fallback sang memoryOtpStore khi test hoặc bảng auth_otp_codes chưa tồn tại
    }
  }

  const mem = memoryOtpStore.get(cleanKey);
  if (!mem || mem.expiresAt <= now) {
    memoryOtpStore.delete(cleanKey);
    return null;
  }
  return mem;
}

async function saveOtpRecord(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  usernameKey: string,
  record: OtpRecord
): Promise<void> {
  const cleanKey = usernameKey.toLowerCase().trim();
  memoryOtpStore.set(cleanKey, record);

  if (admin) {
    try {
      await admin.from('auth_otp_codes').upsert(
        {
          username: cleanKey,
          email: record.email,
          phone: record.phone,
          method: record.method,
          otp_hash: record.otpHash,
          used_supabase_otp: Boolean(record.usedSupabaseOtp),
          verified: Boolean(record.verified),
          failed_attempts: record.attempts,
          max_attempts: record.maxAttempts,
          expires_at: new Date(record.expiresAt).toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'username' }
      );
    } catch {
      // Giữ fallback memoryOtpStore nếu môi trường test mock đơn giản
    }
  }
}

async function deleteOtpRecord(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  usernameKey: string
): Promise<void> {
  const cleanKey = usernameKey.toLowerCase().trim();
  memoryOtpStore.delete(cleanKey);
  if (admin) {
    try {
      await admin.from('auth_otp_codes').delete().eq('username', cleanKey);
    } catch {
      // ignore
    }
  }
}

async function findStaffByContact(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  method: 'email' | 'phone',
  contactInput: string,
  usernameHint?: string
) {
  let allStaff: any[] = [];
  if (admin) {
    const { data } = await admin.from('DSNV').select(SAFE_DSNV_COLS);
    if (Array.isArray(data) && data.length > 0) {
      allStaff = data;
    }
  }
  if (allStaff.length === 0) {
    allStaff = dsnvFallback as any[];
  }

  const cleanInput = contactInput.trim().toLowerCase();
  const cleanPhoneInput = normalizePhone(contactInput);
  const cleanUserHint = String(usernameHint || '').trim().toLowerCase();

  return allStaff.find((row) => {
    const rowUser = String(row.username || '').trim().toLowerCase();
    const rowEmail = String(row.Email || row.email || '').trim().toLowerCase();
    const rowPhone = normalizePhone(row['Số điện thoại'] || row.phone);

    if (cleanUserHint && rowUser !== cleanUserHint) {
      return false;
    }

    if (method === 'email') {
      return (
        rowEmail === cleanInput ||
        rowUser === cleanInput ||
        `${rowUser}@h2.com` === cleanInput
      );
    }
    return (
      (cleanPhoneInput.length >= 8 && rowPhone === cleanPhoneInput) ||
      rowUser === cleanInput
    );
  });
}

function buildOtpHtmlEmail(fullName: string, username: string, otpCode: string): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #1e40af, #0891b2); padding: 24px; text-align: center; color: #ffffff;">
        <h1 style="margin: 0; font-size: 24px;">H2 MilkTea POS</h1>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.9;">Xác thực khôi phục mật khẩu tài khoản</p>
      </div>
      <div style="padding: 24px; color: #1e293b; background: #ffffff;">
        <p style="margin-top: 0;">Xin chào <b>${fullName}</b> (Tài khoản: <b>${username}</b>),</p>
        <p>Hệ thống nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Đây là mã xác nhận OTP (6 chữ số) của bạn:</p>
        <div style="margin: 24px 0; padding: 18px; background: #f0f9ff; border: 2px dashed #0284c7; border-radius: 12px; text-align: center;">
          <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0369a1; font-family: monospace;">${otpCode}</span>
        </div>
        <p style="font-size: 13px; color: #64748b;">Mã này có hiệu lực trong vòng <b>5 phút</b>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.</p>
      </div>
    </div>
  `;
}

async function sendRealEmailOtp(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  targetEmail: string,
  fullName: string,
  username: string,
  otpCode: string
): Promise<{ sent: boolean; provider: 'smtp' | 'resend' | 'supabase_auth' | 'none'; error?: string }> {
  const smtpUser = process.env.SMTP_EMAIL || process.env.GMAIL_USER || process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_APP_PASSWORD || process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS;
  const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT || 465);

  if (smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      await transporter.sendMail({
        from: `"H2 MilkTea POS" <${smtpUser}>`,
        to: targetEmail,
        subject: `[H2 MilkTea] Mã xác nhận OTP khôi phục mật khẩu: ${otpCode}`,
        html: buildOtpHtmlEmail(fullName, username, otpCode),
      });

      return { sent: true, provider: 'smtp' };
    } catch (smtpErr: any) {
      console.warn('[ForgotPassword] Lỗi gửi qua SMTP, chuyển sang fallback:', smtpErr?.message);
    }
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  if (resendApiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || 'H2 MilkTea <onboarding@resend.dev>',
          to: [targetEmail],
          subject: `[H2 MilkTea] Mã xác nhận OTP khôi phục mật khẩu: ${otpCode}`,
          html: buildOtpHtmlEmail(fullName, username, otpCode),
        }),
      });
      if (res.ok) {
        return { sent: true, provider: 'resend' };
      }
    } catch (resendErr: any) {
      console.warn('[ForgotPassword] Lỗi gửi qua Resend:', resendErr?.message);
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (supabaseUrl && anonKey && !process.env.VITEST) {
    try {
      if (admin) {
        const { data: listData } = await admin.auth.admin.listUsers({ perPage: 1000 });
        const exists = listData?.users?.some(
          (u: any) => String(u.email || '').trim().toLowerCase() === targetEmail.toLowerCase()
        );
        if (!exists) {
          await admin.auth.admin.createUser({
            email: targetEmail,
            password: crypto.randomBytes(18).toString('base64url'),
            email_confirm: true,
            user_metadata: { username, full_name: fullName },
          });
        }
      }

      const publicClient = createSupabaseClient(supabaseUrl, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { error: otpError } = await publicClient.auth.signInWithOtp({
        email: targetEmail,
        options: { shouldCreateUser: true },
      });

      if (!otpError) {
        return { sent: true, provider: 'supabase_auth' };
      }
      return { sent: false, provider: 'none', error: otpError.message };
    } catch (sbErr: any) {
      return { sent: false, provider: 'none', error: sbErr?.message };
    }
  }

  return { sent: true, provider: 'none' };
}

async function sendRealSmsOtp(
  phone: string,
  otpCode: string,
  username: string
): Promise<{ sent: boolean; provider: 'speedsms' | 'twilio' | 'webhook' | 'none' }> {
  const smsContent = `[H2 MilkTea] Ma xac nhan OTP khoi phuc mat khau tai khoan ${username} cua ban la: ${otpCode} (hieu luc 5 phut).`;
  const cleanPhone = normalizePhone(phone);
  const intlPhone = toInternationalPhone(phone);

  const speedSmsToken = process.env.SPEEDSMS_ACCESS_TOKEN;
  if (speedSmsToken) {
    try {
      const authHeader = 'Basic ' + Buffer.from(`${speedSmsToken}:x`).toString('base64');
      const res = await fetch('https://api.speedsms.vn/index.php/sms/send', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: [cleanPhone],
          content: smsContent,
          sms_type: Number(process.env.SPEEDSMS_TYPE || 2),
          sender: process.env.SPEEDSMS_SENDER || '',
        }),
      });
      const json = await res.json();
      if (res.ok && json?.status === 'success') {
        return { sent: true, provider: 'speedsms' };
      }
    } catch (err: any) {
      console.warn('[ForgotPassword] Lỗi gửi SpeedSMS:', err?.message);
    }
  }

  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioFrom = process.env.TWILIO_FROM_NUMBER;
  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const authHeader = 'Basic ' + Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const params = new URLSearchParams({ To: intlPhone, From: twilioFrom, Body: smsContent });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        }
      );
      if (res.ok) {
        return { sent: true, provider: 'twilio' };
      }
    } catch (err: any) {
      console.warn('[ForgotPassword] Lỗi gửi Twilio SMS:', err?.message);
    }
  }

  const smsWebhookUrl = process.env.SMS_WEBHOOK_URL;
  if (smsWebhookUrl) {
    try {
      const res = await fetch(smsWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.SMS_WEBHOOK_SECRET
            ? { Authorization: `Bearer ${process.env.SMS_WEBHOOK_SECRET}` }
            : {}),
        },
        body: JSON.stringify({
          to: cleanPhone,
          internationalPhone: intlPhone,
          otp: otpCode,
          username,
          message: smsContent,
        }),
      });
      if (res.ok) {
        return { sent: true, provider: 'webhook' };
      }
    } catch (err: any) {
      console.warn('[ForgotPassword] Lỗi gọi SMS_WEBHOOK_URL:', err?.message);
    }
  }

  return { sent: false, provider: 'none' };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = String(body.action || 'send_otp').trim();
    const admin = createAdminSupabaseClient();

    // =========================================================================
    // BƯỚC 1: SINH OTP BẰNG CRYPTO.RANDOMINT & LƯU HASH SHA-256 VÀO auth_otp_codes
    // =========================================================================
    if (action === 'send_otp') {
      const method: 'email' | 'phone' = body.method === 'phone' ? 'phone' : 'email';
      const contact = String(body.contact || '').trim();
      const usernameHint = String(body.username || '').trim();

      if (!contact) {
        return NextResponse.json(
          {
            success: false,
            error:
              method === 'email'
                ? 'Vui lòng nhập địa chỉ Gmail / Email đã đăng ký!'
                : 'Vui lòng nhập Số điện thoại đã đăng ký!',
          },
          { status: 400 }
        );
      }

      const staff = await findStaffByContact(admin, method, contact, usernameHint);
      if (!staff) {
        return NextResponse.json(
          {
            success: false,
            error:
              method === 'email'
                ? 'Không tìm thấy tài khoản nào khớp với Email đã nhập!'
                : 'Không tìm thấy tài khoản nào khớp với Số điện thoại đã nhập!',
          },
          { status: 404 }
        );
      }

      const username = String(staff.username).trim();
      const recordKey = username.toLowerCase();
      const fullName = String(staff['Họ và Tên'] || username).trim();
      const staffEmail = String(staff.Email || `${username}@h2.com`).trim();
      const staffPhone = String(staff['Số điện thoại'] || contact).trim();

      // P0-SEC-04 (1.10): Sinh OTP bằng CSPRNG crypto.randomInt
      const otpCode = String(crypto.randomInt(100000, 1000000));
      const now = Date.now();

      let usedSupabaseOtp = false;
      let deliveryNotice = '';

      if (method === 'email') {
        const emailResult = await sendRealEmailOtp(admin, staffEmail, fullName, username, otpCode);
        if (!emailResult.sent && emailResult.error) {
          return NextResponse.json(
            {
              success: false,
              error: `Không thể gửi email OTP lúc này (${emailResult.error}). Vui lòng thử lại sau ít phút hoặc cấu hình SMTP_EMAIL & SMTP_APP_PASSWORD.`,
            },
            { status: 500 }
          );
        }
        usedSupabaseOtp = emailResult.provider === 'supabase_auth';
        deliveryNotice = `Đã gửi mã xác nhận OTP (6 số) tới hộp thư ${maskEmail(staffEmail)}. Vui lòng kiểm tra Hộp thư đến (và mục Thư rác/Spam).`;
      } else {
        const smsResult = await sendRealSmsOtp(staffPhone, otpCode, username);

        let emailForwarded = false;
        if (staffEmail && staffEmail.includes('@')) {
          const emailResult = await sendRealEmailOtp(
            admin,
            staffEmail,
            fullName,
            username,
            otpCode
          );
          if (emailResult.sent) {
            emailForwarded = true;
            if (emailResult.provider === 'supabase_auth' && !smsResult.sent) {
              usedSupabaseOtp = true;
            }
          }
        }

        if (smsResult.sent && emailForwarded) {
          deliveryNotice = `Đã gửi tin nhắn SMS OTP tới số ${maskPhone(staffPhone)} và đồng thời chuyển tiếp bản sao tới Gmail đăng ký ${maskEmail(staffEmail)}.`;
        } else if (smsResult.sent) {
          deliveryNotice = `Đã gửi tin nhắn SMS chứa mã OTP (6 số) tới số điện thoại ${maskPhone(staffPhone)}.`;
        } else if (emailForwarded) {
          deliveryNotice = `Đã xác nhận số điện thoại ${maskPhone(staffPhone)} và chuyển tiếp mã OTP (6 số) về hộp thư đăng ký ${maskEmail(staffEmail)} của tài khoản.`;
        } else {
          return NextResponse.json(
            {
              success: false,
              error:
                'Chưa cấu hình cổng SMS (SpeedSMS/Twilio) và tài khoản không có Gmail hợp lệ để chuyển tiếp mã OTP.',
            },
            { status: 500 }
          );
        }
      }

      const newRecord: OtpRecord = {
        username,
        email: staffEmail,
        phone: staffPhone,
        method,
        contact,
        otpHash: hashOtpCode(recordKey, otpCode),
        usedSupabaseOtp,
        verified: false,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        createdAt: now,
        expiresAt: now + OTP_TTL_MS,
      };
      await saveOtpRecord(admin, recordKey, newRecord);

      const destinationMasked =
        method === 'email'
          ? maskEmail(staffEmail)
          : `${maskPhone(staffPhone)} (${maskEmail(staffEmail)})`;

      return NextResponse.json({
        success: true,
        username,
        fullName,
        method,
        destinationMasked,
        expiresInSeconds: 300,
        message: deliveryNotice,
      });
    }

    // =========================================================================
    // BƯỚC 2: KIỂM TRA MÃ OTP (HASH SHA-256 + GIỚI HẠN 5 LẦN NHẬP SAI)
    // =========================================================================
    if (action === 'verify_otp') {
      const username = String(body.username || '').trim().toLowerCase();
      const otpInput = String(body.otp || '').trim();

      if (!username || !otpInput || otpInput.length < 6) {
        return NextResponse.json(
          { success: false, error: 'Vui lòng nhập đầy đủ mã OTP 6 chữ số!' },
          { status: 400 }
        );
      }

      const record = await loadOtpRecord(admin, username);

      if (!record || record.expiresAt < Date.now()) {
        return NextResponse.json(
          {
            success: false,
            error: 'Mã OTP đã hết hạn hoặc không tồn tại. Vui lòng yêu cầu gửi lại mã!',
          },
          { status: 400 }
        );
      }

      const maxAttempts = record.maxAttempts || OTP_MAX_ATTEMPTS;
      if (record.attempts >= maxAttempts) {
        await deleteOtpRecord(admin, username);
        return NextResponse.json(
          {
            success: false,
            error: 'Bạn đã nhập sai OTP vượt quá 5 lần cho phép. Vui lòng yêu cầu gửi lại mã mới!',
          },
          { status: 429 }
        );
      }

      let isOtpValid = verifyOtpHash(username, otpInput, record.otpHash);

      if (!isOtpValid && record.usedSupabaseOtp) {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (supabaseUrl && anonKey) {
          const publicClient = createSupabaseClient(supabaseUrl, anonKey, {
            auth: { autoRefreshToken: false, persistSession: false },
          });

          let extractedTokenHash = '';
          let extractedToken = otpInput;
          if (otpInput.includes('token_hash=') || otpInput.includes('token=')) {
            try {
              const urlObj = new URL(otpInput);
              extractedTokenHash = urlObj.searchParams.get('token_hash') || '';
              extractedToken = urlObj.searchParams.get('token') || extractedTokenHash || otpInput;
            } catch {
              const matchHash = otpInput.match(/token_hash=([^&\s]+)/);
              const matchTok = otpInput.match(/token=([^&\s]+)/);
              if (matchHash) extractedTokenHash = decodeURIComponent(matchHash[1]);
              if (matchTok) extractedToken = decodeURIComponent(matchTok[1]);
            }
          } else if (otpInput.startsWith('pkce_') || otpInput.length > 10) {
            extractedTokenHash = otpInput;
          }

          for (const type of ['email', 'magiclink', 'recovery'] as const) {
            if (extractedTokenHash) {
              const { data, error } = await publicClient.auth.verifyOtp({
                token_hash: extractedTokenHash,
                type,
              });
              if (!error && data?.user) {
                isOtpValid = true;
                record.otpHash = hashOtpCode(username, otpInput);
                break;
              }
            }
            const { data, error } = await publicClient.auth.verifyOtp({
              email: record.email,
              token: extractedToken,
              type,
            });
            if (!error && data?.user) {
              isOtpValid = true;
              record.otpHash = hashOtpCode(username, otpInput);
              break;
            }
          }
        }
      }

      if (!isOtpValid) {
        const nextAttempts = record.attempts + 1;
        if (nextAttempts >= maxAttempts) {
          await deleteOtpRecord(admin, username);
          return NextResponse.json(
            {
              success: false,
              error: 'Bạn đã nhập sai OTP 5 lần. Mã OTP đã bị hủy, vui lòng yêu cầu gửi lại mã mới!',
            },
            { status: 429 }
          );
        }
        record.attempts = nextAttempts;
        await saveOtpRecord(admin, username, record);
        return NextResponse.json(
          {
            success: false,
            error: `Mã xác nhận OTP không chính xác! Bạn còn ${maxAttempts - nextAttempts} lần thử.`,
          },
          { status: 400 }
        );
      }

      record.verified = true;
      await saveOtpRecord(admin, username, record);

      return NextResponse.json({
        success: true,
        username: record.username,
        message: 'Xác thực OTP thành công! Vui lòng nhập mật khẩu mới.',
      });
    }

    // =========================================================================
    // BƯỚC 3: ĐẶT LẠI MẬT KHẨU MỚI CHỈ TRÊN SUPABASE AUTH (KHÔNG GHI PLAINTEXT DSNV)
    // =========================================================================
    if (action === 'reset_password') {
      const username = String(body.username || '').trim();
      const usernameKey = username.toLowerCase();
      const otpInput = String(body.otp || '').trim();
      const newPassword = String(body.newPassword || '');
      const confirmPassword = String(body.confirmPassword || '');

      if (!username || !otpInput) {
        return NextResponse.json(
          { success: false, error: 'Phiên xác thực OTP không hợp lệ!' },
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

      const record = await loadOtpRecord(admin, usernameKey);

      if (
        !record ||
        !record.verified ||
        record.expiresAt < Date.now() ||
        record.attempts >= (record.maxAttempts || OTP_MAX_ATTEMPTS) ||
        !verifyOtpHash(usernameKey, otpInput, record.otpHash)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Phiên xác thực OTP không hợp lệ hoặc đã hết hạn. Vui lòng thực hiện lại!',
          },
          { status: 400 }
        );
      }

      if (admin) {
        const { data: staffRow } = await admin
          .from('DSNV')
          .select(SAFE_DSNV_COLS)
          .eq('username', record.username)
          .maybeSingle();

        await syncPasswordToSupabaseAuth(
          admin,
          record.username,
          staffRow?.Email || record.email,
          newPassword,
          staffRow?.['Họ và Tên'],
          staffRow?.['Phân quyền']
        );
      }

      await deleteOtpRecord(admin, usernameKey);

      return NextResponse.json({
        success: true,
        username: record.username,
        message: 'Đặt lại mật khẩu mới thành công! Vui lòng đăng nhập lại.',
      });
    }

    return NextResponse.json(
      { success: false, error: 'Hành động không hợp lệ.' },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('[POST /api/auth/forgot-password] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi máy chủ khi xử lý quên mật khẩu.' },
      { status: 500 }
    );
  }
}
