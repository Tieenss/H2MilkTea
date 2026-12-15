import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  DEFAULT_FEATURE_CONFIG,
  createCorePosPresetConfig,
  createThesisSafePresetConfig,
  normalizeFeatureConfig,
  isFeatureEnabledForUser,
  isGlobalFeatureEnabled,
} from '@/lib/settings/featureFlags';
import {
  navigation,
  filterNavigationByFeatures,
  isRouteAllowedByFeatures,
} from '@/lib/navigation';

const mockGetAuthenticatedStaff = vi.fn();
const mockCreateAdminSupabaseClient = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: (...args: unknown[]) => mockGetAuthenticatedStaff(...args),
  createAdminSupabaseClient: (...args: unknown[]) => mockCreateAdminSupabaseClient(...args),
  getStaffRole: vi.fn().mockResolvedValue({ role: 'Admin', isAdmin: true, isManager: true }),
  getSafeStaffUuid: vi.fn().mockReturnValue(null),
}));

import { POST as checkoutPOST } from '@/app/api/pos/checkout/route';
import { POST as cancelInvoicePOST } from '@/app/api/pos/invoices/cancel/route';
import { POST as ordersPOST } from '@/app/api/orders/route';

describe('Module Feature Flags, Parent-Child Cascade & Navigation Filtering', () => {
  it('cascades parent module OFF to dependent child flags automatically', () => {
    const normalized = normalizeFeatureConfig({
      flags: {
        ...DEFAULT_FEATURE_CONFIG.flags,
        module_inventory: false,
        module_bom_recipe: true, // cố tình bật con khi cha tắt -> phải bị ép về false
        module_crm: false,
        pos_customer_Create: true,
        module_qr_order: false,
        pos_qr_inbox: true,
        module_ai_suite: false,
        pos_ai_assistant: true,
      },
    });

    expect(normalized.flags.module_bom_recipe).toBe(false);
    expect(normalized.flags.pos_customer_Create).toBe(false);
    expect(normalized.flags.pos_qr_inbox).toBe(false);
    expect(normalized.flags.pos_ai_assistant).toBe(false);

    const adminUser = { username: 'admin', 'Phân quyền': 'Admin' };
    expect(isFeatureEnabledForUser('module_bom_recipe', adminUser, normalized)).toBe(false);
    expect(isFeatureEnabledForUser('pos_customer_Create', adminUser, normalized)).toBe(false);
    expect(isGlobalFeatureEnabled('module_bom_recipe', normalized)).toBe(false);
  });

  it('creates Core POS preset with 6 expansion modules OFF and core POS ON', () => {
    const corePos = createCorePosPresetConfig();
    expect(corePos.flags.module_inventory).toBe(false);
    expect(corePos.flags.module_bom_recipe).toBe(false);
    expect(corePos.flags.module_crm).toBe(false);
    expect(corePos.flags.module_qr_order).toBe(false);
    expect(corePos.flags.module_ai_suite).toBe(false);
    expect(corePos.flags.module_advanced_reports).toBe(false);
    expect(corePos.flags.pos_topping_modal).toBe(true);
    expect(corePos.flags.pos_kitchen_print).toBe(true);

    const thesisSafe = createThesisSafePresetConfig(corePos);
    expect(thesisSafe.flags.module_inventory).toBe(true);
    expect(thesisSafe.flags.module_bom_recipe).toBe(true);
    expect(thesisSafe.flags.module_crm).toBe(true);
  });

  it('filters navigation groups and cross-cutting routes (/reports/customers vs /reports/sales) cleanly', () => {
    const corePos = createCorePosPresetConfig();
    const isEnabled = (key: Parameters<typeof isGlobalFeatureEnabled>[0]) =>
      isGlobalFeatureEnabled(key, corePos);

    const filtered = filterNavigationByFeatures(navigation, isEnabled);
    // Toàn bộ nhóm Quản lý kho phải biến mất khi tất cả mục con bị tắt
    expect(filtered.find((item) => item.href === '/inventory')).toBeUndefined();

    // Nhóm Báo cáo vẫn còn nhưng chỉ giữ duy nhất /reports/sales
    const reportGroup = filtered.find((item) => item.href === '/reports');
    expect(reportGroup).toBeDefined();
    expect(reportGroup?.children?.map((c) => c.href)).toEqual(['/reports/sales']);

    // Route guard check
    expect(isRouteAllowedByFeatures('/reports/sales', isEnabled)).toBe(true);
    expect(isRouteAllowedByFeatures('/reports/dashboard', isEnabled)).toBe(false);
    expect(isRouteAllowedByFeatures('/inventory/stocktake', isEnabled)).toBe(false);
    expect(isRouteAllowedByFeatures('/menu/cauhinhnguyenlieu', isEnabled)).toBe(false);
    expect(isRouteAllowedByFeatures('/menu/products', isEnabled)).toBe(true);

    // Giao cắt: bật BI mở rộng nhưng tắt CRM -> /reports/dashboard mở, /reports/customers vẫn khóa
    const biOnly = normalizeFeatureConfig({
      flags: {
        ...DEFAULT_FEATURE_CONFIG.flags,
        module_advanced_reports: true,
        module_crm: false,
      },
    });
    const isBiOnlyEnabled = (key: Parameters<typeof isGlobalFeatureEnabled>[0]) =>
      isGlobalFeatureEnabled(key, biOnly);
    expect(isRouteAllowedByFeatures('/reports/dashboard', isBiOnlyEnabled)).toBe(true);
    expect(isRouteAllowedByFeatures('/reports/customers', isBiOnlyEnabled)).toBe(false);
  });
});

