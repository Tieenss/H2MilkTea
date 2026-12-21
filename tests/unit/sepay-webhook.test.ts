import crypto from 'crypto';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import sepayWebhookHandler, { extractPaymentKeywords, verifySePayHmacSignature } from '@/pages/api/payment/sepay-webhook';

const { createAdminSupabaseClient } = vi.hoisted(() => ({
  createAdminSupabaseClient: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminSupabaseClient,
}));

describe('SePay Webhook & Auto Payment Matching (Phase 2 + Security P0)', () => {
  const TEST_KEY = 'test_secret_key_123';

  describe('extractPaymentKeywords', () => {
    it('accurately extracts invoice code from transfer content', () => {
      const res1 = extractPaymentKeywords('H2 HD1024 ck tien');
      expect(res1.matchedInvoiceCode).toBe('HD1024');

      const res2 = extractPaymentKeywords('Thanh toan INV-9988 qua sepay');
      expect(res2.matchedInvoiceCode).toBe('INV-9988');

      const res3 = extractPaymentKeywords('H2 HD 1024 tra sua');
      expect(res3.matchedInvoiceCode).toBe('HD1024');

      const res4 = extractPaymentKeywords('INV 5678 ck');
      expect(res4.matchedInvoiceCode).toBe('INV5678');
    });

    it('accurately extracts and normalizes table ID from transfer content', () => {
      const res1 = extractPaymentKeywords('H2 BAN01 thanh toan tra sua');
      expect(res1.matchedTableId).toBe('BAN01');

      const res2 = extractPaymentKeywords('Chuyen tien BAN 3');
      expect(res2.matchedTableId).toBe('BAN03');

      const res3 = extractPaymentKeywords('Ban 12 tra tien');
      expect(res3.matchedTableId).toBe('BAN12');
    });

    it('handles generic non-matching content safely', () => {
      const res = extractPaymentKeywords('Chuyen tien an trua ban oi');
      expect(res.matchedInvoiceCode).toBeNull();
    });
  });

  describe('sepayWebhookHandler', () => {
    beforeEach(() => {
      vi.clearAllMocks();
      process.env.SEPAY_API_KEY = TEST_KEY;
      delete process.env.SEPAY_WEBHOOK_SECRET;
      delete process.env.SEPAY_SECRET_KEY;
    });

    it('rejects non-POST requests with 405', async () => {
      const req: any = { method: 'GET' };
      let statusCode = 0;
      const res: any = {
        setHeader: vi.fn(),
        status: vi.fn((code: number) => {
          statusCode = code;
          return { json: vi.fn() };
        }),
      };

      await sepayWebhookHandler(req, res);
      expect(statusCode).toBe(405);
    });

    it('fails closed (503) when both SEPAY_WEBHOOK_SECRET and SEPAY_API_KEY are missing', async () => {
      delete process.env.SEPAY_API_KEY;
      delete process.env.SEPAY_WEBHOOK_SECRET;
      delete process.env.SEPAY_SECRET_KEY;
      const req: any = { method: 'POST', headers: {}, body: {} };
      let statusCode = 0;
      const res: any = {
        status: vi.fn((code: number) => {
          statusCode = code;
          return { json: vi.fn() };
        }),
      };

      await sepayWebhookHandler(req, res);
      expect(statusCode).toBe(503);
    });

    it('enforces SEPAY_API_KEY authentication when env is set', async () => {
      const req: any = {
        method: 'POST',
        headers: { authorization: 'Apikey wrong_key' },
        body: {},
      };
      let statusCode = 0;
      const res: any = {
        status: vi.fn((code: number) => {
          statusCode = code;
          return { json: vi.fn() };
        }),
      };

      await sepayWebhookHandler(req, res);
      expect(statusCode).toBe(401);
    });

    it('processes valid incoming transfer and broadcasts to POS', async () => {
      const broadcastMock = vi.fn(async () => ({}));
      const txStore = new Map<string, any>();

      const chain = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        limit: vi.fn(async () => ({ data: [{ IDHOADON: 'HD1024', IDBAN: 'BAN01', 'Tổng tiền': 85000, VAT: 0, 'Giảm giá': 0 }], error: null })),
        update: vi.fn(() => chain),
        delete: vi.fn(() => chain),
        eq: vi.fn(() => chain),
      };

      const txChain = {
        select: vi.fn(() => txChain),
        eq: vi.fn((_col: string, val: string) => ({
          maybeSingle: async () => ({ data: txStore.get(val) || null, error: null }),
        })),
        insert: vi.fn(async (payload: any) => {
          txStore.set(String(payload.tx_id), payload);
          return { error: null };
        }),
      };

      const mockSupabase = {
        from: vi.fn((table: string) => (table === 'sepay_processed_transactions' ? txChain : chain)),
        channel: vi.fn(() => ({
          send: broadcastMock,
        })),
      };
      createAdminSupabaseClient.mockReturnValue(mockSupabase);

      const req: any = {
        method: 'POST',
        headers: { authorization: `Apikey ${TEST_KEY}` },
        body: {
          id: 99999,
          gateway: 'MBBank',
          accountNumber: '0901234567',
          content: 'H2 BAN01 HD1024',
          transferType: 'in',
          transferAmount: 85000,
        },
      };

      let jsonResult: any = null;
      let statusCode = 0;
      const res: any = {
        status: vi.fn((code: number) => {
          statusCode = code;
          return {
            json: (data: any) => {
              jsonResult = data;
            },
          };
        }),
      };

      await sepayWebhookHandler(req, res);

      expect(statusCode).toBe(200);
      expect(jsonResult.success).toBe(true);
      expect(jsonResult.matchedTableId).toBe('BAN01');
      expect(jsonResult.matchedInvoiceId).toBe('HD1024');
      expect(broadcastMock).toHaveBeenCalledTimes(1);
    });

    it('enforces DB idempotency: ignores duplicate webhook replay for already processed transaction', async () => {
      const broadcastMock = vi.fn(async () => ({}));
      const txStore = new Map<string, any>();

      const chain = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        limit: vi.fn(async () => ({ data: [{ IDHOADON: 'HD1025', IDBAN: 'BAN02', 'Tổng tiền': 50000, VAT: 0, 'Giảm giá': 0 }], error: null })),
        update: vi.fn(() => chain),
        delete: vi.fn(() => chain),
        eq: vi.fn(() => chain),
      };

      const txChain = {
        select: vi.fn(() => txChain),
        eq: vi.fn((_col: string, val: string) => ({
          maybeSingle: async () => ({ data: txStore.get(val) || null, error: null }),
        })),
        insert: vi.fn(async (payload: any) => {
          txStore.set(String(payload.tx_id), payload);
          return { error: null };
        }),
      };

      const mockSupabase = {
        from: vi.fn((table: string) => (table === 'sepay_processed_transactions' ? txChain : chain)),
        channel: vi.fn(() => ({ send: broadcastMock })),
      };
      createAdminSupabaseClient.mockReturnValue(mockSupabase);

      const req: any = {
        method: 'POST',
        headers: { authorization: `Apikey ${TEST_KEY}` },
        body: {
          id: 88888,
          gateway: 'Vietcombank',
          accountNumber: '1234567890',
          content: 'H2 BAN02 HD1025',
          transferType: 'in',
          transferAmount: 50000,
        },
      };

      let json1: any = null;
      const res1: any = {
        status: vi.fn(() => ({ json: (d: any) => { json1 = d; } })),
      };

      // Lần gọi 1: Xử lý bình thường và lưu tx_id vào bảng sepay_processed_transactions
      await sepayWebhookHandler(req, res1);
      expect(json1.success).toBe(true);
      expect(json1.isDuplicate).toBeUndefined();
      expect(broadcastMock).toHaveBeenCalledTimes(1);
      expect(txStore.has('88888')).toBe(true);

      // Lần gọi 2 (Duplicate replay với cùng transaction id: 88888) -> đọc từ DB và bỏ qua
      let json2: any = null;
      let statusCode2 = 0;
      const res2: any = {
        status: vi.fn((code: number) => {
          statusCode2 = code;
          return { json: (d: any) => { json2 = d; } };
        }),
      };

      await sepayWebhookHandler(req, res2);
      expect(statusCode2).toBe(200);
      expect(json2.success).toBe(true);
      expect(json2.isDuplicate).toBe(true);
      expect(broadcastMock).toHaveBeenCalledTimes(1);
    });

    it('enforces idempotency: returns 200 without overwriting if invoice is already Đã thanh toán in DB', async () => {
      const updateMock = vi.fn();
      const chain = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        limit: vi.fn(async () => ({
          data: [{ IDHOADON: 'HD1026', IDBAN: 'BAN03', 'Tổng tiền': 60000, 'Trạng thái': 'Đã thanh toán' }],
          error: null,
        })),
        update: updateMock,
        delete: vi.fn(() => chain),
        eq: vi.fn(() => chain),
      };

      const txChain = {
        select: vi.fn(() => txChain),
        eq: vi.fn(() => ({
          maybeSingle: async () => ({ data: null, error: null }),
        })),
        insert: vi.fn(async () => ({ error: null })),
      };

      const mockSupabase = {
        from: vi.fn((table: string) => (table === 'sepay_processed_transactions' ? txChain : chain)),
        channel: vi.fn(() => ({ send: vi.fn() })),
      };
      createAdminSupabaseClient.mockReturnValue(mockSupabase);

      const req: any = {
        method: 'POST',
        headers: { authorization: `Apikey ${TEST_KEY}` },
        body: {
          id: 77777,
          gateway: 'Techcombank',
          content: 'H2 HD1026',
          transferType: 'in',
          transferAmount: 60000,
        },
      };

      let jsonResult: any = null;
      const res: any = {
        status: vi.fn(() => ({ json: (d: any) => { jsonResult = d; } })),
      };

      await sepayWebhookHandler(req, res);
      expect(jsonResult.success).toBe(true);
      expect(jsonResult.isDuplicate).toBe(true);
      expect(jsonResult.message).toContain('đã được thanh toán trước đó');
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('does not double-count VAT when HOADON already stores net total alongside Tạm tính (Phase 2.4)', async () => {
      const broadcastMock = vi.fn(async () => ({}));
      const txStore = new Map<string, any>();

      const chain = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        limit: vi.fn(async () => ({
          data: [
            {
              IDHOADON: 'HD_VAT_01',
              IDBAN: 'BAN05',
              'Tạm tính': 100000,
              'VAT': 10000,
              'Giảm giá': 0,
              'Tổng tiền': 110000,
              'Trạng thái': 'Chờ thanh toán',
            },
          ],
          error: null,
        })),
        update: vi.fn(() => chain),
        delete: vi.fn(() => chain),
        eq: vi.fn(() => chain),
      };

      const txChain = {
        select: vi.fn(() => txChain),
        eq: vi.fn((_col: string, val: string) => ({
          maybeSingle: async () => ({ data: txStore.get(val) || null, error: null }),
        })),
        insert: vi.fn(async (payload: any) => {
          txStore.set(String(payload.tx_id), payload);
          return { error: null };
        }),
      };

      createAdminSupabaseClient.mockReturnValue({
        from: vi.fn((table: string) => (table === 'sepay_processed_transactions' ? txChain : chain)),
        channel: vi.fn(() => ({ send: broadcastMock })),
      });

      // Chuyển thiếu (109.000đ < 110.000đ) -> từ chối 400
      let underStatus = 0;
      const underRes: any = {
        status: vi.fn((code: number) => {
          underStatus = code;
          return { json: vi.fn() };
        }),
      };
      await sepayWebhookHandler(
        {
          method: 'POST',
          headers: { authorization: `Apikey ${TEST_KEY}` },
          body: { id: 66601, content: 'H2 HD_VAT_01', transferType: 'in', transferAmount: 109000 },
        } as any,
        underRes
      );
      expect(underStatus).toBe(400);

      // Chuyển đúng thực thu (110.000đ) -> chấp nhận 200 (không bị cộng trùng VAT lên 120.000đ)
      let exactStatus = 0;
      let exactJson: any = null;
      const exactRes: any = {
        status: vi.fn((code: number) => {
          exactStatus = code;
          return { json: (d: any) => { exactJson = d; } };
        }),
      };
      await sepayWebhookHandler(
        {
          method: 'POST',
          headers: { authorization: `Apikey ${TEST_KEY}` },
          body: { id: 66602, content: 'H2 HD_VAT_01', transferType: 'in', transferAmount: 110000 },
        } as any,
        exactRes
      );
      expect(exactStatus).toBe(200);
      expect(exactJson.success).toBe(true);
    });

    describe('HMAC-SHA256 Authentication (X-SePay-Signature)', () => {
      const HMAC_SECRET = 'whsec_test_hmac_secret_rotate_me';

      beforeEach(() => {
        delete process.env.SEPAY_API_KEY;
        process.env.SEPAY_WEBHOOK_SECRET = HMAC_SECRET;
      });

      function makeSupabaseForHmac(amount = 85000) {
        const broadcastMock = vi.fn(async () => ({}));
        const txStore = new Map<string, any>();

        const chain = {
          select: vi.fn(() => chain),
          or: vi.fn(() => chain),
          limit: vi.fn(async () => ({
            data: [{ IDHOADON: 'HD2048', IDBAN: 'BAN01', 'Tổng tiền': amount, VAT: 0, 'Giảm giá': 0 }],
            error: null,
          })),
          update: vi.fn(() => chain),
          delete: vi.fn(() => chain),
          eq: vi.fn(() => chain),
        };

        const txChain = {
          select: vi.fn(() => txChain),
          eq: vi.fn((_col: string, val: string) => ({
            maybeSingle: async () => ({ data: txStore.get(val) || null, error: null }),
          })),
          insert: vi.fn(async (payload: any) => {
            txStore.set(String(payload.tx_id), payload);
            return { error: null };
          }),
        };

        createAdminSupabaseClient.mockReturnValue({
          from: vi.fn((table: string) => (table === 'sepay_processed_transactions' ? txChain : chain)),
          channel: vi.fn(() => ({ send: broadcastMock })),
        });

        return { broadcastMock };
      }

      it('accepts valid HMAC-SHA256 signature with X-SePay-Timestamp on rawBody (200)', async () => {
        const { broadcastMock } = makeSupabaseForHmac(85000);
        const rawBody = JSON.stringify({
          id: 100001,
          gateway: 'MBBank',
          accountNumber: '0901234567',
          content: 'H2 BAN01 HD2048',
          transferType: 'in',
          transferAmount: 85000,
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const sigHex = crypto
          .createHmac('sha256', HMAC_SECRET)
          .update(`${timestamp}.${rawBody}`, 'utf8')
          .digest('hex');

        const req: any = {
          method: 'POST',
          headers: {
            'x-sepay-signature': `sha256=${sigHex}`,
            'x-sepay-timestamp': timestamp,
          },
          rawBody,
        };

        let statusCode = 0;
        let jsonResult: any = null;
        const res: any = {
          status: vi.fn((code: number) => {
            statusCode = code;
            return { json: (d: any) => { jsonResult = d; } };
          }),
        };

        await sepayWebhookHandler(req, res);
        expect(statusCode).toBe(200);
        expect(jsonResult.success).toBe(true);
        expect(jsonResult.matchedInvoiceId).toBe('HD2048');
        expect(broadcastMock).toHaveBeenCalledTimes(1);
      });

      it('accepts valid HMAC-SHA256 signature signed directly on rawBody without timestamp (200)', async () => {
        makeSupabaseForHmac(50000);
        const rawBody = JSON.stringify({
          id: 100002,
          gateway: 'Vietcombank',
          accountNumber: '1234567890',
          content: 'H2 BAN01 HD2048',
          transferType: 'in',
          transferAmount: 50000,
        });
        const sigHex = crypto.createHmac('sha256', HMAC_SECRET).update(rawBody, 'utf8').digest('hex');

        const req: any = {
          method: 'POST',
          headers: { 'x-sepay-signature': `sha256=${sigHex}` },
          rawBody,
        };

        let statusCode = 0;
        let jsonResult: any = null;
        const res: any = {
          status: vi.fn((code: number) => {
            statusCode = code;
            return { json: (d: any) => { jsonResult = d; } };
          }),
        };

        await sepayWebhookHandler(req, res);
        expect(statusCode).toBe(200);
        expect(jsonResult.success).toBe(true);
      });

      it('rejects tampered rawBody or forged HMAC signature with 401', async () => {
        const originalRawBody = JSON.stringify({
          id: 100003,
          content: 'H2 BAN01 HD2048',
          transferType: 'in',
          transferAmount: 1000,
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const sigHex = crypto
          .createHmac('sha256', HMAC_SECRET)
          .update(`${timestamp}.${originalRawBody}`, 'utf8')
          .digest('hex');

        const tamperedRawBody = originalRawBody.replace('1000', '999999');
        const req: any = {
          method: 'POST',
          headers: {
            'x-sepay-signature': `sha256=${sigHex}`,
            'x-sepay-timestamp': timestamp,
          },
          rawBody: tamperedRawBody,
        };

        let statusCode = 0;
        const res: any = {
          status: vi.fn((code: number) => {
            statusCode = code;
            return { json: vi.fn() };
          }),
        };

        await sepayWebhookHandler(req, res);
        expect(statusCode).toBe(401);
      });

      it('rejects expired X-SePay-Timestamp (> 5 minutes) to prevent replay attacks (401)', async () => {
        const rawBody = JSON.stringify({
          id: 100004,
          content: 'H2 BAN01 HD2048',
          transferType: 'in',
          transferAmount: 85000,
        });
        const expiredTimestamp = String(Math.floor(Date.now() / 1000) - 600);
        const sigHex = crypto
          .createHmac('sha256', HMAC_SECRET)
          .update(`${expiredTimestamp}.${rawBody}`, 'utf8')
          .digest('hex');

        const verification = verifySePayHmacSignature(rawBody, `sha256=${sigHex}`, expiredTimestamp, HMAC_SECRET);
        expect(verification.valid).toBe(false);
        expect(verification.reason).toContain('expired');

        const req: any = {
          method: 'POST',
          headers: {
            'x-sepay-signature': `sha256=${sigHex}`,
            'x-sepay-timestamp': expiredTimestamp,
          },
          rawBody,
        };

        let statusCode = 0;
        const res: any = {
          status: vi.fn((code: number) => {
            statusCode = code;
            return { json: vi.fn() };
          }),
        };

        await sepayWebhookHandler(req, res);
        expect(statusCode).toBe(401);
      });
    });
  });
});
