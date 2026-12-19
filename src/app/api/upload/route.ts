import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { createAdminSupabaseClient, getAuthenticatedStaff } from '@/lib/supabase/server';

const BUCKET_NAME = 'h2-uploads';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

const ALLOWED_FOLDERS = new Set(['avatars', 'products', 'receipts', 'general']);

let bucketReadyPromise: Promise<void> | null = null;

type AdminClient = NonNullable<ReturnType<typeof createAdminSupabaseClient>>;

async function ensurePublicBucket(supabaseAdmin: AdminClient) {
  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const { data: buckets, error: listError } = await supabaseAdmin.storage.listBuckets();
      if (!listError && Array.isArray(buckets) && buckets.some((b) => b.name === BUCKET_NAME)) {
        return;
      }
      const { error: createError } = await supabaseAdmin.storage.createBucket(BUCKET_NAME, {
        public: true,
        fileSizeLimit: MAX_UPLOAD_BYTES,
        allowedMimeTypes: Object.keys(ALLOWED_MIME_TYPES),
      });
      if (
        createError &&
        !String(createError.message || '').toLowerCase().includes('already exists')
      ) {
        bucketReadyPromise = null;
        throw createError;
      }
    })();
  }
  try {
    await bucketReadyPromise;
  } catch (err) {
    bucketReadyPromise = null;
    throw err;
  }
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request);
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để tải ảnh lên.' },
        { status: 401 }
      );
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { success: false, error: 'Định dạng yêu cầu không hợp lệ (cần multipart/form-data).' },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const rawFile = formData.get('file');
    const rawFolder = String(formData.get('folder') || 'general').toLowerCase().trim();
    const folder = ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : 'general';

    if (!rawFile || typeof rawFile === 'string') {
      return NextResponse.json(
        { success: false, error: 'Không tìm thấy tệp ảnh tải lên.' },
        { status: 400 }
      );
    }

    const file = rawFile as File;
    const mimeType = String(file.type || '').toLowerCase();
    const ext = ALLOWED_MIME_TYPES[mimeType];
    if (!ext) {
      return NextResponse.json(
        {
          success: false,
          error: 'Định dạng ảnh không được hỗ trợ. Vui lòng chọn JPG, PNG, WebP hoặc GIF.',
        },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Kích thước ảnh phải lớn hơn 0 và không vượt quá 5MB.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminSupabaseClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: 'Máy chủ chưa cấu hình kết nối Supabase Storage.' },
        { status: 503 }
      );
    }
    await ensurePublicBucket(supabaseAdmin);

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const randomSuffix = crypto.randomBytes(6).toString('hex');
    const filePath = `${folder}/${Date.now()}-${randomSuffix}.${ext}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(filePath, buffer, {
        contentType: mimeType,
        cacheControl: '31536000',
        upsert: false,
      });

    if (uploadError) {
      console.error('[POST /api/upload] Supabase Storage error:', uploadError);
      return NextResponse.json(
        { success: false, error: `Lỗi lưu ảnh lên máy chủ: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = supabaseAdmin.storage
      .from(BUCKET_NAME)
      .getPublicUrl(filePath);

    const publicUrl = publicUrlData?.publicUrl;
    if (!publicUrl) {
      return NextResponse.json(
        { success: false, error: 'Không lấy được đường dẫn ảnh công khai sau khi tải lên.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      url: publicUrl,
      public_id: filePath,
      storage: 'supabase',
      metadata: {
        name: file.name || filePath,
        size: file.size,
        format: ext,
      },
    });
  } catch (error) {
    console.error('[POST /api/upload] Unexpected error:', error);
    const message = error instanceof Error ? error.message : 'Lỗi không xác định khi tải ảnh lên';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
