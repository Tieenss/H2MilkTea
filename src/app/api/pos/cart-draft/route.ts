import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff } from '@/lib/supabase/server';
import { getSafeStaffUuid } from '@/lib/supabase/uuid';
import { canOperatePos, resolveStaffAccess } from '@/lib/auth/rbac';

const MAX_CART_ITEMS = 50;

async function broadcastGlobalCartUpdate(
  supabase: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  payload: {
    tableId: string;
    cart: unknown[];
    version: number;
    tabId?: string;
    deviceId?: string;
  }
) {
  if (!Array.isArray(payload.cart) || payload.cart.length === 0) return;
  try {
    const totalQty = payload.cart.reduce(
      (sum: number, item: any) => sum + Math.max(1, Number(item?.quantity || 1)),
      0
    );
    const channel = supabase.channel('h2:global-pos-sync');
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => resolve(), 1200);
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timeout);
          resolve();
        }
      });
    });
    await channel.send({
      type: 'broadcast',
      event: 'global_cart_draft_updated',
      payload: {
        tableId: payload.tableId,
        itemCount: payload.cart.length,
        totalQty,
        version: payload.version,
        tabId: payload.tabId || '',
        deviceId: payload.deviceId || '',
        updatedAt: new Date().toISOString(),
      },
    });
    await supabase.removeChannel(channel);
  } catch {
    // ignore broadcast error
  }
}

