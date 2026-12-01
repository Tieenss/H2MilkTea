import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminSupabaseClient, getAuthenticatedStaff, getStaffRole } from '@/lib/supabase/server';
import { redactSensitiveText } from '@/lib/ai/runtimeErrorBuffer';

export const dynamic = 'force-dynamic';

const RATE_LIMIT_MAX_TICKETS = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_TICKET_CODE_RETRIES = 3;

const MANAGER_ROLES = new Set(['admin', 'quản lý', 'quan ly', 'quản trị viên', 'chủ quán']);

function isManagerRole(role: string | null | undefined): boolean {
  if (!role) return false;
  return MANAGER_ROLES.has(role.trim().toLowerCase());
}

const FeedbackPostSchema = z.object({
  title: z.string().trim().min(3, 'Tiêu đề tối thiểu 3 ký tự').max(200),
  userMessage: z.string().trim().min(3, 'Mô tả lỗi tối thiểu 3 ký tự').max(1500),
  route: z.string().trim().min(1).max(200).default('/'),
  category: z.enum(['api_error', 'runtime_crash', 'ux_confusion', 'feature_request', 'bug', 'support', 'other']).default('other'),
  severity: z.enum(['low', 'medium', 'high']).default('medium'),
  userAgent: z.string().max(400).optional(),
  deviceInfo: z.record(z.string(), z.any()).optional().default({}),
  diagnostics: z.record(z.string(), z.any()).optional().default({}),
  recentErrors: z
    .array(
      z.object({
        kind: z.enum(['runtime', 'promise', 'api']).optional().default('runtime'),
        message: z.string().max(500),
        source: z.string().max(200).optional(),
        status: z.number().optional(),
        timestamp: z.string().optional(),
      })
    )
    .max(10)
    .optional()
    .default([]),
  chatContext: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(500),
      })
    )
    .max(5)
    .optional()
    .default([]),
  aiMeta: z.record(z.string(), z.any()).optional().default({}),
});

const FeedbackPatchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['open', 'in_progress', 'resolved']),
  adminNote: z.string().max(1000).optional(),
});

function generateTicketCode(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `FB-${y}${m}${d}-${rand}`;
}

function resolveStaffUsername(staff: any): string {
  return (
    staff?.user_metadata?.username ||
    staff?.username ||
    staff?.email ||
    staff?.user_metadata?.name ||
    'unknown_staff'
  );
}

/**
 * POST /api/support/feedback
 * - Yêu cầu nhân viên đã đăng nhập.
 * - Rate limit bền vững: tối đa 5 phiếu / 10 phút / user bằng SQL query trực tiếp trên support_feedbacks.
 * - Tự động lọc dữ liệu nhạy cảm phía server (defense-in-depth) + retry sinh mã nếu va chạm UNIQUE (23505).
 */
