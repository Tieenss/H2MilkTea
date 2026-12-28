import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockGetAuthenticatedStaff,
  mockCreateAdminSupabaseClient,
  mockGetSafeStaffUuid,
  mockGetStaffRole,
} = vi.hoisted(() => ({
  mockGetAuthenticatedStaff: vi.fn(),
  mockCreateAdminSupabaseClient: vi.fn(),
  mockGetSafeStaffUuid: vi.fn((raw?: string | null) => {
    const val = String(raw || '').trim();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)
      ? val
      : null;
  }),
  mockGetStaffRole: vi.fn(async () => ({ role: 'Thu ngân', isAdmin: false })),
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: mockGetAuthenticatedStaff,
  createAdminSupabaseClient: mockCreateAdminSupabaseClient,
  getSafeStaffUuid: mockGetSafeStaffUuid,
  getStaffRole: mockGetStaffRole,
}));

import { POST as checkoutPOST } from '@/app/api/pos/checkout/route';
import { POST as transferTablePOST } from '@/app/api/pos/transfer-table/route';
import { PATCH as ordersPATCH } from '@/app/api/orders/route';
import { broadcastWithTimeout } from '@/lib/supabase/broadcast';

function makeCheckoutReq(body: unknown) {
  return new NextRequest('http://localhost/api/pos/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeEmptyCatalogChain() {
  const chain: any = {
    select: vi.fn(() => Promise.resolve({ data: [], error: null })),
  };
  return chain;
}

describe('Phase B1: RPC Primary Path, Fail-Fast, R-01/R-02/R-05/R-11 & Broadcast Timeout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthenticatedStaff.mockResolvedValue({
      id: 'staff_pos',
      email: 'thungan@h2.com',
      user_metadata: { username: 'thungan', name: 'Thu Ngân', role: 'Thu ngân' },
    });
  });

  describe('1. Checkout RPC Primary Path & Fail-Fast (R-01, R-02)', () => {
    it('đi qua nhánh RPC là chủ đạo (executionPath=rpc) và broadcast trạng thái completed tới tracking_token', async () => {
      const broadcastSend = vi.fn(async () => ({}));
      const removeChannel = vi.fn(async () => ({}));
      const mockChannel = {
        subscribe: vi.fn((cb: (status: string) => void) => {
          cb('SUBSCRIBED');
          return mockChannel;
        }),
        send: broadcastSend,
      };

      const mockSupabase = {
        from: vi.fn(() => makeEmptyCatalogChain()),
        rpc: vi.fn(async () => ({
          data: {
            success: true,
            invoice_id: 'INV-RPC-01',
            idempotent: false,
            settled_tracking_tokens: ['tok_qr_123'],
          },
          error: null,
        })),
        channel: vi.fn(() => mockChannel),
        removeChannel,
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const res = await checkoutPOST(
        makeCheckoutReq({
          tableId: 'BAN01',
          tableName: 'Bàn 01',
          invoiceId: 'INV-RPC-01',
          paymentForm: { paidAmount: 30000, paymentType: 'Tiền mặt' },
          cart: [{ id: 'SP01', name: 'Trà sữa', price: 30000, quantity: 1 }],
          linkedOrderIds: ['ord-1'],
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.executionPath).toBe('rpc');
      expect(mockSupabase.channel).toHaveBeenCalledWith('qr-order:tok_qr_123');
      expect(broadcastSend).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'broadcast',
          event: 'order-status',
          payload: expect.objectContaining({
            order_status: 'completed',
            kitchen_status: 'served',
            payment_status: 'paid',
          }),
        })
      );
      expect(removeChannel).toHaveBeenCalled();
    });

    it('trả 409 ALREADY_SETTLED và KHÔNG rơi âm thầm sang fallback khi bàn đã được thanh toán trên máy khác', async () => {
      const insertSpy = vi.fn();
      const mockSupabase = {
        from: vi.fn((table: string) => {
          if (table === 'HOADON') return { insert: insertSpy };
          return makeEmptyCatalogChain();
        }),
        rpc: vi.fn(async () => ({
          data: {
            success: false,
            code: 'ALREADY_SETTLED',
            invoice_id: 'INV-FIRST',
            error: 'Bàn này đã được thanh toán hoặc không còn đơn đang mở.',
          },
          error: null,
        })),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const res = await checkoutPOST(
        makeCheckoutReq({
          tableId: 'BAN01',
          tableName: 'Bàn 01',
          invoiceId: 'INV-SECOND',
          paymentForm: { paidAmount: 30000 },
          cart: [{ id: 'SP01', name: 'Trà sữa', price: 30000, quantity: 1 }],
        })
      );

      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.code).toBe('ALREADY_SETTLED');
      expect(json.executionPath).toBe('rpc');
      expect(insertSpy).not.toHaveBeenCalled();
    });

    it('trả 500 fail-fast khi RPC gặp lỗi SQL thật, không rơi sang fallback không nguyên tử', async () => {
      const insertSpy = vi.fn();
      const mockSupabase = {
        from: vi.fn((table: string) => {
          if (table === 'HOADON') return { insert: insertSpy };
          return makeEmptyCatalogChain();
        }),
        rpc: vi.fn(async () => ({
          data: null,
          error: { code: '40P01', message: 'deadlock detected' },
        })),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const res = await checkoutPOST(
        makeCheckoutReq({
          tableId: 'BAN02',
          invoiceId: 'INV-ERR-1',
          paymentForm: { paidAmount: 30000 },
          cart: [{ id: 'SP01', name: 'Trà sữa', price: 30000, quantity: 1 }],
        })
      );

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.executionPath).toBe('rpc');
      expect(insertSpy).not.toHaveBeenCalled();
    });

    it('chịu được RPC cũ chưa migrate (thiếu settled_tracking_tokens): không lỗi và ghi log cảnh báo', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const mockSupabase = {
        from: vi.fn(() => makeEmptyCatalogChain()),
        rpc: vi.fn(async () => ({
          data: {
            success: true,
            invoice_id: 'INV-OLD-RPC-01',
          },
          error: null,
        })),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const res = await checkoutPOST(
        makeCheckoutReq({
          tableId: 'BAN01',
          tableName: 'Bàn 01',
          invoiceId: 'INV-OLD-RPC-01',
          paymentForm: { paidAmount: 30000, paymentType: 'Tiền mặt' },
          cart: [{ id: 'SP01', name: 'Trà sữa', price: 30000, quantity: 1 }],
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.invoiceId).toBe('INV-OLD-RPC-01');
      expect(json.executionPath).toBe('rpc');
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('chưa trả về settled_tracking_tokens')
      );
      warnSpy.mockRestore();
    });

    it('thanh toán 2 lần liên tiếp cùng bàn, cùng món tạo ra 2 hóa đơn KHÁC nhau', async () => {
      const rpcCalls: any[] = [];
      const mockSupabase = {
        from: vi.fn(() => makeEmptyCatalogChain()),
        rpc: vi.fn(async (_fn: string, args: any) => {
          rpcCalls.push(args.payload);
          return {
            data: {
              success: true,
              invoice_id: args.payload.invoice.IDHOADON,
              idempotent: false,
              settled_tracking_tokens: [],
            },
            error: null,
          };
        }),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const item = { id: 'SP01', name: 'Trà sữa trân châu', price: 32000, quantity: 1 };
      const res1 = await checkoutPOST(
        makeCheckoutReq({
          tableId: 'BAN03',
          tableName: 'Bàn 03',
          invoiceId: 'INV-SEQ-1',
          idempotencyKey: 'pos:BAN03:v1:t1',
          paymentForm: { paidAmount: 32000, paymentType: 'Tiền mặt' },
          cart: [item],
        })
      );
      const res2 = await checkoutPOST(
        makeCheckoutReq({
          tableId: 'BAN03',
          tableName: 'Bàn 03',
          invoiceId: 'INV-SEQ-2',
          idempotencyKey: 'pos:BAN03:v1:t2',
          paymentForm: { paidAmount: 32000, paymentType: 'Tiền mặt' },
          cart: [item],
        })
      );

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      const j1 = await res1.json();
      const j2 = await res2.json();
      expect(j1.invoiceId).toBe('INV-SEQ-1');
      expect(j2.invoiceId).toBe('INV-SEQ-2');
      expect(j1.invoiceId).not.toBe(j2.invoiceId);
      expect(rpcCalls).toHaveLength(2);
    });

    it('hỗ trợ thanh toán đơn mang đi (không bàn) và đơn có linked_order_ids rỗng', async () => {
      const rpcPayloads: any[] = [];
      const mockSupabase = {
        from: vi.fn(() => makeEmptyCatalogChain()),
        rpc: vi.fn(async (_fn: string, args: any) => {
          rpcPayloads.push(args.payload);
          return {
            data: {
              success: true,
              invoice_id: args.payload.invoice.IDHOADON,
              idempotent: false,
              settled_tracking_tokens: [],
            },
            error: null,
          };
        }),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const resTakeaway = await checkoutPOST(
        makeCheckoutReq({
          invoiceId: 'INV-TAKEAWAY-1',
          paymentForm: { paidAmount: 50000, paymentType: 'Tiền mặt' },
          cart: [{ id: 'SP01', name: 'Trà đào', price: 35000, quantity: 1 }],
          linkedOrderIds: [],
        })
      );
      expect(resTakeaway.status).toBe(200);
      expect(rpcPayloads[0].table_id).toBe('Khách mua về');
      expect(rpcPayloads[0].linked_order_ids).toEqual([]);
      expect(rpcPayloads[0].invoice['Trạng thái sự dụng bàn']).toBe('Mang về');
    });

    it('bảo toàn chính xác chiết khấu, VAT và tiền thừa trước-sau khi gửi vào RPC pos_pay_order', async () => {
      let capturedPayload: any = null;
      const mockSupabase = {
        from: vi.fn(() => makeEmptyCatalogChain()),
        rpc: vi.fn(async (_fn: string, args: any) => {
          capturedPayload = args.payload;
          return {
            data: {
              success: true,
              invoice_id: args.payload.invoice.IDHOADON,
              idempotent: false,
              settled_tracking_tokens: [],
            },
            error: null,
          };
        }),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      // 2 ly * 40.000 = 80.000; VAT = 8.000; Giảm giá = 10.000 -> Khách phải trả = 78.000; Khách đưa 100.000 -> Thừa 22.000
      const res = await checkoutPOST(
        makeCheckoutReq({
          tableId: 'BAN04',
          tableName: 'Bàn 04',
          invoiceId: 'INV-VAT-DISC-1',
          totalAmount: 80000,
          invoice: {
            IDHOADON: 'INV-VAT-DISC-1',
            VAT: 8000,
            'Giảm giá': 10000,
            'Khách hàng': 'Nguyễn Thị VIP',
            'Khách trả': 100000,
          },
          paymentForm: {
            customer: 'Nguyễn Thị VIP',
            discount: 10000,
            paidAmount: 100000,
            paymentType: 'Tiền mặt',
            totalAmount: 80000,
          },
          cart: [{ id: 'SP01', name: 'Matcha Latte', price: 40000, quantity: 2 }],
        })
      );

      expect(res.status).toBe(200);
      expect(capturedPayload).not.toBeNull();
      expect(capturedPayload.invoice['Tổng tiền']).toBe(80000);
      expect(capturedPayload.invoice['VAT']).toBe(8000);
      expect(capturedPayload.invoice['Giảm giá']).toBe(10000);
      expect(capturedPayload.invoice['Khách trả']).toBe(100000);
      // Tiền thừa = 100.000 - (80.000 + 8.000 - 10.000) = 22.000
      expect(capturedPayload.invoice['Tiền thừa']).toBe(22000);
      expect(capturedPayload.invoice['Khách hàng']).toBe('Nguyễn Thị VIP');
    });
  });

  describe('2. Transfer Table RPC, getSafeStaffUuid & cập nhật table_name cho KDS (R-05)', () => {
    it('truyền getSafeStaffUuid(staff.id) và trả executionPath=rpc khi RPC thành công', async () => {
      const mockSupabase = {
        rpc: vi.fn(async () => ({
          data: { success: true, source_table_id: 'BAN01', target_table_id: 'BAN02' },
          error: null,
        })),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const res = await transferTablePOST(
        new NextRequest('http://localhost/api/pos/transfer-table', {
          method: 'POST',
          body: JSON.stringify({ sourceTableId: 'BAN01', targetTableId: 'BAN02' }),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.executionPath).toBe('rpc');
      expect(mockSupabase.rpc).toHaveBeenCalledWith('pos_transfer_table_cart', {
        p_source_table_id: 'BAN01',
        p_target_table_id: 'BAN02',
        p_staff_id: null,
      });

      const validUuid = '11111111-1111-4111-8111-111111111111';
      mockGetAuthenticatedStaff.mockResolvedValueOnce({ id: validUuid });
      await transferTablePOST(
        new NextRequest('http://localhost/api/pos/transfer-table', {
          method: 'POST',
          body: JSON.stringify({ sourceTableId: 'BAN01', targetTableId: 'BAN03' }),
        })
      );
      expect(mockSupabase.rpc).toHaveBeenLastCalledWith('pos_transfer_table_cart', {
        p_source_table_id: 'BAN01',
        p_target_table_id: 'BAN03',
        p_staff_id: validUuid,
      });
    });

    it('trả 500 fail-fast khi RPC transfer-table báo lỗi thật, không rơi sang fallback', async () => {
      const fromSpy = vi.fn();
      const mockSupabase = {
        rpc: vi.fn(async () => ({
          data: null,
          error: { code: '22P02', message: 'invalid input syntax for type uuid' },
        })),
        from: fromSpy,
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const res = await transferTablePOST(
        new NextRequest('http://localhost/api/pos/transfer-table', {
          method: 'POST',
          body: JSON.stringify({ sourceTableId: 'BAN01', targetTableId: 'BAN02' }),
        })
      );

      expect(res.status).toBe(500);
      expect(fromSpy).not.toHaveBeenCalled();
    });

    it('cập nhật cả table_id lẫn table_name trong pos_orders ở nhánh fallback khi RPC chưa tồn tại', async () => {
      let updatedPosOrdersPayload: Record<string, unknown> | null = null;
      const mockSupabase = {
        rpc: vi.fn(async () => ({
          data: null,
          error: { code: 'PGRST202', message: 'Could not find the function pos_transfer_table_cart' },
        })),
        from: vi.fn((table: string) => {
          const chain: any = {
            select: vi.fn(() => chain),
            eq: vi.fn(() => chain),
            delete: vi.fn(() => chain),
            update: vi.fn((payload: Record<string, unknown>) => {
              if (table === 'pos_orders') updatedPosOrdersPayload = payload;
              return chain;
            }),
            maybeSingle: vi.fn(async () => {
              if (table === 'DSBAN') return { data: { 'Tên bàn': 'Bàn 05 (Vườn)' }, error: null };
              return { data: null, error: null };
            }),
          };
          return chain;
        }),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabase);

      const res = await transferTablePOST(
        new NextRequest('http://localhost/api/pos/transfer-table', {
          method: 'POST',
          body: JSON.stringify({ sourceTableId: 'BAN01', targetTableId: 'BAN05' }),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.executionPath).toBe('fallback');
      expect(updatedPosOrdersPayload).toMatchObject({
        table_id: 'BAN05',
        table_name: 'Bàn 05 (Vườn)',
      });
    });
  });

  describe('3. PATCH /api/orders State Machine (R-11) & Broadcast Timeout', () => {
    it('cho phép chuyển accepted -> completed và chặn completed -> accepted (409)', async () => {
      const mockSupabaseForComplete = {
        from: vi.fn(() => {
          const chain: any = {
            select: vi.fn(() => chain),
            eq: vi.fn(() => chain),
            single: vi.fn(async () => ({
              data: { id: 'ord-1', order_status: 'accepted', status_version: 1, tracking_token: null },
              error: null,
            })),
            update: vi.fn(() => chain),
            maybeSingle: vi.fn(async () => ({
              data: {
                id: 'ord-1',
                order_status: 'completed',
                kitchen_status: 'served',
                payment_status: 'paid',
                tracking_token: null,
              },
              error: null,
            })),
          };
          return chain;
        }),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabaseForComplete);

      const resOk = await ordersPATCH(
        new NextRequest('http://localhost/api/orders', {
          method: 'PATCH',
          body: JSON.stringify({ id: 'ord-1', orderStatus: 'completed', kitchenStatus: 'served' }),
        })
      );
      expect(resOk.status).toBe(200);

      const mockSupabaseCompleted = {
        from: vi.fn(() => {
          const chain: any = {
            select: vi.fn(() => chain),
            eq: vi.fn(() => chain),
            single: vi.fn(async () => ({
              data: { id: 'ord-2', order_status: 'completed', status_version: 3 },
              error: null,
            })),
          };
          return chain;
        }),
      };
      mockCreateAdminSupabaseClient.mockReturnValue(mockSupabaseCompleted);

      const resInvalid = await ordersPATCH(
        new NextRequest('http://localhost/api/orders', {
          method: 'PATCH',
          body: JSON.stringify({ id: 'ord-2', orderStatus: 'accepted' }),
        })
      );
      expect(resInvalid.status).toBe(409);
    });

    it('broadcastWithTimeout không treo khi gặp CHANNEL_ERROR và luôn removeChannel', async () => {
      const removeChannel = vi.fn(async () => ({}));
      const ch: any = {
        subscribe: vi.fn((cb: (status: string) => void) => {
          cb('CHANNEL_ERROR');
          return ch;
        }),
        send: vi.fn(),
      };
      const fakeSupabase = {
        channel: vi.fn(() => ch),
        removeChannel,
      };

      const ok = await broadcastWithTimeout(fakeSupabase, 'qr-order:t1', 'order-status', { ok: true }, 200);
      expect(ok).toBe(false);
      expect(ch.send).not.toHaveBeenCalled();
      expect(removeChannel).toHaveBeenCalledWith(ch);
    });
  });

  describe('4. Migration & Rollback (.down.sql) Parity Check', () => {
    it('file migration B1 và file rollback tương ứng đều tồn tại và định nghĩa đủ 2 hàm RPC', () => {
      const rootDir = path.resolve(__dirname, '../..');
      const upPath = path.join(rootDir, 'supabase/migrations/202612020001_pos_rpc_b1_hardening.sql');
      const downPath = path.join(rootDir, 'supabase/rollbacks/202612020001_pos_rpc_b1_hardening.down.sql');

      expect(fs.existsSync(upPath)).toBe(true);
      expect(fs.existsSync(downPath)).toBe(true);

      const upSql = fs.readFileSync(upPath, 'utf8');
      const downSql = fs.readFileSync(downPath, 'utf8');

      expect(upSql).toContain('create or replace function public.pos_pay_order');
      expect(upSql).toContain('create or replace function public.pos_transfer_table_cart');
      expect(upSql).toContain('ALREADY_SETTLED');
      expect(upSql).toContain('settled_tracking_tokens');
      expect(upSql).toContain('table_name =');

      expect(downSql).toContain('create or replace function public.pos_pay_order');
      expect(downSql).toContain('create or replace function public.pos_transfer_table_cart');
    });
  });
});
