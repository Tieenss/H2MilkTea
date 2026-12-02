import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_HOSTS = new Set([
  'images.unsplash.com',
  'res.cloudinary.com',
  'th.bing.com',
  'bepos.io',
]);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="200" y2="200" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFF7ED"/>
      <stop offset="100%" stop-color="#FFEDD5"/>
    </linearGradient>
  </defs>
  <rect width="200" height="200" rx="24" fill="url(#bg)"/>
  <path d="M74 64H126L119 144C118.4 150.2 113.2 155 107 155H93C86.8 155 81.6 150.2 81 144L74 64Z" fill="#FFFFFF" stroke="#EA580C" stroke-width="4" stroke-linejoin="round"/>
  <path d="M68 64H132" stroke="#EA580C" stroke-width="5" stroke-linecap="round"/>
  <path d="M100 64L108 40L122 36" stroke="#9A3412" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M80 102C88 96 112 108 120 102L116 142C115.6 146.4 111.9 149.8 107.5 149.8H92.5C88.1 149.8 84.4 146.4 84 142L80 102Z" fill="#FDBA74" opacity="0.85"/>
  <circle cx="92" cy="136" r="4" fill="#7C2D12"/>
  <circle cx="104" cy="140" r="4" fill="#7C2D12"/>
  <circle cx="110" cy="131" r="4" fill="#7C2D12"/>
</svg>`;

function fallbackSvgResponse() {
  return new NextResponse(FALLBACK_SVG, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get('url');
  if (!rawUrl) {
    return NextResponse.json({ success: false, error: 'Thiếu URL ảnh.' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ success: false, error: 'URL ảnh không hợp lệ.' }, { status: 400 });
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== 'https:' ||
    !ALLOWED_HOSTS.has(hostLower) ||
    parsed.username ||
    parsed.password ||
    (parsed.port && parsed.port !== '443')
  ) {
    return NextResponse.json(
      { success: false, error: 'Domain ảnh không nằm trong danh sách cho phép.' },
      { status: 403 }
    );
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/png,image/gif,*/*;q=0.8',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 86400 },
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json(
        { success: false, error: 'Không cho phép chuyển hướng khi tải ảnh.' },
        { status: 403 }
      );
    }

    if (!upstream.ok) {
      return fallbackSvgResponse();
    }

    const rawContentType = upstream.headers.get('content-type') || '';
    const mimeType = rawContentType.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { success: false, error: 'Định dạng nội dung ảnh không được hỗ trợ.' },
        { status: 415 }
      );
    }

    const contentLengthHeader = upstream.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { success: false, error: 'Dung lượng ảnh vượt quá giới hạn 5MB.' },
          { status: 413 }
        );
      }
    }

    let bodyBytes: Uint8Array;
    if (upstream.body && typeof upstream.body.getReader === 'function') {
      const reader = upstream.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_IMAGE_BYTES) {
            await reader.cancel().catch(() => {});
            return NextResponse.json(
              { success: false, error: 'Dung lượng ảnh vượt quá giới hạn 5MB.' },
              { status: 413 }
            );
          }
          chunks.push(value);
        }
      }

      const merged = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      bodyBytes = merged;
    } else {
      const buffer = await upstream.arrayBuffer();
      if (buffer.byteLength > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { success: false, error: 'Dung lượng ảnh vượt quá giới hạn 5MB.' },
          { status: 413 }
        );
      }
      bodyBytes = new Uint8Array(buffer);
    }

    return new NextResponse(Buffer.from(bodyBytes), {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      },
    });
  } catch {
    return fallbackSvgResponse();
  }
}