export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Bạn cần đăng nhập để gửi phiếu phản hồi hỗ trợ.' },
        { status: 401 }
      );
    }

    const supabaseAdmin = createAdminSupabaseClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: 'Máy chủ chưa cấu hình kết nối cơ sở dữ liệu.' },
        { status: 503 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = FeedbackPostSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Dữ liệu phiếu phản hồi không hợp lệ.',
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const roleResult = await getStaffRole(supabaseAdmin, staff);
    const staffRole = (typeof roleResult === 'string' ? roleResult : roleResult?.role) || 'Nhân viên';
    const username = resolveStaffUsername(staff);

    // 1. Persistent SQL Rate Limit: max 5 tickets in last 10 minutes for this username
    const windowStartIso = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
    const { count, error: countError } = await supabaseAdmin
      .from('support_feedbacks')
      .select('id', { count: 'exact', head: true })
      .eq('username', username)
      .gte('created_at', windowStartIso);

    if (countError) {
      return NextResponse.json(
        { success: false, error: `Không thể kiểm tra hạn mức gửi phiếu: ${countError.message}` },
        { status: 500 }
      );
    }

    if ((count ?? 0) >= RATE_LIMIT_MAX_TICKETS) {
      return NextResponse.json(
        {
          success: false,
          error: 'Bạn đã gửi tối đa 5 phiếu phản hồi trong 10 phút gần đây. Vui lòng thử lại sau ít phút.',
        },
        { status: 429 }
      );
    }

    // 2. Server-side redaction & length clamping (defense-in-depth)
    const data = parsed.data;
    const sanitizedErrors = data.recentErrors.slice(-10).map((err) => ({
      kind: err.kind || 'runtime',
      message: redactSensitiveText(err.message, 300),
      source: err.source ? redactSensitiveText(err.source, 160) : undefined,
      status: err.status,
      timestamp: err.timestamp || new Date().toISOString(),
    }));

    const sanitizedChat = data.chatContext.slice(-4).map((msg) => ({
      role: msg.role,
      content: redactSensitiveText(msg.content, 300),
    }));

    const normalizedCategory =
      data.category === 'bug'
        ? 'runtime_crash'
        : data.category === 'support'
        ? 'ux_confusion'
        : data.category;

    const basePayload = {
      username,
      user_role: staffRole,
      route: redactSensitiveText(data.route, 160),
      category: normalizedCategory,
      severity: data.severity,
      status: 'open' as const,
      title: redactSensitiveText(data.title, 180),
      user_message: redactSensitiveText(data.userMessage, 1000),
      device_info: data.deviceInfo,
      diagnostics: data.diagnostics,
      recent_errors: sanitizedErrors,
      chat_context: sanitizedChat,
      ai_meta: data.aiMeta,
    };

    // 3. Insert with UNIQUE ticket_code collision retry (PostgreSQL code 23505)
    let insertedRecord: any = null;
    let lastError: any = null;

    for (let attempt = 0; attempt < MAX_TICKET_CODE_RETRIES; attempt++) {
      const ticketCode = generateTicketCode();
      const { data: row, error: insertErr } = await supabaseAdmin
        .from('support_feedbacks')
        .insert([{ ...basePayload, ticket_code: ticketCode }])
        .select('id, ticket_code, status, created_at')
        .single();

      if (!insertErr && row) {
        insertedRecord = row;
        break;
      }

      lastError = insertErr;
      const isUniqueViolation =
        insertErr?.code === '23505' ||
        String(insertErr?.message || '').toLowerCase().includes('duplicate key');
      if (!isUniqueViolation) {
        break;
      }
    }

    if (!insertedRecord) {
      return NextResponse.json(
        {
          success: false,
          error: lastError?.message || 'Không thể lưu phiếu phản hồi vào cơ sở dữ liệu.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        ticketCode: `#${insertedRecord.ticket_code}`,
        ticket: insertedRecord,
        message: `Đã gửi phiếu phản hồi thành công (Mã phiếu #${insertedRecord.ticket_code}).`,
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi máy chủ khi gửi phiếu phản hồi.' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/support/feedback
 * - Chỉ cho phép Admin / Quản lý (RBAC thực thi tại API Route).
 */
export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const supabaseAdmin = createAdminSupabaseClient();
    const roleResult = await getStaffRole(supabaseAdmin, staff);
    const roleStr = typeof roleResult === 'string' ? roleResult : roleResult?.role;
    const allowed = Boolean((typeof roleResult === 'object' && roleResult?.isAdmin) || isManagerRole(roleStr));
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Admin hoặc Quản lý mới được xem hộp thư phản hồi hỗ trợ.' },
        { status: 403 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ success: false, error: 'Thiếu kết nối CSDL.' }, { status: 503 });
    }

    const statusParam = request.nextUrl.searchParams.get('status');
    const limitParam = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get('limit')) || 50));

    let query = supabaseAdmin
      .from('support_feedbacks')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limitParam);

    if (statusParam && ['open', 'in_progress', 'resolved'].includes(statusParam)) {
      query = query.eq('status', statusParam);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: data || [], items: data || [] });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Lỗi máy chủ.' }, { status: 500 });
  }
}

/**
 * PATCH /api/support/feedback
 * - Chỉ cho phép Admin / Quản lý cập nhật trạng thái & ghi chú xử lý.
 */
export async function PATCH(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const supabaseAdmin = createAdminSupabaseClient();
    const roleResult = await getStaffRole(supabaseAdmin, staff);
    const roleStr = typeof roleResult === 'string' ? roleResult : roleResult?.role;
    const allowed = Boolean((typeof roleResult === 'object' && roleResult?.isAdmin) || isManagerRole(roleStr));
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Admin hoặc Quản lý mới được cập nhật trạng thái phiếu.' },
        { status: 403 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ success: false, error: 'Thiếu kết nối CSDL.' }, { status: 503 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = FeedbackPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Dữ liệu cập nhật không hợp lệ.', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { id, status, adminNote } = parsed.data;
    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, any> = {
      status,
      updated_at: nowIso,
    };
    if (adminNote !== undefined) {
      updatePayload.admin_note = redactSensitiveText(adminNote, 1000);
    }
    if (status === 'resolved') {
      updatePayload.resolved_by = resolveStaffUsername(staff);
      updatePayload.resolved_at = nowIso;
    }

    const { data, error } = await supabaseAdmin
      .from('support_feedbacks')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, ticket: data });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Lỗi máy chủ.' }, { status: 500 });
  }
}
