import crypto from 'node:crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { broadcastWithTimeout } from '@/lib/supabase/broadcast';

export interface SePayWebhookBody {
  id: number;
  gateway: string;
  transactionDate: string;
  accountNumber: string;
  code?: string | null;
  content?: string;
  transferType?: 'in' | 'out';
  transferAmount?: number;
  accumulated?: number;
  subAccount?: string | null;
  referenceCode?: string;
  description?: string;
}

export function extractPaymentKeywords(content: string = '') {
  const normalized = content.toUpperCase();

  // 1. Tìm mã hóa đơn (ví dụ: H2 HD1024, H2 HD 1024, HD1024, INV-1234, INV 1234, H2-INV1024)
  const invoiceMatch = normalized.match(/(?:H2[_\s-]?)?((?:HD|INV)[-_\s]?[A-Z0-9]+)/i);
  const matchedInvoiceCode = invoiceMatch ? invoiceMatch[1].replace(/\s+/g, '') : null;

  // 2. Tìm mã bàn (ví dụ: BAN01, BAN 01, BÀN 01, BAN-1)
  const tableMatch = normalized.match(/(?:BAN|BÀN)[_\s-]?0*([1-9][0-9]?)/i);
  let matchedTableId: string | null = null;
  if (tableMatch) {
    const tableNum = parseInt(tableMatch[1], 10);
    matchedTableId = `BAN${String(tableNum).padStart(2, '0')}`;
  }

  return { matchedInvoiceCode, matchedTableId };
}

// In-memory LRU / Set để chống xử lý trùng lặp giao dịch (Idempotency Guard)
const processedTransactionIds = new Set<string | number>();

function markTransactionProcessed(id: string | number) {
  if (processedTransactionIds.size > 1000) {
    const toDelete = Array.from(processedTransactionIds).slice(0, 500);
    toDelete.forEach((t) => processedTransactionIds.delete(t));
  }
  processedTransactionIds.add(id);
}

