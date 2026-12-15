import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff, getStaffRole } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export interface SessionHistoryItem {
  sessionId: string;
  userId: string;
  username?: string;
  deviceName: string;
  deviceType: 'Desktop' | 'Mobile' | 'Tablet';
  userAgent: string;
  ipAddress: string;
  loginAt: number;
  lastActiveAt: number;
  status: 'active' | 'logged_out' | 'revoked_by_new_login' | 'revoked_by_admin';
  revokedAt?: number;
  revokedReason?: string;
}

const MAX_SESSION_HISTORY = 25;
const SETTINGS_KEY = 'system_features_config';
const SESSION_HISTORY_PREFIX = 'user_session_history:';

function parseUserAgentToVietnameseDevice(uaRaw: string): {
  deviceName: string;
  deviceType: 'Desktop' | 'Mobile' | 'Tablet';
} {
  const ua = String(uaRaw || '').trim();
  if (!ua) {
    return { deviceName: 'Trình duyệt Web trên Máy tính', deviceType: 'Desktop' };
  }

  let browser = 'Trình duyệt';
  if (/Edg\//i.test(ua)) {
    browser = 'Microsoft Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/CocCoc|coc_coc_browser/i.test(ua)) {
    browser = 'Cốc Cốc';
  } else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) {
    browser = 'Chrome';
  } else if (/Firefox\//i.test(ua)) {
    browser = 'Firefox';
  } else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) {
    browser = 'Safari';
  }

  let os = 'Thiết bị khác';
  let deviceType: 'Desktop' | 'Mobile' | 'Tablet' = 'Desktop';

  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'Tablet';
    if (/iPad/i.test(ua)) os = 'iPad (iPadOS)';
    else if (/Android/i.test(ua)) os = 'Máy tính bảng Android';
    else os = 'Máy tính bảng';
  } else if (/iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = 'Mobile';
    if (/iPhone/i.test(ua)) os = 'iPhone (iOS)';
    else if (/Android/i.test(ua)) os = 'Điện thoại Android';
    else os = 'Điện thoại di động';
  } else {
    deviceType = 'Desktop';
    if (/Windows NT 10\.0/i.test(ua)) os = 'Windows 10/11';
    else if (/Windows NT/i.test(ua)) os = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/CrOS/i.test(ua)) os = 'ChromeOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    else os = 'Máy tính';
  }

  return {
    deviceName: `${browser} trên ${os}`,
    deviceType,
  };
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return '127.0.0.1';
}

function isSameAuthIdentity(
  staff: { id?: string; email?: string; user_metadata?: Record<string, any>; username?: string },
  targetUser: { id?: string; email?: string; user_metadata?: Record<string, any> }
): boolean {
  if (staff.id && targetUser.id && staff.id === targetUser.id) return true;
  const staffUsername = String(
    staff.user_metadata?.username || (staff as any).username || (staff.email || '').split('@')[0] || ''
  )
    .toLowerCase()
    .trim();
  const targetUsername = String(
    targetUser.user_metadata?.username || (targetUser.email || '').split('@')[0] || ''
  )
    .toLowerCase()
    .trim();
  if (staffUsername && targetUsername && staffUsername === targetUsername) return true;

  const staffEmail = String(staff.email || '').toLowerCase().trim();
  const targetEmail = String(targetUser.email || '').toLowerCase().trim();
  return Boolean(staffEmail && targetEmail && staffEmail === targetEmail);
}

async function getServerEnforceSingleSessionFlag(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  clientFallback?: boolean
): Promise<boolean> {
  try {
    const { data, error } = await admin
      .from('app_settings')
      .select('value')
      .eq('key', SETTINGS_KEY)
      .maybeSingle();

    if (!error && data?.value && typeof data.value === 'object') {
      const flags = (data.value as any).flags;
      if (flags && typeof flags.enforce_single_device_session === 'boolean') {
        return flags.enforce_single_device_session;
      }
    }
  } catch {
    // Bỏ qua lỗi đọc app_settings
  }
  return typeof clientFallback === 'boolean' ? clientFallback : true;
}

