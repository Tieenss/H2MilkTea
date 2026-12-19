import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockGetAuthenticatedStaff = vi.fn();
const mockListBuckets = vi.fn();
const mockCreateBucket = vi.fn();
const mockUpload = vi.fn();
const mockGetPublicUrl = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: (...args: unknown[]) => mockGetAuthenticatedStaff(...args),
  createAdminSupabaseClient: () => ({
    storage: {
      listBuckets: mockListBuckets,
      createBucket: mockCreateBucket,
      from: () => ({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      }),
    },
  }),
}));

import { POST } from '@/app/api/upload/route';

function makeFormRequest(file?: File, folder?: string) {
  const form = new FormData();
  if (file) form.append('file', file);
  if (folder) form.append('folder', folder);
  return new NextRequest('http://localhost:3000/api/upload', {
    method: 'POST',
    body: form,
  });
}

describe('POST /api/upload (Supabase Storage Image Upload)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthenticatedStaff.mockResolvedValue({ id: 'staff-1', role: 'Admin' });
    mockListBuckets.mockResolvedValue({ data: [{ name: 'h2-uploads' }], error: null });
    mockCreateBucket.mockResolvedValue({ data: { name: 'h2-uploads' }, error: null });
    mockUpload.mockResolvedValue({ data: { path: 'products/test.png' }, error: null });
    mockGetPublicUrl.mockReturnValue({
      data: { publicUrl: 'https://demo.supabase.co/storage/v1/object/public/h2-uploads/products/test.png' },
    });
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockGetAuthenticatedStaff.mockResolvedValueOnce(null);
    const file = new File([new Uint8Array([1, 2, 3])], 'avatar.png', { type: 'image/png' });
    const res = await POST(makeFormRequest(file, 'avatars'));
    expect(res.status).toBe(401);
  });

  it('rejects unsupported file types with 400', async () => {
    const file = new File(['hello'], 'doc.pdf', { type: 'application/pdf' });
    const res = await POST(makeFormRequest(file, 'products'));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it('uploads valid image (including webp) to Supabase Storage and returns public URL', async () => {
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'drink.webp', { type: 'image/webp' });
    const res = await POST(makeFormRequest(file, 'products'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.storage).toBe('supabase');
    expect(json.url).toContain('/storage/v1/object/public/h2-uploads/');
    expect(mockUpload).toHaveBeenCalledTimes(1);
  });
});