describe('API Enforcement for BOM, CRM & QR Module Flags', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthenticatedStaff.mockResolvedValue({
      id: 'admin-uuid',
      email: 'admin@h2milktea.vn',
      user_metadata: { username: 'admin', name: 'Quản trị viên', role: 'Admin' },
    });
  });

  it('skips BOM RPC/stock deduction when BOM is OFF while still updating KHACHHANG points when CRM is ON', async () => {
    const rpcSpy = vi.fn();
    const nguyenlieuUpdateSpy = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    const khachhangUpdateEqSpy = vi.fn().mockResolvedValue({ error: null });
    const khachhangUpdateSpy = vi.fn().mockReturnValue({ eq: khachhangUpdateEqSpy });

    mockCreateAdminSupabaseClient.mockReturnValue({
      rpc: rpcSpy,
      from: (table: string) => {
        if (table === 'app_settings') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    value: {
                      flags: {
                        ...DEFAULT_FEATURE_CONFIG.flags,
                        module_inventory: false,
                        module_bom_recipe: false,
                        module_crm: true,
                      },
                    },
                  },
                }),
              }),
            }),
          };
        }
        if (table === 'DSNV') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { username: 'admin', 'Phân quyền': 'Admin' } }) }),
              then: (resolve: (v: unknown) => void) =>
                resolve({ data: [{ username: 'admin', 'Họ và Tên': 'Admin', 'Phân quyền': 'Admin' }] }),
            }),
          };
        }
        if (table === 'DMHH') {
          return {
            select: async () => ({
              data: [{ IDSP: 'SP001', 'Tên sản phẩm': 'Trà sữa truyền thống', 'Đơn giá': 30000, 'Đơn vị tính': 'Ly', 'Loại sản phẩm': 'Trà sữa' }],
            }),
          };
        }
        if (table === 'KHACHHANG') {
          return {
            select: async () => ({
              data: [
                {
                  IDKHACHHANG: 'KH001',
                  'Tên khách hàng': 'Nguyễn Văn A',
                  'Loại khách hàng': 'Khách thường',
                  'Điểm tích lũy': 10,
                  'Tổng chi tiêu': 100000,
                  'Công nợ': 0,
                },
              ],
            }),
            update: khachhangUpdateSpy,
          };
        }
        if (table === 'NGUYENLIEU') {
          return {
            select: async () => ({ data: [] }),
            update: nguyenlieuUpdateSpy,
          };
        }
        if (table === 'HOADON') {
          return {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
            insert: async () => ({ error: null }),
          };
        }
        if (table === 'HOADONDETAIL') {
          return { upsert: async () => ({ error: null }) };
        }
        if (table === 'DSBAN') {
          return { update: () => ({ eq: async () => ({ error: null }) }) };
        }
        if (table === 'pos_cart_drafts') {
          return { delete: () => ({ eq: async () => ({ error: null }) }) };
        }
        if (table === 'pos_orders') {
          return { update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }), in: async () => ({ error: null }) }) };
        }
        return { select: async () => ({ data: [] }) };
      },
    });

    const req = new NextRequest('http://localhost:3000/api/pos/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invoiceId: 'HD_NOBOM_01',
        tableId: 'Khách mua về',
        paymentForm: {
          customer: 'Nguyễn Văn A',
          customerId: 'KH001',
          paymentType: 'Tiền mặt',
          paidAmount: 60000,
        },
        cart: [{ id: 'SP001', name: 'Trà sữa truyền thống', price: 30000, quantity: 2 }],
      }),
    });

    const res = await checkoutPOST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(nguyenlieuUpdateSpy).not.toHaveBeenCalled();
    expect(khachhangUpdateSpy).toHaveBeenCalledTimes(1);
    expect(json.customerUpdate?.points_added).toBe(6);
  });

  it('does not refund phantom BOM stock on invoice cancel when BOM module is OFF', async () => {
    const rpcSpy = vi.fn();
    const nguyenlieuUpdateSpy = vi.fn();

    mockCreateAdminSupabaseClient.mockReturnValue({
      rpc: rpcSpy,
      from: (table: string) => {
        if (table === 'app_settings') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    value: {
                      flags: {
                        ...DEFAULT_FEATURE_CONFIG.flags,
                        module_inventory: false,
                        module_bom_recipe: false,
                      },
                    },
                  },
                }),
              }),
            }),
          };
        }
        if (table === 'DSNV') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { username: 'admin', 'Phân quyền': 'Admin' } }) }),
            }),
          };
        }
        if (table === 'HOADON') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { IDHOADON: 'HD_NOBOM_01', 'Trạng thái': 'Đã thanh toán', 'Khách hàng': 'Khách lẻ', 'Tổng tiền': 60000 },
                }),
              }),
            }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        if (table === 'NGUYENLIEU') {
          return { select: async () => ({ data: [] }), update: nguyenlieuUpdateSpy };
        }
        if (table === 'pos_orders') {
          return { update: () => ({ eq: async () => ({ error: null }) }) };
        }
        return { select: async () => ({ data: [] }) };
      },
    });

    const req = new NextRequest('http://localhost:3000/api/pos/invoices/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceId: 'HD_NOBOM_01', reason: 'Test hủy không hoàn kho ảo' }),
    });

    const res = await cancelInvoicePOST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.refundedMaterialsCount).toBe(0);
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(nguyenlieuUpdateSpy).not.toHaveBeenCalled();
  });

  it('blocks QR_TABLE order creation with 403 when module_qr_order is OFF', async () => {
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: (table: string) => {
        if (table === 'app_settings') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    value: {
                      flags: {
                        ...DEFAULT_FEATURE_CONFIG.flags,
                        module_qr_order: false,
                      },
                    },
                  },
                }),
              }),
            }),
          };
        }
        return { select: async () => ({ data: [] }) };
      },
    });

    const req = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'idempotency-key': 'qr-off-test-1' },
      body: JSON.stringify({
        source: 'QR_TABLE',
        tableId: 'BAN01',
        items: [{ productId: 'SP001', quantity: 1 }],
      }),
    });

    const res = await ordersPOST(req);
    expect(res.status).toBe(403);
  });
});