async function resolveAuthUser(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  userId?: string | null,
  username?: string | null
): Promise<any | null> {
  const cleanUserId = String(userId || '').trim();
  const cleanUsername = String(username || '').trim().toLowerCase();

  if (cleanUserId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanUserId)) {
    const { data } = await admin.auth.admin.getUserById(cleanUserId);
    if (data?.user) return data.user;
  }

  const lookupKey = cleanUsername || cleanUserId.toLowerCase();
  if (!lookupKey) return null;

  const targetEmail = lookupKey.includes('@') ? lookupKey : `${lookupKey}@h2.com`;
  const { data: listData } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const users = listData?.users || [];

  return (
    users.find((u) => {
      const emailLower = String(u.email || '').toLowerCase();
      const emailPrefix = emailLower.split('@')[0];
      const metaUser = String(u.user_metadata?.username || '').toLowerCase();
      return (
        u.id === cleanUserId ||
        emailLower === targetEmail ||
        emailPrefix === lookupKey ||
        (metaUser && metaUser === lookupKey)
      );
    }) || null
  );
}

function mergeSessionHistoryItems(
  primary: SessionHistoryItem[],
  secondary: SessionHistoryItem[]
): SessionHistoryItem[] {
  const map = new Map<string, SessionHistoryItem>();
  for (const item of secondary) {
    if (item?.sessionId) map.set(item.sessionId, item);
  }
  for (const item of primary) {
    if (item?.sessionId) map.set(item.sessionId, item);
  }
  return Array.from(map.values());
}

function normalizeUserSessionHistory(
  user: any,
  externalHistory?: SessionHistoryItem[] | null
): SessionHistoryItem[] {
  const meta = user?.user_metadata || {};
  const legacyMetaHistory: SessionHistoryItem[] = Array.isArray(meta.session_history)
    ? [...meta.session_history]
    : [];
  const rawHistory: SessionHistoryItem[] = Array.isArray(externalHistory)
    ? mergeSessionHistoryItems(externalHistory, legacyMetaHistory)
    : legacyMetaHistory;

  if (meta.active_session_id && !rawHistory.some((s) => s.sessionId === meta.active_session_id)) {
    const parsed = parseUserAgentToVietnameseDevice(meta.active_device || '');
    const emailPrefix = String(user.email || '').split('@')[0];
    rawHistory.unshift({
      sessionId: String(meta.active_session_id),
      userId: user.id,
      username: meta.username || emailPrefix,
      deviceName: parsed.deviceName,
      deviceType: parsed.deviceType,
      userAgent: String(meta.active_device || ''),
      ipAddress: '127.0.0.1',
      loginAt: Number(meta.last_session_at) || Date.now(),
      lastActiveAt: Number(meta.last_session_at) || Date.now(),
      status: 'active',
    });
  }

  return rawHistory.sort((a, b) => (b.loginAt || 0) - (a.loginAt || 0)).slice(0, MAX_SESSION_HISTORY);
}

async function loadUserSessionHistory(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  user: any
): Promise<SessionHistoryItem[]> {
  let externalHistory: SessionHistoryItem[] | null = null;
  try {
    const { data, error } = await admin
      .from('app_settings')
      .select('value')
      .eq('key', `${SESSION_HISTORY_PREFIX}${user.id}`)
      .maybeSingle();

    if (!error && Array.isArray(data?.value)) {
      externalHistory = data.value as SessionHistoryItem[];
    }
  } catch {
    // Fallback an toàn về user_metadata nếu bảng/mock chưa hỗ trợ
  }

  return normalizeUserSessionHistory(user, externalHistory);
}

