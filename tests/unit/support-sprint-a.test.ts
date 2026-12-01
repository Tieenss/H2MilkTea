import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  redactSensitiveText,
  recordRuntimeError,
  getRecentRuntimeErrors,
  clearRuntimeErrorBuffer,
  MAX_BUFFER_ITEMS,
  MAX_TEXT_LENGTH,
} from '@/lib/ai/runtimeErrorBuffer';

// Mock server auth & Supabase client for API route tests
const mockGetAuthenticatedStaff = vi.fn();
const mockGetStaffRole = vi.fn();
const mockCreateAdminSupabaseClient = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: (...args: any[]) => mockGetAuthenticatedStaff(...args),
  getStaffRole: (...args: any[]) => mockGetStaffRole(...args),
  createAdminSupabaseClient: (...args: any[]) => mockCreateAdminSupabaseClient(...args),
}));

import { POST, GET, PATCH } from '@/app/api/support/feedback/route';

describe('Sprint A — Runtime Error Buffer & Pattern Redaction', () => {
  beforeEach(() => {
    clearRuntimeErrorBuffer();
  });

  it('redacts JWT tokens, Bearer headers, API keys, emails, and all VN phone formats', () => {
    const sample =
      'Auth failed Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c ' +
      'key=AIzaSyD1234567890abcdefghijkLMNOP email khachhang@gmail.com phones: 0901234567, +84 912 345 678, 038.456.7890, 077-111-2222';
    const redacted = redactSensitiveText(sample, 1000);

    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
    expect(redacted).not.toContain('AIzaSyD1234567890');
    expect(redacted).not.toContain('khachhang@gmail.com');
    expect(redacted).not.toContain('0901234567');
    expect(redacted).not.toContain('912 345 678');
    expect(redacted).not.toContain('038.456.7890');
    expect(redacted).not.toContain('077-111-2222');

    expect(redacted).toContain('[REDACTED_PII_EMAIL]');
    expect(redacted).toContain('[REDACTED_PII_PHONE]');
  });

  it('redacts password/secret key-value pairs and truncates strings above MAX_TEXT_LENGTH', () => {
    const longErr = `password=MySecret123! ${'A'.repeat(450)}`;
    const redacted = redactSensitiveText(longErr);
    expect(redacted).not.toContain('MySecret123!');
    expect(redacted).toContain('password=[REDACTED_SECRET]');
    expect(redacted.length).toBeLessThanOrEqual(MAX_TEXT_LENGTH);
  });

  it('keeps at most MAX_BUFFER_ITEMS (10) recent errors in FIFO ring buffer', () => {
    for (let i = 1; i <= 15; i++) {
      recordRuntimeError({ kind: 'api', message: `Error #${i}`, status: 500 });
    }
    const items = getRecentRuntimeErrors();
    expect(items).toHaveLength(MAX_BUFFER_ITEMS);
    expect(items[0].message).toBe('Error #6');
    expect(items[items.length - 1].message).toBe('Error #15');
  });
});

describe('Sprint A — /api/support/feedback (SQL Rate Limit, UNIQUE Retry & RBAC)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const makePostRequest = (body: Record<string, any>) =>
    new NextRequest('http://localhost:3000/api/support/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('POST returns 401 when unauthenticated', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue(null);
    const res = await POST(makePostRequest({ title: 'Lỗi POS', userMessage: 'Không bấm được nút thanh toán' }));
    expect(res.status).toBe(401);
  });

  it('POST returns 429 when user has reached 5 tickets in the last 10 minutes (SQL rate limit)', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue({ username: 'thungan01', email: 'thungan01@h2.com' });
    mockGetStaffRole.mockResolvedValue('Nhân viên');
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            gte: () => Promise.resolve({ count: 5, error: null }),
          }),
        }),
      }),
    });

    const res = await POST(
      makePostRequest({
        title: 'Lỗi mạng',
        userMessage: 'Bấm gửi đơn nhưng bị treo',
        route: '/pos',
        category: 'api_error',
      })
    );
    expect(res.status).toBe(429);
  });

  it('POST retries ticket_code generation on PostgreSQL UNIQUE violation (23505) and succeeds', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue({ username: 'thungan01', email: 'thungan01@h2.com' });
    mockGetStaffRole.mockResolvedValue('Nhân viên');

    let insertCalls = 0;
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            gte: () => Promise.resolve({ count: 1, error: null }),
          }),
        }),
        insert: (rows: any[]) => ({
          select: () => ({
            single: () => {
              insertCalls += 1;
              if (insertCalls === 1) {
                return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key value' } });
              }
              return Promise.resolve({
                data: { id: 'uuid-1', ticket_code: rows[0].ticket_code, status: 'open', created_at: '2026-12-01T00:00:00Z' },
                error: null,
              });
            },
          }),
        }),
      }),
    });

    const res = await POST(
      makePostRequest({
        title: 'Lỗi in bill',
        userMessage: 'Khách gọi 0901234567 nhưng máy in không chạy',
        route: '/pos',
        category: 'api_error',
        severity: 'high',
      })
    );
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(insertCalls).toBe(2);
    expect(json.success).toBe(true);
    expect(json.ticket.ticket_code).toMatch(/^FB-\d{8}-\d{4}$/);
  });

  it('GET returns 403 for non-manager staff and 200 for Admin', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue({ username: 'thungan01' });
    mockGetStaffRole.mockResolvedValue('Nhân viên');
    const req = new NextRequest('http://localhost:3000/api/support/feedback');
    const resForbidden = await GET(req);
    expect(resForbidden.status).toBe(403);

    mockGetStaffRole.mockResolvedValue('Admin');
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: () => ({
        select: () => ({
          order: () => ({
            limit: () => Promise.resolve({ data: [{ id: '1', ticket_code: 'FB-20261201-1234', status: 'open' }], error: null }),
          }),
        }),
      }),
    });

    const resOk = await GET(req);
    const json = await resOk.json();
    expect(resOk.status).toBe(200);
    expect(json.items).toHaveLength(1);
  });

  it('PATCH returns 403 for Cashier and 200 for Manager updating ticket status', async () => {
    const makePatch = () =>
      new NextRequest('http://localhost:3000/api/support/feedback', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'uuid-1', status: 'resolved', adminNote: 'Đã xử lý xong' }),
      });

    mockGetAuthenticatedStaff.mockResolvedValue({ username: 'thungan01' });
    mockGetStaffRole.mockResolvedValue('Thu ngân');
    expect((await PATCH(makePatch())).status).toBe(403);

    mockGetStaffRole.mockResolvedValue('Quản lý');
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: () => ({
        update: () => ({
          eq: () => ({
            select: () => ({
              single: () => Promise.resolve({ data: { id: 'uuid-1', status: 'resolved' }, error: null }),
            }),
          }),
        }),
      }),
    });

    const res = await PATCH(makePatch());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ticket.status).toBe('resolved');
  });
});