export async function GET(request: NextRequest) {
  const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
  if (!staff) return NextResponse.json({ success: false, error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 });

  const supabase = createAdminSupabaseClient();
  if (!supabase) return NextResponse.json({ success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' }, { status: 503 });

  const staffAccess = await resolveStaffAccess(supabase, staff as any);
  if (!canOperatePos(staffAccess)) {
    return NextResponse.json(
      { success: false, error: 'Tài khoản không có quyền truy cập giỏ hàng quầy POS.' },
      { status: 403 }
    );
  }

  const tableId = request.nextUrl.searchParams.get('tableId')?.trim();

  // Nếu không truyền tableId: Trả về danh sách tất cả các bản nháp của toàn bộ các bàn
  if (!tableId) {
    const { data, error } = await supabase.from('pos_cart_drafts').select('*');
    if (error) {
      console.warn('Read all cart drafts failed:', error);
      return NextResponse.json({ success: true, drafts: [] });
    }
    return NextResponse.json({ success: true, drafts: data || [] });
  }

  const { data, error } = await supabase.from('pos_cart_drafts').select('*').eq('table_id', tableId).maybeSingle();
  if (error) {
    console.warn('Read cart draft failed:', error);
    return NextResponse.json({ success: true, draft: null });
  }

  return NextResponse.json({ success: true, draft: data || null });
}

// POST: Dùng để nạp hoặc upsert nhanh giỏ hàng nháp (ví dụ khi thu ngân nhận đơn QR)
export async function POST(request: NextRequest) {
  const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
  if (!staff) return NextResponse.json({ success: false, error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 });

  const body = await request.json();
  const tableId = String(body.tableId || '').trim();
  const cart = body.cart;
  const selectedCustomer = body.selectedCustomer !== undefined ? body.selectedCustomer : null;

  if (!tableId || !Array.isArray(cart) || cart.length > MAX_CART_ITEMS) {
    return NextResponse.json({ success: false, error: 'Dữ liệu giỏ hàng không hợp lệ.' }, { status: 400 });
  }

  const supabase = createAdminSupabaseClient();
  if (!supabase) return NextResponse.json({ success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' }, { status: 503 });

  const staffAccess = await resolveStaffAccess(supabase, staff as any);
  if (!canOperatePos(staffAccess)) {
    return NextResponse.json(
      { success: false, error: 'Tài khoản không có quyền cập nhật giỏ hàng quầy POS.' },
      { status: 403 }
    );
  }

  const now = new Date().toISOString();
  const safeStaffUuid = getSafeStaffUuid(staff.id);

  try {
    const { data: existingDraft } = await supabase
      .from('pos_cart_drafts')
      .select('*')
      .eq('table_id', tableId)
      .maybeSingle();

    if (existingDraft) {
      const nextVersion = Number(existingDraft.version || 0) + 1;
      const { data: updated, error: updateError } = await supabase
        .from('pos_cart_drafts')
        .update({
          cart,
          selected_customer: selectedCustomer ?? existingDraft.selected_customer,
          version: nextVersion,
          updated_by: safeStaffUuid,
          updated_at: now,
        })
        .eq('table_id', tableId)
        .select('*')
        .maybeSingle();

      if (updateError) {
        console.warn('Update cart draft on POST failed:', updateError);
        return NextResponse.json({ success: false, error: 'Không thể cập nhật giỏ hàng.' }, { status: 409 });
      }

      if (updated) {
        void broadcastGlobalCartUpdate(supabase, {
          tableId,
          cart,
          version: Number(updated.version || nextVersion),
          tabId: body.tabId,
          deviceId: body.deviceId,
        });
      }
      return NextResponse.json({ success: true, draft: updated });
    }

    const { data: inserted, error: insertError } = await supabase
      .from('pos_cart_drafts')
      .insert({
        table_id: tableId,
        cart,
        selected_customer: selectedCustomer,
        version: 1,
        updated_by: safeStaffUuid,
        updated_at: now,
      })
      .select('*')
      .single();

    if (insertError) {
      // Nếu race condition khiến dòng vừa được tạo song song (duplicate key), tự động chuyển sang update
      const { data: concurrentDraft } = await supabase
        .from('pos_cart_drafts')
        .select('*')
        .eq('table_id', tableId)
        .maybeSingle();
      if (concurrentDraft) {
        const { data: retried, error: retryErr } = await supabase
          .from('pos_cart_drafts')
          .update({
            cart,
            selected_customer: selectedCustomer ?? concurrentDraft.selected_customer,
            version: Number(concurrentDraft.version || 0) + 1,
            updated_by: safeStaffUuid,
            updated_at: new Date().toISOString(),
          })
          .eq('table_id', tableId)
          .select('*')
          .maybeSingle();
        if (!retryErr && retried) {
          void broadcastGlobalCartUpdate(supabase, {
            tableId,
            cart,
            version: Number(retried.version || 1),
            tabId: body.tabId,
            deviceId: body.deviceId,
          });
          return NextResponse.json({ success: true, draft: retried });
        }
      }
      console.warn('Insert cart draft on POST failed:', insertError);
      return NextResponse.json({ success: false, error: 'Không thể khởi tạo giỏ hàng.' }, { status: 409 });
    }

    if (inserted) {
      void broadcastGlobalCartUpdate(supabase, {
        tableId,
        cart,
        version: Number(inserted.version || 1),
        tabId: body.tabId,
        deviceId: body.deviceId,
      });
    }
    return NextResponse.json({ success: true, draft: inserted });
  } catch (err) {
    console.error('POST cart-draft error:', err);
    return NextResponse.json({ success: false, error: 'Lỗi xử lý giỏ hàng bàn.' }, { status: 409 });
  }
}

export async function PUT(request: NextRequest) {
  const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
  if (!staff) return NextResponse.json({ success: false, error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 });

  const body = await request.json();
  const tableId = String(body.tableId || '').trim();
  const cart = body.cart;
  const expectedVersion = body.expectedVersion == null ? null : Number(body.expectedVersion);
  const selectedCustomer = body.selectedCustomer !== undefined ? body.selectedCustomer : null;

  if (!tableId || !Array.isArray(cart) || cart.length > MAX_CART_ITEMS) {
    return NextResponse.json({ success: false, error: 'Dữ liệu giỏ hàng không hợp lệ.' }, { status: 400 });
  }
  if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 0)) {
    return NextResponse.json({ success: false, error: 'Phiên bản giỏ hàng không hợp lệ.' }, { status: 400 });
  }

  const supabase = createAdminSupabaseClient();
  if (!supabase) return NextResponse.json({ success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' }, { status: 503 });

  const staffAccess = await resolveStaffAccess(supabase, staff as any);
  if (!canOperatePos(staffAccess)) {
    return NextResponse.json(
      { success: false, error: 'Tài khoản không có quyền cập nhật giỏ hàng quầy POS.' },
      { status: 403 }
    );
  }

  const safeStaffUuid = getSafeStaffUuid(staff.id);

  // 1. Nếu client truyền expectedVersion > 0: Phải là UPDATE bản ghi hiện có
  if (expectedVersion !== null && expectedVersion > 0) {
    const nextVersion = expectedVersion + 1;
    const { data: updated, error: updateError } = await supabase
      .from('pos_cart_drafts')
      .update({
        cart,
        selected_customer: selectedCustomer,
        version: nextVersion,
        updated_by: safeStaffUuid,
        updated_at: new Date().toISOString(),
      })
      .eq('table_id', tableId)
      .eq('version', expectedVersion)
      .select('*')
      .maybeSingle();

    if (updateError) {
      console.warn('Update cart draft failed:', updateError);
      return NextResponse.json({ success: false, conflict: true, error: 'Lệch phiên bản giỏ hàng dùng chung.' }, { status: 409 });
    }

    if (!updated) {
      // Kiểm tra lý do: Bàn đã bị xóa hay do lệch version
      const { data: current } = await supabase
        .from('pos_cart_drafts')
        .select('*')
        .eq('table_id', tableId)
        .maybeSingle();

      if (!current) {
        return NextResponse.json({
          success: false,
          conflict: true,
          error: 'Bàn đã được thanh toán hoặc xóa giỏ hàng.',
        }, { status: 409 });
      }

      return NextResponse.json({
        success: false,
        conflict: true,
        error: 'Giỏ hàng đã được cập nhật trên thiết bị khác.',
        draft: current,
      }, { status: 409 });
    }

    void broadcastGlobalCartUpdate(supabase, {
      tableId,
      cart,
      version: Number(updated.version || nextVersion),
      tabId: body.tabId,
      deviceId: body.deviceId,
    });
    return NextResponse.json({ success: true, draft: updated });
  }

  // 2. Nếu expectedVersion === 0 hoặc null: Khởi tạo draft mới
  const { data: existingDraft } = await supabase
    .from('pos_cart_drafts')
    .select('*')
    .eq('table_id', tableId)
    .maybeSingle();

  if (existingDraft) {
    return NextResponse.json({
      success: false,
      conflict: true,
      error: 'Bàn đã có giỏ hàng được mở từ thiết bị khác.',
      draft: existingDraft,
    }, { status: 409 });
  }

  const { data: inserted, error: insertError } = await supabase
    .from('pos_cart_drafts')
    .insert({
      table_id: tableId,
      cart,
      selected_customer: selectedCustomer,
      version: 1,
      updated_by: safeStaffUuid,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (insertError || !inserted) {
    console.warn('Insert cart draft failed:', insertError);
    return NextResponse.json({ success: false, conflict: true, error: 'Không thể khởi tạo giỏ hàng.' }, { status: 409 });
  }

  void broadcastGlobalCartUpdate(supabase, {
    tableId,
    cart,
    version: Number(inserted.version || 1),
    tabId: body.tabId,
    deviceId: body.deviceId,
  });
  return NextResponse.json({ success: true, draft: inserted });
}

export async function DELETE(request: NextRequest) {
  const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
  if (!staff) return NextResponse.json({ success: false, error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 });

  const tableId = request.nextUrl.searchParams.get('tableId')?.trim();
  if (!tableId) return NextResponse.json({ success: false, error: 'Thiếu mã bàn.' }, { status: 400 });

  const supabase = createAdminSupabaseClient();
  if (!supabase) return NextResponse.json({ success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' }, { status: 503 });

  const staffAccess = await resolveStaffAccess(supabase, staff as any);
  if (!canOperatePos(staffAccess)) {
    return NextResponse.json(
      { success: false, error: 'Tài khoản không có quyền xóa giỏ hàng quầy POS.' },
      { status: 403 }
    );
  }

  const { error } = await supabase.from('pos_cart_drafts').delete().eq('table_id', tableId);
  if (error) {
    console.warn('Delete cart draft failed:', error);
    return NextResponse.json({ success: false, error: 'Không xóa được giỏ hàng dùng chung.' }, { status: 409 });
  }
  return NextResponse.json({ success: true });
}
