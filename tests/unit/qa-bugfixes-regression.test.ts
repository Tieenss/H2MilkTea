import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { filterNotificationsByFeatures, type AppNotification } from '@/utils/notificationStore';
import { generateStandardInvoiceId } from '@/utils/invoiceId';
import { generateInvoiceId } from '@/app/(dashboard)/orders/utils/invoiceFormatters';
import { extractPaymentKeywords } from '@/pages/api/payment/sepay-webhook';
import { tryExecuteLiveErpQuery } from '@/lib/ai/erpTools';
import { createCorePosPresetConfig, isGlobalFeatureEnabled } from '@/lib/settings/featureFlags';

const mockGetAuthenticatedStaff = vi.fn();
const mockGetStaffRole = vi.fn();
const mockCreateAdminSupabaseClient = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff: (...args: any[]) => mockGetAuthenticatedStaff(...args),
  getStaffRole: (...args: any[]) => mockGetStaffRole(...args),
  createAdminSupabaseClient: (...args: any[]) => mockCreateAdminSupabaseClient(...args),
}));

import { GET as backupExportGET } from '@/app/api/backup/export/route';

describe('QA Bugfixes Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. Hides all BOM & Inventory notifications when BOM/Inventory modules are OFF', () => {
    const corePos = createCorePosPresetConfig();
    const isEnabled = (key: Parameters<typeof isGlobalFeatureEnabled>[0]) =>
      isGlobalFeatureEnabled(key, corePos);

    const sampleNotifications: AppNotification[] = [
      {
        id: 'n1',
        title: 'Cảnh báo khấu trừ BOM (Đơn HD261215-0900-123)',
        message: 'Món Trà sữa chưa cấu hình định lượng BOM.',
        time: 'Vừa xong',
        createdAt: new Date().toISOString(),
        type: 'warning',
        unread: true,
        route: '/menu/cauhinhnguyenlieu',
        category: 'inventory',
      },
      {
        id: 'n2',
        title: 'Nguyên liệu Trân châu đen sắp hết tồn kho',
        message: 'Tồn kho chỉ còn 100g.',
        time: '5 phút trước',
        createdAt: new Date().toISOString(),
        type: 'warning',
        unread: true,
        route: '/menu/nguyenlieu',
      },
      {
        id: 'n3',
        title: 'Cảnh báo: Chưa điền Hồ sơ Doanh nghiệp',
        message: 'Vui lòng cập nhật hồ sơ quán.',
        time: '10 phút trước',
        createdAt: new Date().toISOString(),
        type: 'warning',
        unread: true,
        route: '/profile',
        category: 'system',
      },
    ];

    const filtered = filterNotificationsByFeatures(sampleNotifications, isEnabled);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('n3');
  });

  it('2. Generates unified readable invoice IDs (HDYYMMDD-HHMM-RRR) & matches SePay VietQR', () => {
    const fixedDate = new Date(2026, 11, 15, 9, 5, 0);
    const id1 = generateStandardInvoiceId(fixedDate);
    expect(id1).toMatch(/^HD261215-0905-\d{3}$/);

    const id2 = generateInvoiceId();
    expect(id2).toMatch(/^HD\d{6}-\d{4}-\d{3}$/);

    const sepayNew = extractPaymentKeywords(`H2 ${id1} BAN05`);
    expect(sepayNew.matchedInvoiceCode).toBe(id1);
    expect(sepayNew.matchedTableId).toBe('BAN05');

    const sepayLegacy = extractPaymentKeywords('H2 HD1024');
    expect(sepayLegacy.matchedInvoiceCode).toBe('HD1024');
  });

  it('3. AI Agent accurately identifies occupied tables with active orders and suggests empty tables (BUG-70747)', async () => {
    const mockSupabase = {
      from: (table: string) => {
        if (table === 'DSBAN') {
          return {
            select: () => ({
              limit: async () => ({
                data: [
                  { IDBAN: 'BAN01', 'Tên bàn': 'Bàn 01', 'Khu vực': 'Quầy', 'Sức chứa tối đa': 2, 'Trạng thái': 'Đang hoạt động' },
                  { IDBAN: 'BAN05', 'Tên bàn': 'Bàn 05', 'Khu vực': 'Phòng hát', 'Sức chứa tối đa': 8, 'Trạng thái': 'Đang hoạt động' },
                  { IDBAN: 'BAN06', 'Tên bàn': 'Bàn 06', 'Khu vực': 'Vườn', 'Sức chứa tối đa': 6, 'Trạng thái': 'Đang hoạt động' },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'pos_cart_drafts') {
          return {
            select: () => ({
              limit: async () => ({
                data: [
                  {
                    table_id: 'BAN05',
                    cart: [{ id: 'SP01', name: 'Cafe đen nóng', price: 25000, quantity: 4 }],
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'pos_orders') {
          return {
            select: () => ({
              limit: async () => ({
                data: [],
                error: null,
              }),
            }),
          };
        }
        if (table === 'HOADON') {
          return {
            select: () => ({
              limit: async () => ({
                data: [],
                error: null,
              }),
            }),
          };
        }
        return { select: () => ({ limit: async () => ({ data: [], error: null }) }) };
      },
    };

    const occupiedRes = await tryExecuteLiveErpQuery({
      message: 'Bàn nào đang có đơn vậy?',
      userRole: 'Admin',
      isAdmin: true,
      supabaseAdmin: mockSupabase,
    });
    expect(occupiedRes).not.toBeNull();
    expect(occupiedRes?.toolUsed).toBe('table_order_lookup');
    expect(occupiedRes?.message).toContain('Bàn 05');
    expect(occupiedRes?.message).toContain('4 món');

    const emptySuggestRes = await tryExecuteLiveErpQuery({
      message: 'Đề xuất giúp tôi bàn trống cho 6 người',
      userRole: 'Admin',
      isAdmin: true,
      supabaseAdmin: mockSupabase,
    });
    expect(emptySuggestRes).not.toBeNull();
    expect(emptySuggestRes?.toolUsed).toBe('table_order_lookup');
    expect(emptySuggestRes?.message).toContain('Bàn 06');
    expect(emptySuggestRes?.message).not.toContain('Đề xuất chọn ngay:** **Bàn 01**');
  });

  it('4. GET /api/backup/export handles parallel queries gracefully without HTTP 500 even if a table fails (BUG-16528)', async () => {
    mockGetAuthenticatedStaff.mockResolvedValue({ id: 'a1', email: 'admin@gmail.com' });
    mockGetStaffRole.mockResolvedValue({ isAdmin: true, role: 'Admin' });
    mockCreateAdminSupabaseClient.mockReturnValue({
      from: (table: string) => ({
        select: async () => {
          if (table === 'pos_cart_drafts') {
            throw new Error('Simulated transient table timeout');
          }
          if (table === 'DMHH') {
            return { data: [{ IDSP: 'SP01', 'Tên sản phẩm': 'Trà sữa' }], error: null };
          }
          return { data: [], error: null };
        },
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/backup/export');
    const res = await backupExportGET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.backup.summary.DMHH).toBe(1);
    expect(json.backup.data.pos_cart_drafts).toEqual([]);
  });
});
