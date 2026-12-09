import { describe, it, expect, vi, beforeEach } from 'vitest';
import config from '@/config/config';
import authUtils from '@/utils/authUtils';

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

describe('Auth Persistence (Wave 2)', () => {
  let cookieJar: string[];

  beforeEach(() => {
    cookieJar = [];
    const storage = createMockStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      localStorage: storage,
      dispatchEvent: vi.fn(),
      location: { origin: 'https://h2milktea.vercel.app' },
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
});
