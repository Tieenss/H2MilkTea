import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/ai/transcribe/route';
import { isIOSDevice } from '@/hooks/useVoiceInput';

describe('isIOSDevice helper', () => {
  it('nhận diện chính xác iPhone, iPad, Chrome iOS và iPadOS desktop UA', () => {
    expect(isIOSDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)', 5)).toBe(true);
    expect(isIOSDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4) CriOS/123.0 Mobile', 5)).toBe(true);
    expect(isIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIOSDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/123.0', 0)).toBe(false);
    expect(isIOSDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/123.0', 5)).toBe(false);
  });
});

describe('POST /api/ai/transcribe', () => {
  const originalEnv = process.env.GEMINI_API_KEY;
  const originalFetch = global.fetch;
  let ipCounter = 10;

  const makeRequest = (formData: FormData) => {
    ipCounter += 1;
    return new NextRequest('http://localhost:3000/api/ai/transcribe', {
      method: 'POST',
      headers: {
        'x-forwarded-for': `10.0.0.${ipCounter}`,
      },
      body: formData,
    });
  };

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalEnv;
    global.fetch = originalFetch;
  });

  it('trả 503 khi chưa cấu hình GEMINI_API_KEY', async () => {
    delete process.env.GEMINI_API_KEY;
    const fd = new FormData();
    fd.append('audio', new Blob(['abc'], { type: 'audio/mp4' }), 'voice.m4a');

    const res = await POST(makeRequest(fd));
    const json = await res.json();
    expect(res.status).toBe(503);
    expect(json.success).toBe(false);
  });

  it('trả 400 khi thiếu file audio hoặc audio rỗng', async () => {
    const emptyFd = new FormData();
    const res1 = await POST(makeRequest(emptyFd));
    expect(res1.status).toBe(400);

    const zeroFd = new FormData();
    zeroFd.append('audio', new Blob([], { type: 'audio/mp4' }), 'voice.m4a');
    const res2 = await POST(makeRequest(zeroFd));
    expect(res2.status).toBe(400);
  });

  it('trả 400 khi định dạng không phải âm thanh', async () => {
    const fd = new FormData();
    fd.append('audio', new Blob(['not-audio'], { type: 'image/png' }), 'bad.png');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(400);
  });

  it('trả 413 khi dung lượng file vượt quá 5MB', async () => {
    const bigBytes = new Uint8Array(5 * 1024 * 1024 + 10);
    const fd = new FormData();
    fd.append('audio', new Blob([bigBytes], { type: 'audio/mp4' }), 'large.m4a');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(413);
  });

  it('gọi Gemini thành công và trả văn bản tiếng Việt sạch ngoặc kép', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: '"2 trà sữa trân châu size L ít đá vào bàn 3"' }],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const fd = new FormData();
    fd.append('audio', new Blob(['fake-audio-data'], { type: 'audio/mp4;codecs=mp4a.40.2' }), 'voice.m4a');
    fd.append('context', 'pos');

    const res = await POST(makeRequest(fd));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.text).toBe('2 trà sữa trân châu size L ít đá vào bàn 3');

    const fetchCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('audio/mp4');
  });
});
