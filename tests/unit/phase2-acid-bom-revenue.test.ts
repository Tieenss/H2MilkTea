import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { getAuthenticatedStaff, createAdminSupabaseClient } = vi.hoisted(() => ({
  getAuthenticatedStaff: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff,
  createAdminSupabaseClient,
}));

import { POST as checkoutPOST } from '@/app/api/pos/checkout/route';
import { POST as cancelInvoicePOST } from '@/app/api/pos/invoices/cancel/route';
import { POST as decisionPOST } from '@/app/api/pos/orders/decision/route';
import {
  computeInvoiceNetAmount,
  computeInvoiceCollectedAndDebt,
} from '@/hooks/useReportData';

describe('Phase 2 (P0): Schema ACID, BOM Stock, Cancel Invoice, Net Revenue & QR Merge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('2.1-2.6: Migration & Rollback SQL chứa đầy đủ FK, TIMESTAMPTZ, KHO_LEDGER, pos_pay_order & pos_cancel_invoice', () => {
    const migPath = path.resolve(process.cwd(), 'supabase/migrations/202612100002_phase2_schema_acid_bom.sql');
    const rbPath = path.resolve(process.cwd(), 'supabase/rollbacks/202612100002_phase2_schema_acid_bom.down.sql');
    const migSql = fs.readFileSync(migPath, 'utf8');
    const rbSql = fs.readFileSync(rbPath, 'utf8');

    expect(migSql).toContain('fk_hoadondetail_hoadon');
    expect(migSql).toContain('fk_hoadondetail_dmhh');
    expect(migSql).toContain('fk_cauhinh_dmhh');
    expect(migSql).toContain('fk_cauhinh_nguyenlieu');
    expect(migSql).toContain('fk_pos_orders_dsban');
    expect(migSql).toContain('idx_hoadon_created_at');
    expect(migSql).toContain('CREATE TABLE IF NOT EXISTS public."KHO_LEDGER"');
    expect(migSql).toContain('BAN_HANG_BOM');
    expect(migSql).toContain('HOAN_KHO_HUY_DON');
    expect(migSql).toContain('CREATE OR REPLACE FUNCTION public.pos_pay_order');
    expect(migSql).toContain('CREATE OR REPLACE FUNCTION public.pos_cancel_invoice');
    expect(migSql).toContain('REVOKE ALL ON FUNCTION public.pos_pay_order(jsonb) FROM PUBLIC, anon, authenticated');
    expect(migSql).toContain('REVOKE ALL ON FUNCTION public.pos_cancel_invoice(text, text, text) FROM PUBLIC, anon, authenticated');

    expect(rbSql).toContain('DROP FUNCTION IF EXISTS public.pos_cancel_invoice');
    expect(rbSql).toContain('DROP TABLE IF EXISTS public."KHO_LEDGER"');
  });

  it('2.4 & 2.5: Checkout lưu Tạm tính = 100.000đ, Giảm giá = 20.000đ, Tổng tiền thực thu = 80.000đ xuống pos_pay_order', async () => {
    getAuthenticatedStaff.mockResolvedValue({
      id: 'uid-admin',
      email: 'admin@h2.com',
      user_metadata: { username: 'admin', role: 'Admin', name: 'Admin' },
    });

    let capturedRpcPayload: any = null;
    const makeTableChain = (table: string): any => {
      const chain: any = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        or: vi.fn(() => chain),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        then: (resolve: any) => {
          if (table === 'DMHH') {
            return resolve({
              data: [{ IDSP: 'SP001', 'Tên sản phẩm': 'Trà sữa Oolong', 'Đơn giá': 50000, 'Loại sản phẩm': 'Trà sữa', 'Đơn vị tính': 'Ly' }],
              error: null,
            });
          }
          if (table === 'KHACHHANG') {
            return resolve({
              data: [{ IDKHACHHANG: 'KH01', 'Tên khách hàng': 'Nguyễn VIP', 'Loại khách hàng': 'Khách kim cương', 'Số điện thoại': '0900000001' }],
              error: null,
            });
          }
          return resolve({ data: [], error: null });
        },
      };
      return chain;
    };

    createAdminSupabaseClient.mockReturnValue({
      from: vi.fn((table: string) => makeTableChain(table)),
      rpc: vi.fn(async (fnName: string, args: any) => {
        if (fnName === 'pos_pay_order') {
          capturedRpcPayload = args.payload;
          return {
            data: {
              success: true,
              invoice_id: 'HD-VIP-01',
              net_total: 80000,
              bom_deducted_count: 2,
              customer_update: { customer_id: 'KH01', points_added: 12, new_tier: 'Khách kim cương', tier_upgraded: false },
            },
            error: null,
          };
        }
        return { data: null, error: null };
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/pos/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        invoiceId: 'HD-VIP-01',
        tableId: 'BAN01',
        cart: [{ id: 'SP001', name: 'Trà sữa Oolong', price: 50000, quantity: 2 }],
        paymentForm: {
          customer: 'Nguyễn VIP',
          customerId: 'KH01',
          discount: 20000,
          paidAmount: 80000,
          paymentType: 'Tiền mặt',
        },
      }),
    });

    const res = await checkoutPOST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.serverSummary).toMatchObject({ subtotal: 100000, discount: 20000, finalAmount: 80000 });
    expect(body.bomDeductedCount).toBe(2);
    expect(body.customerUpdate.points_added).toBe(12);

    expect(capturedRpcPayload.invoice['Tạm tính']).toBe(100000);
    expect(capturedRpcPayload.invoice['Giảm giá']).toBe(20000);
    expect(capturedRpcPayload.invoice['Tổng tiền']).toBe(80000);
    expect(capturedRpcPayload.customer_id).toBe('KH01');
  });

  it('2.6: POST /api/pos/invoices/cancel chặn 401/403 non-Manager và gọi RPC pos_cancel_invoice hoàn kho + hoàn điểm', async () => {
    // 1. Unauthenticated -> 401
    getAuthenticatedStaff.mockResolvedValueOnce(null);
    const res401 = await cancelInvoicePOST(
      new NextRequest('http://localhost:3000/api/pos/invoices/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invoiceId: 'HD01', reason: 'Khách đổi ý' }),
      })
    );
    expect(res401.status).toBe(401);

    // 2. Cashier -> 403
    getAuthenticatedStaff.mockResolvedValueOnce({
      id: 'uid-cashier',
      email: 'thungan@h2.com',
      user_metadata: { username: 'thungan', role: 'Thu ngân' },
    });
    createAdminSupabaseClient.mockReturnValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          or: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: { username: 'thungan', 'Phân quyền': 'Thu ngân', 'Quyền View': 'POS Bán hàng' },
              error: null,
            })),
          })),
        })),
      })),
    });
    const res403 = await cancelInvoicePOST(
      new NextRequest('http://localhost:3000/api/pos/invoices/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invoiceId: 'HD01', reason: 'Khách đổi ý' }),
      })
    );
    expect(res403.status).toBe(403);

    // 3. Admin -> 200 & gọi pos_cancel_invoice RPC
    getAuthenticatedStaff.mockResolvedValueOnce({
      id: 'uid-admin',
      email: 'admin@h2.com',
      name: 'Quản trị viên',
      user_metadata: { username: 'admin', role: 'Admin' },
    });
    const rpcSpy = vi.fn(async () => ({
      data: {
        success: true,
        invoice_id: 'HD-VIP-01',
        audit_note: '[ĐÃ HỦY] Nhập nhầm món',
        refunded_materials_count: 3,
        customer_reversed: true,
        points_deducted: 12,
      },
      error: null,
    }));
    createAdminSupabaseClient.mockReturnValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          or: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: { username: 'admin', 'Phân quyền': 'Admin' }, error: null })),
          })),
        })),
      })),
      rpc: rpcSpy,
    });

    const res200 = await cancelInvoicePOST(
      new NextRequest('http://localhost:3000/api/pos/invoices/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invoiceId: 'HD-VIP-01', reason: 'Nhập nhầm món' }),
      })
    );
    expect(res200.status).toBe(200);
    const json = await res200.json();
    expect(json.success).toBe(true);
    expect(json.refundedMaterialsCount).toBe(3);
    expect(json.customerReversed).toBe(true);
    expect(rpcSpy).toHaveBeenCalledWith('pos_cancel_invoice', {
      p_invoice_id: 'HD-VIP-01',
      p_reason: 'Nhập nhầm món',
      p_staff_name: 'Quản trị viên',
    });
  });

  it('2.7: usePOS.ts không còn gọi apiRequest("KHACHHANG", "update") rời rạc phía client khi thanh toán', () => {
    const posHookPath = path.resolve(process.cwd(), 'src/app/(dashboard)/pos/hooks/usePOS.ts');
    const source = fs.readFileSync(posHookPath, 'utf8');
    expect(source).not.toContain("apiRequest('KHACHHANG', 'update'");
    expect(source).toContain('notifyCustomerUpdateFromServer');
  });

  it('2.8: Công thức báo cáo tính đúng Doanh thu thuần (trừ Giảm giá) và tách riêng Ghi nợ sang Công nợ phải thu', () => {
    // Hóa đơn mới (có Tạm tính): 100k giảm 20k -> Tổng tiền = 80k thực thu
    const newPaidInv = { 'Tạm tính': 100000, 'Giảm giá': 20000, 'VAT': 0, 'Tổng tiền': 80000, 'Trạng thái': 'Đã thanh toán' };
    expect(computeInvoiceNetAmount(newPaidInv)).toBe(80000);
    expect(computeInvoiceCollectedAndDebt(newPaidInv)).toEqual({ collected: 80000, receivable: 0 });

    // Hóa đơn cũ (chưa có Tạm tính): Tổng tiền 100k, giảm 20k -> thực thu 80k
    const legacyPaidInv = { 'Tổng tiền': 100000, 'Giảm giá': 20000, 'VAT': 0, 'Trạng thái': 'Đã thanh toán' };
    expect(computeInvoiceNetAmount(legacyPaidInv)).toBe(80000);
    expect(computeInvoiceCollectedAndDebt(legacyPaidInv)).toEqual({ collected: 80000, receivable: 0 });

    // Hóa đơn Ghi nợ toàn phần -> KHÔNG cộng vào doanh thu thực thu, tách sang receivable
    const debtInv = { 'Tạm tính': 80000, 'Tổng tiền': 80000, 'Khách trả': 0, 'Tiền nợ': 80000, 'Trạng thái': 'Ghi nợ' };
    expect(computeInvoiceCollectedAndDebt(debtInv)).toEqual({ collected: 0, receivable: 80000 });

    // Hóa đơn Nợ một phần -> phần đã trả vào collected, phần nợ vào receivable
    const partialDebtInv = { 'Tạm tính': 80000, 'Tổng tiền': 80000, 'Khách trả': 30000, 'Tiền nợ': 50000, 'Trạng thái': 'Nợ một phần' };
    expect(computeInvoiceCollectedAndDebt(partialDebtInv)).toEqual({ collected: 30000, receivable: 50000 });

    // Hóa đơn Đã hủy -> 0 cả 2
    const cancelledInv = { 'Tạm tính': 100000, 'Tổng tiền': 100000, 'Trạng thái': 'Đã hủy' };
    expect(computeInvoiceCollectedAndDebt(cancelledInv)).toEqual({ collected: 0, receivable: 0 });
  });

  it('2.9: Gộp 2 đơn QR khác Size/Topping giữ nguyên 2 dòng độc lập, có OCC .eq("version") và đọc đúng key system_features_config', async () => {
    getAuthenticatedStaff.mockResolvedValue({
      id: 'uid-cashier',
      email: 'thungan@h2.com',
      user_metadata: { username: 'thungan', role: 'Thu ngân', viewPermissions: 'POS Bán hàng' },
    });

    const existingCart = [
      {
        id: 'SP001',
        name: 'Trà sữa Oolong',
        price: 30000,
        quantity: 1,
        unit: 'Ly',
        size: 'M',
        toppings: ['Trân châu đen'],
        note: 'Size M · Topping: Trân châu đen',
      },
    ];

    let capturedMergedCart: any[] = [];
    let capturedDraftEqFilters: Record<string, any> = {};
    let capturedSettingsKey: string | null = null;

    const draftQuery: any = {
      select: vi.fn(() => draftQuery),
      eq: vi.fn((col: string, val: any) => {
        capturedDraftEqFilters[col] = val;
        return draftQuery;
      }),
      maybeSingle: vi.fn(async () => ({
        data: { table_id: 'BAN01', cart: existingCart, version: 3 },
        error: null,
      })),
      update: vi.fn((payload: any) => {
        capturedMergedCart = payload.cart;
        capturedDraftEqFilters = {};
        return {
          eq: vi.fn((col: string, val: any) => {
            capturedDraftEqFilters[col] = val;
            return {
              eq: vi.fn((col2: string, val2: any) => {
                capturedDraftEqFilters[col2] = val2;
                return {
                  select: vi.fn(() => ({
                    maybeSingle: vi.fn(async () => ({
                      data: { table_id: 'BAN01', cart: payload.cart, version: payload.version },
                      error: null,
                    })),
                  })),
                };
              }),
            };
          }),
        };
      }),
    };

    const orderQuery: any = {
      select: vi.fn(() => orderQuery),
      eq: vi.fn(() => orderQuery),
      single: vi.fn(async () => ({
        data: {
          id: 'ord-qr-2',
          source: 'QR_TABLE',
          table_id: 'BAN01',
          order_status: 'awaiting_confirmation',
          kitchen_status: 'queued',
          payment_status: 'unpaid',
          status_version: 1,
          items: [
            {
              productId: 'SP001',
              productName: 'Trà sữa Oolong',
              unitPrice: 40000,
              quantity: 1,
              size: 'L',
              toppings: ['Kem cheese'],
            },
          ],
        },
        error: null,
      })),
      update: vi.fn(() => orderQuery),
      maybeSingle: vi.fn(async () => ({
        data: {
          id: 'ord-qr-2',
          source: 'QR_TABLE',
          table_id: 'BAN01',
          order_status: 'accepted',
          kitchen_status: 'queued',
          payment_status: 'unpaid',
          status_version: 2,
        },
        error: null,
      })),
    };

    const settingsQuery: any = {
      select: vi.fn(() => settingsQuery),
      eq: vi.fn((_col: string, val: string) => {
        capturedSettingsKey = val;
        return settingsQuery;
      }),
      maybeSingle: vi.fn(async () => ({ data: null, error: null })),
    };

    createAdminSupabaseClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === 'pos_orders') return orderQuery;
        if (table === 'pos_cart_drafts') return draftQuery;
        if (table === 'app_settings') return settingsQuery;
        return {
          select: vi.fn(() => ({
            or: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: { username: 'thungan', 'Phân quyền': 'Thu ngân', 'Quyền View': 'POS Bán hàng' },
                error: null,
              })),
            })),
          })),
        };
      }),
      channel: vi.fn(() => ({
        subscribe: vi.fn((cb: any) => cb('SUBSCRIBED')),
        send: vi.fn(async () => {}),
      })),
      removeChannel: vi.fn(async () => {}),
    });

    const res = await decisionPOST(
      new NextRequest('http://localhost:3000/api/pos/orders/decision', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'ord-qr-2', decision: 'accept' }),
      })
    );

    expect(res.status).toBe(200);
    // Đọc đúng key system_features_config (không còn h2_system_features_config)
    expect(capturedSettingsKey).toBe('system_features_config');
    // Giữ 2 dòng độc lập cho Size M + Trân châu đen và Size L + Kem cheese
    expect(capturedMergedCart).toHaveLength(2);
    expect(capturedMergedCart[0].size).toBe('M');
    expect(capturedMergedCart[0].price).toBe(30000);
    expect(capturedMergedCart[1].size).toBe('L');
    expect(capturedMergedCart[1].price).toBe(40000);
    expect(capturedMergedCart[1].toppings).toEqual(['Kem cheese']);
    // OCC .eq('version', 3)
    expect(capturedDraftEqFilters.table_id).toBe('BAN01');
    expect(capturedDraftEqFilters.version).toBe(3);
  });
});
