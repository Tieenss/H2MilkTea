import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff, getSafeStaffUuid, getStaffRole } from '@/lib/supabase/server';
import { canRolePerform } from '@/lib/security/apiGuards';

function isRpcUnavailableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('not found') ||
    msg.includes('could not find the function') ||
    msg.includes('rpc disabled')
  );
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 });
    }

    const body = await request.json();
    const sourceTableId = String(body.sourceTableId || '').trim();
    const targetTableId = String(body.targetTableId || '').trim();

    if (!sourceTableId || !targetTableId) {
      return NextResponse.json({ success: false, error: 'Thiếu mã bàn nguồn hoặc bàn đích.' }, { status: 400 });
    }

    if (sourceTableId === targetTableId) {
      return NextResponse.json({ success: false, error: 'Bàn nguồn và bàn đích không được trùng nhau.' }, { status: 400 });
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' }, { status: 503 });
    }

    const roleInfo = typeof getStaffRole === 'function'
      ? await getStaffRole(supabase, staff as any)
      : { role: (staff as any)?.user_metadata?.role || 'Thu ngân', isAdmin: false };
    if (!canRolePerform('pos:operate', roleInfo)) {
      return NextResponse.json(
        { success: false, error: 'Tài khoản không có quyền chuyển hoặc gộp bàn trên POS.' },
        { status: 403 }
      );
    }

    // 1. Thử gọi RPC pos_transfer_table_cart
    let rpcSuccess = false;
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('pos_transfer_table_cart', {
        p_source_table_id: sourceTableId,
        p_target_table_id: targetTableId,
        p_staff_id: getSafeStaffUuid(staff.id),
      });

      if (!rpcError && rpcData && rpcData.success) {
        rpcSuccess = true;
        console.info('[pos/transfer-table] executionPath=rpc', {
          sourceTableId,
          targetTableId,
        });
      } else if (!rpcError && rpcData && rpcData.success === false) {
        console.error('[pos/transfer-table] RPC pos_transfer_table_cart lỗi nghiệp vụ (không fallback âm thầm):', rpcData);
        return NextResponse.json(
          { success: false, error: rpcData.error || 'Lỗi chuyển bàn RPC.', executionPath: 'rpc' },
          { status: 500 }
        );
      } else if (rpcError && !isRpcUnavailableError(rpcError)) {
        console.error('[pos/transfer-table] RPC pos_transfer_table_cart lỗi nghiêm trọng (không fallback âm thầm):', rpcError);
        return NextResponse.json(
          { success: false, error: rpcError.message || 'Lỗi chuyển bàn RPC.', executionPath: 'rpc' },
          { status: 500 }
        );
      } else if (rpcError) {
        console.warn('[pos/transfer-table] executionPath=fallback (RPC chưa sẵn sàng):', rpcError.message);
      }
    } catch (rpcErr: any) {
      if (!isRpcUnavailableError(rpcErr)) {
        console.error('[pos/transfer-table] Lỗi ngoại lệ khi gọi RPC pos_transfer_table_cart:', rpcErr);
        return NextResponse.json(
          { success: false, error: rpcErr?.message || 'Lỗi kết nối RPC chuyển bàn.', executionPath: 'rpc' },
          { status: 500 }
        );
      }
      console.warn('[pos/transfer-table] executionPath=fallback (RPC unavailable):', rpcErr?.message);
    }

    if (!rpcSuccess && typeof supabase.from === 'function') {
      // 2. Server-side Fallback
      // 2.1 Đọc draft bàn nguồn, bàn đích và tên bàn đích
      const [{ data: sourceDraft }, { data: targetDraft }, { data: targetTableRow }] = await Promise.all([
        supabase.from('pos_cart_drafts').select('*').eq('table_id', sourceTableId).maybeSingle(),
        supabase.from('pos_cart_drafts').select('*').eq('table_id', targetTableId).maybeSingle(),
        supabase.from('DSBAN').select('"Tên bàn"').eq('IDBAN', targetTableId).maybeSingle(),
      ]);
      const resolvedTargetTableName = String(targetTableRow?.['Tên bàn'] || '').trim();

      if (sourceDraft) {
        if (!targetDraft) {
          // Chuyển toàn bộ draft sang bàn đích
          await supabase
            .from('pos_cart_drafts')
            .update({
              table_id: targetTableId,
              version: Number(sourceDraft.version || 0) + 1,
              updated_by: staff.id,
              updated_at: new Date().toISOString(),
            })
            .eq('table_id', sourceTableId);
        } else {
          // Gộp hai giỏ hàng
          const sourceCart = Array.isArray(sourceDraft.cart) ? sourceDraft.cart : [];
          const targetCart = Array.isArray(targetDraft.cart) ? targetDraft.cart : [];
          const mergedCart = [...targetCart, ...sourceCart];

          await supabase
            .from('pos_cart_drafts')
            .update({
              cart: mergedCart,
              version: Math.max(Number(targetDraft.version || 0), Number(sourceDraft.version || 0)) + 1,
              updated_by: staff.id,
              updated_at: new Date().toISOString(),
            })
            .eq('table_id', targetTableId);

          await supabase.from('pos_cart_drafts').delete().eq('table_id', sourceTableId);
        }
      }

      // 2.2 Cập nhật trạng thái bàn trong DSBAN
      if (sourceTableId !== 'Khách mua về') {
        await supabase.from('DSBAN').update({ 'Trạng thái': 'Trống' }).eq('IDBAN', sourceTableId);
      }
      if (targetTableId !== 'Khách mua về') {
        await supabase.from('DSBAN').update({ 'Trạng thái': 'Đang sử dụng' }).eq('IDBAN', targetTableId);
      }

      // 2.3 Chuyển liên kết pos_orders chưa thanh toán sang bàn mới (cập nhật cả table_id lẫn table_name cho KDS)
      const orderTransferUpdate: Record<string, unknown> = {
        table_id: targetTableId,
        updated_at: new Date().toISOString(),
      };
      if (resolvedTargetTableName) {
        orderTransferUpdate.table_name = resolvedTargetTableName;
      }
      await supabase
        .from('pos_orders')
        .update(orderTransferUpdate)
        .eq('table_id', sourceTableId)
        .eq('payment_status', 'unpaid');
    }

    // Lấy giỏ hàng gộp cuối cùng của bàn đích để phản hồi cho client
    let finalTargetDraft: any = null;
    let mergedCart: any[] = [];
    if (typeof supabase.from === 'function') {
      try {
        const { data } = await supabase
          .from('pos_cart_drafts')
          .select('*')
          .eq('table_id', targetTableId)
          .maybeSingle();
        finalTargetDraft = data;
        if (Array.isArray(finalTargetDraft?.cart)) {
          mergedCart = finalTargetDraft.cart;
        }
      } catch {
        // Fallback nếu mock DB không hỗ trợ
      }
    }

    return NextResponse.json({
      success: true,
      sourceTableId,
      targetTableId,
      mergedCart,
      draft: finalTargetDraft || null,
      executionPath: rpcSuccess ? 'rpc' : 'fallback',
    });
  } catch (err: any) {
    console.error('Exception in transfer-table API:', err);
    return NextResponse.json({ success: false, error: err.message || 'Lỗi server khi chuyển bàn.' }, { status: 500 });
  }
}
