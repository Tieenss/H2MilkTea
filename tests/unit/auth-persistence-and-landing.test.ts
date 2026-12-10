import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import config from '@/config/config';
import authUtils from '@/utils/authUtils';

const { mockGetUser } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
}));

vi.mock('@supabase/ssr', () => ({
  createBrowserClient: vi.fn(() => ({})),
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        or: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        })),
      })),
    })),
  })),
}));

import { middleware } from '@/middleware';

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => map.set(k, String(v)),
    removeItem: (k: string) => map.delete(k),
    clear: () => map.clear(),
  };
}

describe('Auth Persistence & Root (/) Redirect to /dashboard', () => {
  let cookieJar: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    cookieJar = [];
    const storage = createMockStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      localStorage: storage,
      dispatchEvent: vi.fn(),
      location: { origin: 'https://h2milktea-doan.vercel.app' },
    });
    vi.stubGlobal('document', {
      get cookie() {
        return cookieJar.join('; ');
      },
      set cookie(val: string) {
        cookieJar.push(val);
      },
    });
  });

  it('defaults TOKEN_DURATION to 30 days and saves authToken cookie with SameSite=Lax', () => {
    expect(config.AUTH.TOKEN_DURATION).toBeGreaterThanOrEqual(30 * 24 * 60 * 60 * 1000);

    authUtils.saveAuthData({
      username: 'Admin',
      'Họ và Tên': 'Trần Tiến',
      'Phân quyền': 'Admin',
      Email: 'admin@gmail.com',
    });

    const authCookieEntry = cookieJar.find((c) => c.startsWith('authToken='));
    expect(authCookieEntry).toBeDefined();
    expect(authCookieEntry).toContain('SameSite=Lax');
    expect(authCookieEntry).not.toContain('SameSite=Strict');
  });

  it('re-syncs missing authToken cookie inside isAuthenticated() when localStorage session is still valid', () => {
    const futureExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem(config.AUTH.TOKEN_KEY, 'Bearer test-token-123');
    localStorage.setItem(config.AUTH.TOKEN_EXPIRY_KEY, futureExpiry);
    localStorage.setItem(
      config.AUTH.USER_DATA_KEY,
      JSON.stringify({ username: 'Admin', 'Phân quyền': 'Admin' })
    );

    expect(document.cookie).toBe('');

    const authed = authUtils.isAuthenticated();
    expect(authed).toBe(true);
    expect(cookieJar.some((c) => c.startsWith('authToken=') && c.includes('SameSite=Lax'))).toBe(true);
    expect(cookieJar.some((c) => c.startsWith('staffUser=') && c.includes('SameSite=Lax'))).toBe(true);
  });

  it('middleware redirects authenticated GET / (verified via Supabase SSR) to /dashboard and rejects forged authToken cookie', async () => {
    // 1. Cookie giả authToken nhưng Supabase getUser() trả null -> KHÔNG redirect sang /dashboard
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const forgedReq = new NextRequest('https://h2milktea-doan.vercel.app/', {
      headers: { cookie: 'authToken=Bearer%20fake_cookie' },
    });
    const forgedRes = await middleware(forgedReq);
    expect(forgedRes.status).toBe(200);

    // 2. Phiên Supabase Auth hợp lệ -> redirect GET / sang /dashboard
    mockGetUser.mockResolvedValueOnce({
      data: {
        user: {
          id: 'uid-admin',
          email: 'admin@h2.com',
          user_metadata: { username: 'admin', role: 'Admin' },
        },
      },
      error: null,
    });
    const authedRootReq = new NextRequest('https://h2milktea-doan.vercel.app/', {
      headers: { cookie: 'sb-project-auth-token=valid-jwt' },
    });
    const res = await middleware(authedRootReq);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/dashboard');

    // 3. Có ?logout=1 -> giữ tại landing để tránh redirect loop
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'uid-admin', email: 'admin@h2.com' } },
      error: null,
    });
    const logoutReq = new NextRequest('https://h2milktea-doan.vercel.app/?logout=1', {
      headers: { cookie: 'sb-project-auth-token=valid-jwt' },
    });
    const logoutRes = await middleware(logoutReq);
    expect(logoutRes.status).toBe(200);
  });
});
