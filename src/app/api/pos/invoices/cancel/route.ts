import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabaseClient, getAuthenticatedStaff } from '@/lib/supabase/server';
import { resolveStaffAccess } from '@/lib/auth/rbac';
import { parseFlexibleDecimal } from '@/utils/numberValidation';

export const dynamic = 'force-dynamic';

/**
 * POST /api/pos/invoices/cancel
 * Đợt 2 (2.6): Hủy hóa đơn nguyên tử qua RPC pos_cancel_invoice:
 * - Đánh dấu HOADON."Trạng thái" = 'Đã hủy' kèm vết kiểm toán
 * - Hoàn trả nguyên liệu BOM vào NGUYENLIEU & ghi KHO_LEDGER
 * - Trừ lại điểm tích lũy, tổng chi tiêu & công nợ KHACHHANG
 * Chỉ Admin / Quản lý mới được phép hủy hóa đơn.
 */
export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request.headers.get('cookie') || '');
    if (!staff) {
      return NextResponse.json(
        { success: false, error: 'Phiên đăng nhập đã hết hạn.' },
        { status: 401 }
      );
    }

    const supabase = createAdminSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'Dịch vụ dữ liệu chưa sẵn sàng.' },
        { status: 503 }
      );
    }

    const access = await resolveStaffAccess(supabase, staff as any);
    if (!access.isAdmin && !access.isManager) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Quản trị viên hoặc Quản lý mới có quyền hủy hóa đơn và hoàn kho.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const invoiceId = String(body?.invoiceId || body?.IDHOADON || '').trim();
    const reason = String(body?.reason || body?.cancel_reason || 'Quản lý yêu cầu hủy hóa đơn').trim().slice(0, 300);
    const staffName = String(
      staff.name || staff.user_metadata?.name || access.username || staff.email || 'Quản lý'
    ).trim();

    if (!invoiceId) {
      return NextResponse.json(
        { success: false, error: 'Thiếu mã hóa đơn cần hủy.' },
        { status: 400 }
      );
    }

    // 1. Ưu tiên gọi RPC nguyên tử pos_cancel_invoice trên PostgreSQL
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('pos_cancel_invoice', {
        p_invoice_id: invoiceId,
        p_reason: reason,
        p_staff_name: staffName,
      });

      if (!rpcError && rpcData) {
        if (rpcData.success) {
          return NextResponse.json({
            success: true,
            invoiceId: rpcData.invoice_id || invoiceId,
            alreadyCancelled: Boolean(rpcData.already_cancelled),
            auditNote: rpcData.audit_note || '',
            refundedMaterialsCount: Number(rpcData.refunded_materials_count || 0),
            customerReversed: Boolean(rpcData.customer_reversed),
            pointsDeducted: Number(rpcData.points_deducted || 0),
          });
        }
        const status = String(rpcData.error || '').includes('Không tìm thấy') ? 404 : 400;
        return NextResponse.json(
          { success: false, error: rpcData.error || 'Không thể hủy hóa đơn.' },
          { status }
        );
      }
    } catch (rpcErr) {
      console.warn('RPC pos_cancel_invoice không khả dụng, dùng fallback server-side:', rpcErr);
    }

    // 2. Fallback server-side khi RPC chưa được cài trên DB hoặc trong môi trường unit mock
    const { data: invoice, error: readErr } = await supabase
      .from('HOADON')
      .select('*')
      .eq('IDHOADON', invoiceId)
      .maybeSingle();

    if (readErr || !invoice) {
      return NextResponse.json(
        { success: false, error: `Không tìm thấy hóa đơn ${invoiceId}.` },
        { status: 404 }
      );
    }

    if (String(invoice['Trạng thái'] || '').trim() === 'Đã hủy') {
      return NextResponse.json({
        success: true,
        invoiceId,
        alreadyCancelled: true,
        message: 'Hóa đơn đã ở trạng thái Đã hủy trước đó.',
      });
    }

    const auditNote = `[ĐÃ HỦY] ${reason} (Bởi: ${staffName} lúc ${new Date().toLocaleString('vi-VN')})`;
    const nextNote = invoice['Ghi chú'] ? `${invoice['Ghi chú']} | ${auditNote}` : auditNote;

    const { error: updateErr } = await supabase
      .from('HOADON')
      .update({
        'Trạng thái': 'Đã hủy',
        'Ghi chú': nextNote,
      })
      .eq('IDHOADON', invoiceId);

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: 'Không thể cập nhật trạng thái hủy hóa đơn: ' + updateErr.message },
        { status: 500 }
      );
    }

    // Hoàn kho BOM theo HOADONDETAIL x CAUHINH (fallback)
    let refundedMaterialsCount = 0;
    try {
      const [{ data: details }, { data: cauhinh }, { data: nguyenlieu }] = await Promise.all([
        supabase.from('HOADONDETAIL').select('*').eq('IDHOADON', invoiceId),
        supabase.from('CAUHINH').select('*'),
        supabase.from('NGUYENLIEU').select('*'),
      ]);

      const refundMap = new Map<string, number>();
      for (const d of (details || []) as any[]) {
        const qty = Number(d['Số lượng']) || 0;
        if (qty <= 0 || !d.IDSP) continue;
        const configs = ((cauhinh || []) as any[]).filter(
          (c) => String(c.IDSP || '').trim() === String(d.IDSP).trim() && c['Trạng thái'] !== 'Ngừng hoạt động'
        );
        for (const cfg of configs) {
          const idNvl = String(cfg.IDNguyenLieu || '').trim();
          if (!idNvl) continue;
          const conv = parseFlexibleDecimal(cfg['Số lượng quy đổi']);
          const base = parseFlexibleDecimal(cfg['Số lượng cần']);
          const perUnit = !Number.isNaN(conv) && conv > 0 ? conv : !Number.isNaN(base) && base > 0 ? base : 0;
          if (perUnit > 0) {
            refundMap.set(idNvl, (refundMap.get(idNvl) || 0) + qty * perUnit);
          }
        }
      }

      for (const [idNvl, qtyRefund] of refundMap.entries()) {
        const mat = ((nguyenlieu || []) as any[]).find((m) => String(m.IDNguyenLieu || '').trim() === idNvl);
        if (mat && Object.prototype.hasOwnProperty.call(mat, 'Số lượng tồn')) {
          const prevStock = parseFlexibleDecimal(mat['Số lượng tồn']) || 0;
          const nextStock = Math.round((prevStock + qtyRefund) * 1000) / 1000;
          await supabase.from('NGUYENLIEU').update({ 'Số lượng tồn': nextStock }).eq('IDNguyenLieu', idNvl);
          refundedMaterialsCount += 1;
        }
      }
    } catch (bomRefundErr) {
      console.warn('Hoàn kho BOM fallback gặp cảnh báo:', bomRefundErr);
    }

    return NextResponse.json({
      success: true,
      invoiceId,
      auditNote,
      refundedMaterialsCount,
      customerReversed: false,
    });
  } catch (err: any) {
    console.error('Exception in POST /api/pos/invoices/cancel:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Lỗi server khi hủy hóa đơn.' },
      { status: 500 }
    );
  }
}
