import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5MB (~30s âm thanh)
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 25;

const ipBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipBuckets.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim() || 'unknown';
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function normalizeAudioMimeType(rawType: string): string | null {
  const base = rawType.split(';')[0].trim().toLowerCase();
  if (!base || base === 'application/octet-stream') {
    return 'audio/mp4';
  }
  if (base.startsWith('audio/')) {
    return base;
  }
  return null;
}

function buildTranscribePrompt(context: string): string {
  const hint =
    context === 'pos'
      ? 'Ưu tiên nhận đúng tên đồ uống trà sữa, size M/L, % đường/đá, topping (trân châu đen, trắng, thạch...), số bàn và số lượng.'
      : context === 'customer'
        ? 'Ưu tiên nhận đúng yêu cầu gọi món trà sữa, hỏi menu, độ ngọt/đá, topping và số lượng.'
        : 'Ưu tiên nhận đúng câu hỏi/lệnh tiếng Việt liên quan đến vận hành quán trà sữa H2MilkTea.';

  return [
    'Hãy chuyển chính xác đoạn giọng nói tiếng Việt sau đây sang văn bản thuần.',
    hint,
    'Quy tắc bắt buộc:',
    '- Chỉ trả về đúng nội dung lời nói, không thêm dấu ngoặc kép, không giải thích.',
    '- Nếu âm thanh chỉ là tiếng ồn hoặc im lặng không có lời nói rõ ràng, trả về chuỗi rỗng.',
  ].join('\n');
}

async function transcribeWithGemini(
  apiKey: string,
  base64Audio: string,
  mimeType: string,
  context: string
): Promise<string> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  let lastError = 'Không thể kết nối tới dịch vụ nhận diện giọng nói.';

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: buildTranscribePrompt(context) },
                  {
                    inlineData: {
                      mimeType,
                      data: base64Audio,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
            },
          }),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        lastError = data?.error?.message || `Lỗi Gemini (${model}): HTTP ${response.status}`;
        continue;
      }

      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof rawText === 'string') {
        return rawText.trim().replace(/^["“]+|["”]+$/g, '').trim();
      }
      return '';
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }

  throw new Error(lastError);
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { success: false, error: 'Bạn thao tác giọng nói quá nhanh. Vui lòng thử lại sau 1 phút.' },
      { status: 429 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { success: false, error: 'Dịch vụ nhận diện giọng nói AI chưa được cấu hình.' },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Dữ liệu âm thanh không hợp lệ.' },
      { status: 400 }
    );
  }

  const audioField = formData.get('audio');
  if (!(audioField instanceof Blob) || audioField.size === 0) {
    return NextResponse.json(
      { success: false, error: 'Chưa nhận được âm thanh ghi âm.' },
      { status: 400 }
    );
  }

  if (audioField.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { success: false, error: 'Đoạn ghi âm quá dài (tối đa 5MB).' },
      { status: 413 }
    );
  }

  const cleanMimeType = normalizeAudioMimeType(audioField.type || '');
  if (!cleanMimeType) {
    return NextResponse.json(
      { success: false, error: 'Định dạng âm thanh không được hỗ trợ.' },
      { status: 400 }
    );
  }

  const rawContext = String(formData.get('context') || 'general').trim().toLowerCase();
  const context = rawContext === 'pos' || rawContext === 'customer' ? rawContext : 'general';

  try {
    const buffer = Buffer.from(await audioField.arrayBuffer());
    const base64Audio = buffer.toString('base64');
    const text = await transcribeWithGemini(apiKey, base64Audio, cleanMimeType, context);

    return NextResponse.json({
      success: true,
      text,
    });
  } catch (err) {
    console.error('Voice transcribe API error:', err);
    return NextResponse.json(
      {
        success: false,
        error: 'Không thể nhận diện giọng nói lúc này. Vui lòng thử lại hoặc nhập tay.',
      },
      { status: 502 }
    );
  }
}
