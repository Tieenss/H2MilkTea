import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST, DELETE } from '@/app/api/auth/session/route';

const { authUsersMap, appSettingsMap } = vi.hoisted(() => ({
  authUsersMap: new Map<string, any>(),
  appSettingsMap: new Map<string, any>(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminSupabaseClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: authUsersMap.get(id) || null },
          error: null,
        }),
        listUsers: async () => ({
          data: { users: Array.from(authUsersMap.values()) },
          error: null,
        }),
        updateUserById: async (id: string, attrs: { user_metadata?: Record<string, any> }) => {
          const existing = authUsersMap.get(id);
          if (!existing) return { data: null, error: { message: 'Not found' } };
          existing.user_metadata = {
            ...(existing.user_metadata || {}),
            ...(attrs?.user_metadata || {}),
          };
          authUsersMap.set(id, existing);
          return { data: { user: existing }, error: null };
        },
      },
    },
    from: (table: string) => {
      if (table !== 'app_settings') {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select: () => ({
          eq: (_col: string, key: string) => ({
            maybeSingle: async () => ({
              data: appSettingsMap.has(key) ? { value: appSettingsMap.get(key) } : null,
              error: null,
            }),
          }),
          like: (_col: string, pattern: string) => {
            const prefix = pattern.replace(/%$/, '');
            const rows = Array.from(appSettingsMap.entries())
              .filter(([k]) => k.startsWith(prefix))
              .map(([key, value]) => ({ key, value }));
            return Promise.resolve({ data: rows, error: null });
          },
        }),
        upsert: async (payload: { key: string; value: any }) => {
          appSettingsMap.set(payload.key, payload.value);
          return { error: null };
        },
      };
    },
    channel: () => ({
      subscribe: async () => 'SUBSCRIBED',
      send: async () => 'ok',
    }),
    removeChannel: async () => 'ok',
  }),
}));

describe('Session History Storage — Chống lỗi HTTP 431 bằng app_settings', () => {
  const uid = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    authUsersMap.clear();
    appSettingsMap.clear();
    authUsersMap.set(uid, {
      id: uid,
      email: 'thungan01@h2.com',
      user_metadata: {
        username: 'thungan01',
        name: 'Thu Ngân 01',
        full_name: 'Thu Ngân 01',
        role: 'Thu ngân',
      },
    });
  });

  it('POST 30 lần liên tiếp lưu tối đa 25 phiên vào app_settings và giữ user_metadata < 512 bytes (session_history=null)', async () => {
    for (let i = 1; i <= 30; i++) {
      const req = new NextRequest('http://localhost/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: uid,
          username: 'thungan01',
          sessionId: `sess_${i}`,
          deviceInfo: `Mozilla/5.0 Chrome/120.0.${i}`,
          enforceSingleSession: true,
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
    }

    const stored = appSettingsMap.get(`auth_session_history:${uid}`);
    expect(stored).toBeDefined();
    expect(stored.sessions).toHaveLength(25);
    expect(stored.sessions[0].sessionId).toBe('sess_30');

    const userMeta = authUsersMap.get(uid).user_metadata;
    expect(userMeta.session_history).toBeNull();
    expect(userMeta.active_session_id).toBe('sess_30');
    expect(JSON.stringify(userMeta).length).toBeLessThan(512);
  });

  it('GET ?action=list đọc từ app_settings và gộp tương thích lịch sử legacy trong user_metadata', async () => {
    const legacyUid = '22222222-2222-4222-8222-222222222222';
    authUsersMap.set(legacyUid, {
      id: legacyUid,
      email: 'phache01@h2.com',
      user_metadata: {
        username: 'phache01',
        name: 'Pha Chế 01',
        role: 'Pha chế',
        active_session_id: 'sess_legacy',
        session_history: [
          {
            sessionId: 'sess_legacy',
            userId: legacyUid,
            username: 'phache01',
            deviceName: 'Chrome trên Windows 10/11',
            deviceType: 'Desktop',
            userAgent: 'Mozilla/5.0',
            ipAddress: '127.0.0.1',
            loginAt: 1000,
            lastActiveAt: 1000,
            status: 'active',
          },
        ],
      },
    });
    appSettingsMap.set(`auth_session_history:${uid}`, {
      userId: uid,
      sessions: [
        {
          sessionId: 'sess_app_settings',
          userId: uid,
          username: 'thungan01',
          deviceName: 'Edge trên Windows 10/11',
          deviceType: 'Desktop',
          userAgent: 'Edg/120',
          ipAddress: '127.0.0.1',
          loginAt: 2000,
          lastActiveAt: 2000,
          status: 'active',
        },
      ],
    });

    const req = new NextRequest('http://localhost/api/auth/session?action=list');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    const acc1 = body.accounts.find((a: any) => a.userId === uid);
    const acc2 = body.accounts.find((a: any) => a.userId === legacyUid);
    expect(acc1.sessionHistory[0].sessionId).toBe('sess_app_settings');
    expect(acc2.sessionHistory[0].sessionId).toBe('sess_legacy');
  });

  it('GET ?userId=...&sessionId=... cập nhật lastActiveAt vào app_settings và tự dọn session_history legacy khỏi user_metadata', async () => {
    authUsersMap.set(uid, {
      id: uid,
      email: 'thungan01@h2.com',
      user_metadata: {
        username: 'thungan01',
        active_session_id: 'sess_old',
        session_history: [
          {
            sessionId: 'sess_old',
            userId: uid,
            username: 'thungan01',
            deviceName: 'Chrome',
            deviceType: 'Desktop',
            userAgent: 'Mozilla/5.0',
            ipAddress: '127.0.0.1',
            loginAt: Date.now() - 120_000,
            lastActiveAt: Date.now() - 120_000,
            status: 'active',
          },
        ],
      },
    });

    const req = new NextRequest(`http://localhost/api/auth/session?userId=${uid}&sessionId=sess_old`);
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.valid).toBe(true);

    // Dữ liệu legacy đã được chuyển sang app_settings & xóa khỏi user_metadata
    const stored = appSettingsMap.get(`auth_session_history:${uid}`);
    expect(stored.sessions).toHaveLength(1);
    expect(stored.sessions[0].lastActiveAt).toBeGreaterThan(stored.sessions[0].loginAt);
    expect(authUsersMap.get(uid).user_metadata.session_history).toBeNull();
  });

  it('DELETE thu hồi phiên cập nhật trạng thái trong app_settings và giữ user_metadata.session_history = null', async () => {
    appSettingsMap.set(`auth_session_history:${uid}`, {
      userId: uid,
      sessions: [
        {
          sessionId: 'sess_active',
          userId: uid,
          username: 'thungan01',
          deviceName: 'Chrome',
          deviceType: 'Desktop',
          userAgent: 'Mozilla/5.0',
          ipAddress: '127.0.0.1',
          loginAt: Date.now(),
          lastActiveAt: Date.now(),
          status: 'active',
        },
      ],
    });
    authUsersMap.get(uid).user_metadata.active_session_id = 'sess_active';

    const req = new NextRequest('http://localhost/api/auth/session', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: uid,
        targetSessionId: 'sess_active',
        revokedByAdmin: true,
      }),
    });
    const res = await DELETE(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.activeSessionsCount).toBe(0);

    const stored = appSettingsMap.get(`auth_session_history:${uid}`);
    expect(stored.sessions[0].status).toBe('revoked_by_admin');
    expect(authUsersMap.get(uid).user_metadata.session_history).toBeNull();
    expect(authUsersMap.get(uid).user_metadata.active_session_id).toBeNull();
  });
});