async function loadAllSessionHistories(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>
): Promise<Map<string, SessionHistoryItem[]>> {
  const map = new Map<string, SessionHistoryItem[]>();
  try {
    const query = admin.from('app_settings').select('key, value') as any;
    if (typeof query?.like === 'function') {
      const { data, error } = await query.like('key', `${SESSION_HISTORY_PREFIX}%`);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const key = String(row?.key || '');
          if (key.startsWith(SESSION_HISTORY_PREFIX) && Array.isArray(row?.value)) {
            map.set(key.slice(SESSION_HISTORY_PREFIX.length), row.value as SessionHistoryItem[]);
          }
        }
      }
    }
  } catch {
    // Fallback đọc từ user_metadata khi chạy trên mock đơn giản
  }
  return map;
}

async function saveUserSessionHistory(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  userId: string,
  history: SessionHistoryItem[]
): Promise<boolean> {
  try {
    const table = admin.from('app_settings') as any;
    if (typeof table?.upsert !== 'function') {
      return false;
    }

    const { error } = await table.upsert(
      {
        key: `${SESSION_HISTORY_PREFIX}${userId}`,
        value: history,
        updated_by: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Bạn cần đăng nhập hợp lệ để đăng ký phiên làm việc.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { userId, username, sessionId, deviceInfo, enforceSingleSession } = body;

    if ((!userId && !username) || !sessionId) {
      return NextResponse.json(
        { success: false, error: 'Thiếu thông tin userId/username hoặc sessionId' },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    if (!admin) {
      return NextResponse.json(
        { success: false, error: 'Không thể khởi tạo kết nối máy chủ' },
        { status: 500 }
      );
    }

    const targetUser = await resolveAuthUser(admin, userId, username);
    if (!targetUser) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy người dùng' }, { status: 404 });
    }

    const staffRole = await getStaffRole(admin, staff);
    if (!staffRole.isAdmin && !isSameAuthIdentity(staff, targetUser)) {
      return NextResponse.json(
        { success: false, error: 'Không được phép thao tác phiên đăng nhập của tài khoản khác.' },
        { status: 403 }
      );
    }

    const enforceSingle = await getServerEnforceSingleSessionFlag(admin, enforceSingleSession);
    const now = Date.now();
    const ipAddress = getClientIp(request);
    const parsedDevice = parseUserAgentToVietnameseDevice(deviceInfo || '');
    const resolvedUsername =
      String(username || targetUser.user_metadata?.username || String(targetUser.email || '').split('@')[0]).trim();

    const currentMeta = targetUser.user_metadata || {};
    let history = await loadUserSessionHistory(admin, targetUser);

    if (enforceSingle) {
      history = history.map((item) => {
        if (item.status === 'active' && item.sessionId !== sessionId) {
          return {
            ...item,
            status: 'revoked_by_new_login',
            revokedAt: now,
            revokedReason: `Đăng nhập trên thiết bị mới (${parsedDevice.deviceName})`,
          };
        }
        return item;
      });
    }

    const existingIdx = history.findIndex((item) => item.sessionId === sessionId);
    const newSessionItem: SessionHistoryItem = {
      sessionId,
      userId: targetUser.id,
      username: resolvedUsername,
      deviceName: parsedDevice.deviceName,
      deviceType: parsedDevice.deviceType,
      userAgent: String(deviceInfo || ''),
      ipAddress,
      loginAt: existingIdx >= 0 ? history[existingIdx].loginAt : now,
      lastActiveAt: now,
      status: 'active',
    };

    if (existingIdx >= 0) {
      history[existingIdx] = newSessionItem;
    } else {
      history.unshift(newSessionItem);
    }

    history = history.sort((a, b) => (b.loginAt || 0) - (a.loginAt || 0)).slice(0, MAX_SESSION_HISTORY);

    // Lưu lịch sử thiết bị vào app_settings để tránh phình user_metadata / JWT Cookie (gây lỗi HTTP 494 trên Vercel)
    const savedExternal = await saveUserSessionHistory(admin, targetUser.id, history);

    const updatedMeta = {
      ...currentMeta,
      username: resolvedUsername,
      active_session_id: sessionId,
      active_device: parsedDevice.deviceName,
      last_session_at: now,
      session_history: savedExternal ? null : history,
    };

    const { error: updateError } = await admin.auth.admin.updateUserById(targetUser.id, {
      user_metadata: updatedMeta,
    });

    if (updateError) {
      console.error('Lỗi cập nhật session user_metadata:', updateError);
      return NextResponse.json({ success: false, error: updateError.message }, { status: 500 });
    }

    if (enforceSingle) {
      try {
        const channel = admin.channel(`user-session:${targetUser.id}`);
        await channel.subscribe();
        await channel.send({
          type: 'broadcast',
          event: 'session_revoked',
          payload: {
            activeSessionId: sessionId,
            userId: targetUser.id,
            mode: 'single_enforced',
            deviceInfo: parsedDevice.deviceName,
            revokedAt: now,
          },
        });
        await admin.removeChannel(channel);
      } catch (broadcastErr) {
        console.warn('Lỗi gửi broadcast session_revoked:', broadcastErr);
      }
    }

    return NextResponse.json({
      success: true,
      activeSessionId: sessionId,
      enforceSingle,
      deviceName: parsedDevice.deviceName,
      sessionHistory: history,
    });
  } catch (err: any) {
    console.error('Lỗi API session POST:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Lỗi xử lý phiên đăng nhập' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, valid: false, error: 'Bạn cần đăng nhập để truy cập thông tin phiên.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const userId = searchParams.get('userId');
    const username = searchParams.get('username');
    const sessionId = searchParams.get('sessionId');

    const admin = createAdminSupabaseClient();
    const staffRole = await getStaffRole(admin, staff);

    // CHẾ ĐỘ 2: Admin xem danh sách phiên & lịch sử thiết bị (?action=list)
    if (action === 'list') {
      if (!staffRole.isAdmin) {
        return NextResponse.json(
          { success: false, error: 'Chỉ Quản trị viên (Admin) mới có quyền xem lịch sử phiên toàn hệ thống.' },
          { status: 403 }
        );
      }

      if (!admin) {
        return NextResponse.json({
          success: true,
          enforceSingleDevice: true,
          accounts: [],
        });
      }

      const enforceSingleDevice = await getServerEnforceSingleSessionFlag(admin, true);
      const [{ data: listData, error: listErr }, externalHistories] = await Promise.all([
        admin.auth.admin.listUsers({ perPage: 1000 }),
        loadAllSessionHistories(admin),
      ]);

      if (listErr) {
        return NextResponse.json({ success: false, error: listErr.message }, { status: 500 });
      }

      const filterUsername = String(username || '').trim().toLowerCase();
      const filterUserId = String(userId || '').trim();

      const accounts = (listData?.users || [])
        .map((u) => {
          const emailLower = String(u.email || '').toLowerCase();
          const emailPrefix = emailLower.split('@')[0];
          const resolvedUsername = String(u.user_metadata?.username || emailPrefix).trim();
          const history = normalizeUserSessionHistory(u, externalHistories.get(u.id) || null);
          const activeSessions = history.filter((item) => item.status === 'active');

          return {
            userId: u.id,
            email: u.email || '',
            username: resolvedUsername,
            fullName: String(
              u.user_metadata?.name || u.user_metadata?.full_name || resolvedUsername
            ).trim(),
            role: String(u.user_metadata?.role || 'Nhân viên').trim(),
            activeSessionsCount: activeSessions.length,
            activeDevice: activeSessions[0]?.deviceName || u.user_metadata?.active_device || null,
            lastLoginAt: history[0]?.loginAt || u.user_metadata?.last_session_at || null,
            sessionHistory: history,
          };
        })
        .filter((acc) => {
          if (filterUserId && acc.userId === filterUserId) return true;
          if (filterUsername) {
            return (
              acc.username.toLowerCase() === filterUsername ||
              acc.email.toLowerCase() === `${filterUsername}@h2.com`
            );
          }
          return true;
        });

      return NextResponse.json({
        success: true,
        enforceSingleDevice,
        accounts,
      });
    }

    // CHẾ ĐỘ 1: Client tự kiểm tra phiên của mình (?userId=...&sessionId=...)
    if (!userId && !username) {
      return NextResponse.json({ valid: false, error: 'Thiếu userId' }, { status: 400 });
    }

    if (!admin) {
      return NextResponse.json({ valid: true });
    }

    const targetUser = await resolveAuthUser(admin, userId, username);
    if (!targetUser) {
      return NextResponse.json({ valid: false, error: 'Không tìm thấy người dùng' }, { status: 404 });
    }

    if (!staffRole.isAdmin && !isSameAuthIdentity(staff, targetUser)) {
      return NextResponse.json(
        { valid: false, error: 'Không có quyền kiểm tra phiên của tài khoản khác.' },
        { status: 403 }
      );
    }

    const enforceSingle = await getServerEnforceSingleSessionFlag(admin, true);
    const currentMeta = targetUser.user_metadata || {};
    const activeSessionId = currentMeta.active_session_id;
    const history = await loadUserSessionHistory(admin, targetUser);

    if (sessionId) {
      const matchedSession = history.find((item) => item.sessionId === sessionId);

      if (matchedSession) {
        if (matchedSession.status === 'revoked_by_admin') {
          return NextResponse.json({
            valid: false,
            reason: 'revoked_by_admin',
            activeSessionId,
            message: 'Phiên đăng nhập của bạn đã bị Quản trị viên (Admin) đăng xuất từ xa.',
          });
        }
        if (matchedSession.status === 'revoked_by_new_login') {
          return NextResponse.json({
            valid: false,
            reason: 'revoked_by_new_login',
            activeSessionId,
            message:
              matchedSession.revokedReason ||
              'Tài khoản của bạn đã được đăng nhập trên một thiết bị khác.',
          });
        }
        if (matchedSession.status === 'logged_out') {
          return NextResponse.json({
            valid: false,
            reason: 'logged_out',
            activeSessionId,
            message: 'Phiên đăng nhập này đã kết thúc.',
          });
        }

        if (enforceSingle && activeSessionId && activeSessionId !== sessionId) {
          return NextResponse.json({
            valid: false,
            reason: 'revoked_by_new_login',
            activeSessionId,
            message: 'Tài khoản đã được đăng nhập từ thiết bị khác.',
          });
        }

        const now = Date.now();
        const hasLegacyMetaHistory = Array.isArray(currentMeta.session_history);
        const needsHeartbeat = now - (matchedSession.lastActiveAt || 0) > 60000;
        if (needsHeartbeat) {
          matchedSession.lastActiveAt = now;
        }
        if (needsHeartbeat || hasLegacyMetaHistory) {
          const savedExternal = await saveUserSessionHistory(admin, targetUser.id, history);
          if (!savedExternal || hasLegacyMetaHistory) {
            await admin.auth.admin.updateUserById(targetUser.id, {
              user_metadata: {
                ...currentMeta,
                session_history: savedExternal ? null : history,
              },
            });
          }
        }

        return NextResponse.json({
          valid: true,
          activeSessionId,
          enforceSingle,
        });
      }

      if (enforceSingle && activeSessionId && activeSessionId !== sessionId) {
        return NextResponse.json({
          valid: false,
          reason: 'revoked_by_new_login',
          activeSessionId,
          message: 'Tài khoản đã được đăng nhập từ thiết bị khác.',
        });
      }
    }

    return NextResponse.json({
      valid: true,
      activeSessionId,
      enforceSingle,
    });
  } catch (err: any) {
    console.error('Lỗi API session GET:', err);
    return NextResponse.json({ valid: false, error: 'Lỗi kiểm tra phiên đăng nhập' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Bạn cần đăng nhập để thu hồi phiên đăng nhập.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { userId, username, targetSessionId, revokeAll, revokedByAdmin } = body;

    if (!userId && !username) {
      return NextResponse.json(
        { success: false, error: 'Thiếu thông tin tài khoản cần đăng xuất (userId hoặc username)' },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    if (!admin) {
      return NextResponse.json(
        { success: false, error: 'Chưa cấu hình kết nối Supabase Admin' },
        { status: 500 }
      );
    }

    const targetUser = await resolveAuthUser(admin, userId, username);
    if (!targetUser) {
      return NextResponse.json(
        { success: false, error: 'Không tìm thấy tài khoản trên hệ thống Auth' },
        { status: 404 }
      );
    }

    const staffRole = await getStaffRole(admin, staff);
    const isSelf = isSameAuthIdentity(staff, targetUser);

    if (!staffRole.isAdmin && (!isSelf || Boolean(revokedByAdmin))) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản trị viên (Admin) mới có quyền đăng xuất tài khoản hoặc thiết bị khác.' },
        { status: 403 }
      );
    }

    const now = Date.now();
    const currentMeta = targetUser.user_metadata || {};
    let history = await loadUserSessionHistory(admin, targetUser);
    const nextStatus = revokedByAdmin ? 'revoked_by_admin' : 'logged_out';
    const reasonText = revokedByAdmin
      ? 'Quản trị viên (Admin) đăng xuất thủ công từ xa'
      : 'Người dùng chủ động đăng xuất';

    if (revokeAll) {
      history = history.map((item) => {
        if (item.status === 'active') {
          return {
            ...item,
            status: nextStatus,
            revokedAt: now,
            revokedReason: reasonText,
          };
        }
        return item;
      });
    } else if (targetSessionId) {
      history = history.map((item) => {
        if (item.sessionId === targetSessionId) {
          return {
            ...item,
            status: nextStatus,
            revokedAt: now,
            revokedReason: reasonText,
          };
        }
        return item;
      });
    }

    const remainingActive = history.filter((item) => item.status === 'active');
    const nextActiveSessionId = revokeAll
      ? null
      : currentMeta.active_session_id === targetSessionId
      ? remainingActive[0]?.sessionId || null
      : currentMeta.active_session_id || null;

    const savedExternal = await saveUserSessionHistory(admin, targetUser.id, history);

    const updatedMeta = {
      ...currentMeta,
      active_session_id: nextActiveSessionId,
      active_device: remainingActive[0]?.deviceName || null,
      session_history: savedExternal ? null : history,
    };

    const { error: updateErr } = await admin.auth.admin.updateUserById(targetUser.id, {
      user_metadata: updatedMeta,
    });

    if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    try {
      const channel = admin.channel(`user-session:${targetUser.id}`);
      await channel.subscribe();
      await channel.send({
        type: 'broadcast',
        event: 'session_revoked',
        payload: {
          userId: targetUser.id,
          revokedSessionId: targetSessionId || null,
          revokeAll: Boolean(revokeAll),
          revokedByAdmin: Boolean(revokedByAdmin),
          message: revokedByAdmin
            ? 'Quản trị viên (Admin) đã đăng xuất thiết bị này từ xa.'
            : 'Phiên đăng nhập đã kết thúc.',
          revokedAt: now,
        },
      });
      await admin.removeChannel(channel);
    } catch (broadcastErr) {
      console.warn('Lỗi gửi broadcast khi thu hồi phiên:', broadcastErr);
    }

    return NextResponse.json({
      success: true,
      userId: targetUser.id,
      activeSessionsCount: remainingActive.length,
      sessionHistory: history,
    });
  } catch (err: any) {
    console.error('Lỗi API session DELETE:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Lỗi khi thu hồi phiên đăng nhập' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  return DELETE(request);
}