export function resetProcessedSePayTransactions() {
  processedTransactionIds.clear();
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).json({ success: false, error: `Method ${req.method} Not Allowed` });
  }

  // 1. Xác thực API Key từ SePay theo cơ chế fail-closed (bắt buộc cấu hình SEPAY_API_KEY)
  const expectedApiKey = (process.env.SEPAY_API_KEY || '').trim();
  if (!expectedApiKey) {
    return res.status(503).json({
      success: false,
      error: 'SePay Webhook chưa được cấu hình SEPAY_API_KEY trên máy chủ.',
    });
  }

  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^(?:Apikey|Bearer)\s+(.+)$/i);
  const providedKey = (match ? match[1] : authHeader).trim();

  const expectedBuf = Buffer.from(expectedApiKey, 'utf8');
  const providedBuf = Buffer.from(providedKey, 'utf8');
  const isValidKey =
    providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (!isValidKey) {
    console.warn('[SePay Webhook] Unauthorized request received');
    return res.status(401).json({ success: false, error: 'Unauthorized: Invalid SePay API Key' });
  }

  const payload: SePayWebhookBody = req.body || {};
  const transactionId = payload.id;

  // 1.1 Kiểm tra Idempotency Guard từ bộ nhớ đệm: Nếu giao dịch đã xử lý -> Phản hồi 200 ngay, không xử lý lại
  if (transactionId && processedTransactionIds.has(transactionId)) {
    return res.status(200).json({
      success: true,
      message: 'Giao dịch đã được ghi nhận và xử lý trước đó (Idempotent replay).',
      isDuplicate: true,
      transactionId,
    });
  }

  // 2. Chỉ xử lý giao dịch tiền vào (transferType === 'in')
  if (payload.transferType && payload.transferType !== 'in') {
    return res.status(200).json({ success: true, message: 'Bỏ qua giao dịch tiền ra (outgoing transfer).' });
  }

  const transferAmount = Number(payload.transferAmount || 0);
  const content = String(payload.content || '');

  // 3. Phân tích nội dung chuyển khoản để nhận diện Hóa đơn hoặc Bàn
  const { matchedInvoiceCode, matchedTableId } = extractPaymentKeywords(content);

  const supabase = createAdminSupabaseClient();
  let updatedInvoiceId: string | null = null;
  let resolvedTableId: string | null = matchedTableId;

  if (supabase) {
    try {
      // 4.1 Nếu tìm thấy mã hóa đơn trong nội dung chuyển khoản
      if (matchedInvoiceCode) {
        // Tìm hóa đơn khớp chính xác hoặc khớp chuỗi (lấy kèm Tạm tính, VAT, Giảm giá để đối soát thực thu)
        const safeInvoiceCode = matchedInvoiceCode.replace(/[,()]/g, '');
        const { data: invoices } = await supabase
          .from('HOADON')
          .select('IDHOADON, IDBAN, "Tạm tính", "Tổng tiền", "VAT", "Giảm giá", "Trạng thái", "Ghi chú"')
          .or(`IDHOADON.eq.${safeInvoiceCode},IDHOADON.ilike.%${safeInvoiceCode}%`)
          .limit(1);

        if (invoices && invoices.length > 0) {
          const inv = invoices[0];
          updatedInvoiceId = inv.IDHOADON;
          resolvedTableId = resolvedTableId || inv.IDBAN;

          // 🛡️ Idempotency DB check: Nếu hóa đơn đã được thanh toán trước đó
          if (inv['Trạng thái'] === 'Đã thanh toán') {
            if (transactionId) markTransactionProcessed(transactionId);
            return res.status(200).json({
              success: true,
              message: 'Hóa đơn này đã được thanh toán trước đó (Idempotent).',
              isDuplicate: true,
              transactionId,
              matchedInvoiceId: updatedInvoiceId,
              matchedTableId: resolvedTableId,
            });
          }

          // Đối soát số tiền chuyển khoản phải >= số tiền thực thu cần thanh toán
          const hasSubtotalColumn = inv['Tạm tính'] !== null && inv['Tạm tính'] !== undefined;
          const expectedNetTotal = hasSubtotalColumn
            ? Math.max(0, Number(inv['Tổng tiền'] || 0))
            : Math.max(
                0,
                Number(inv['Tổng tiền'] || 0) + Number(inv['VAT'] || 0) - Number(inv['Giảm giá'] || 0)
              );

          if (expectedNetTotal > 0 && transferAmount < expectedNetTotal) {
            return res.status(400).json({
              success: false,
              error: `Số tiền chuyển khoản (${transferAmount}) nhỏ hơn số tiền cần thanh toán (${expectedNetTotal}).`,
              expectedAmount: expectedNetTotal,
              receivedAmount: transferAmount,
              matchedInvoiceId: updatedInvoiceId,
            });
          }

          // Cập nhật trạng thái hóa đơn sang Đã thanh toán
          await supabase
            .from('HOADON')
            .update({
              'Trạng thái': 'Đã thanh toán',
              'Loại thanh toán': 'Chuyển khoản SePay',
              'Khách trả': transferAmount,
              'Tiền thừa': Math.max(0, transferAmount - expectedNetTotal),
              'Ghi chú': `Thanh toán tự động qua SePay GD #${payload.id || 'N/A'} lúc ${new Date().toLocaleString('vi-VN')}`,
            })
            .eq('IDHOADON', inv.IDHOADON);
        }
      }

      // 4.2 Nếu có mã bàn (từ nội dung hoặc từ hóa đơn vừa tìm thấy)
      if (resolvedTableId && resolvedTableId !== 'Khách mua về') {
        // Cập nhật trạng thái bàn về 'Trống'
        await supabase
          .from('DSBAN')
          .update({ 'Trạng thái': 'Trống' })
          .eq('IDBAN', resolvedTableId);

        // Xóa giỏ draft của bàn
        await supabase
          .from('pos_cart_drafts')
          .delete()
          .eq('table_id', resolvedTableId);

        // Hoàn tất và dọn dẹp các đơn bếp chưa thanh toán của bàn đó
        await supabase
          .from('pos_orders')
          .update({
            payment_status: 'paid',
            order_status: 'completed',
            kitchen_status: 'served',
            payment_method: 'Chuyển khoản SePay',
            updated_at: new Date().toISOString(),
          })
          .eq('table_id', resolvedTableId)
          .eq('payment_status', 'unpaid');
      }

      // 5. Gửi Realtime Broadcast tới toàn bộ màn hình POS đang mở (đồng bộ cả 2 kênh kèm timeout)
      const broadcastPayload = {
        transactionId: payload.id,
        gateway: payload.gateway,
        accountNumber: payload.accountNumber,
        amount: transferAmount,
        content,
        matchedTableId: resolvedTableId,
        matchedInvoiceId: updatedInvoiceId,
        timestamp: new Date().toISOString(),
      };
      await Promise.all([
        broadcastWithTimeout(supabase, 'h2:global-pos-sync', 'sepay_payment_received', broadcastPayload),
        broadcastWithTimeout(supabase, 'pos-all-cart-drafts-global', 'sepay_payment_received', broadcastPayload),
      ]);
    } catch (dbErr) {
      console.error('[SePay Webhook] Database processing error:', dbErr);
    }
  }

  if (transactionId) {
    markTransactionProcessed(transactionId);
  }

  return res.status(200).json({
    success: true,
    message: 'SePay Webhook đã xử lý thành công giao dịch.',
    transactionId: payload.id,
    amount: transferAmount,
    matchedTableId: resolvedTableId,
    matchedInvoiceId: updatedInvoiceId,
  });
}
