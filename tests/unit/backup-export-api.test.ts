import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetAuthenticatedStaff = vi.fn();
const mockGetStaffRole = vi.fn();
const mockCreateAdminSupabaseClient = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: (...args: any[]) => mockGetAuthenticatedStaff(...args),
  getStaffRole: (...args: any[]) => mockGetStaffRole(...args),
  createAdminSupabaseClient: (...args: any[]) => mockCreateAdminSupabaseClient(...args),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => null,
}));

import { GET } from '@/app/api/backup/export/route';

describe('BUG-16528 — GET /api/backup/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes cookie header string (not NextRequest object) to getAuthenticatedStaff and returns 401 if unauthenticated', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue(null);
    const req = new NextRequest('http://localhost:3000/api/backup/export', {
      headers: { cookie: 'staffUser=abc' },
    });

    const res = await GET(req);
    expect(mockGetAuthenticatedStaff).toHaveBeenCalledWith('staffUser=abc');
    expect(res.status).toBe(401);
  });

  it('returns 403 for non-admin staff', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue({ id: 'u1', email: 'cashier@h2.local' });
    mockCreateAdminSupabaseClient.mockReturnValue({ from: vi.fn() });
    mockGetStaffRole.mockResolvedValue({ isAdmin: false, role: 'Thu ngân' });

    const req = new NextRequest('http://localhost:3000/api/backup/export');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('returns 200 backup payload for Admin and strips raw password from DSNV', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue({ id: 'a1', email: 'admin@gmail.com' });
    mockGetStaffRole.mockResolvedValue({ isAdmin: true, role: 'Admin' });
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: (table: string) => ({
        select: async () => {
          if (table === 'DSNV') {
            return {
              data: [{ username: 'Admin', password: 'secret-raw-password', 'Phân quyền': 'Admin' }],
              error: null,
            };
          }
          return { data: [], error: null };
        },
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/backup/export');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.backup.app).toBe('H2MilkTea');
    expect(json.backup.data.DSNV).toHaveLength(1);
    expect(json.backup.data.DSNV[0].password).toBeUndefined();
  });
});
