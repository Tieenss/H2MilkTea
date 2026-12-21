import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockFrom = vi.fn();
const mockSupabase = { from: mockFrom };

const { getAuthenticatedStaff, getStaffRole } = vi.hoisted(() => ({
  getAuthenticatedStaff: vi.fn(),
  getStaffRole: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminSupabaseClient: vi.fn(() => mockSupabase),
  getAuthenticatedStaff,
  getStaffRole,
}));

import { GET, POST } from '@/app/api/db/route';

describe('Cloud Database API Route (/api/db)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAuthenticatedStaff.mockResolvedValue({ id: 'staff-1', email: 'staff@h2.com', user_metadata: { role: 'Admin' } });
    getStaffRole.mockResolvedValue({ role: 'Admin', isAdmin: true });
  });

  it('GET /api/db?table=HOADON fetches invoices from Supabase Admin without RLS blocking', async () => {
    const mockData = [{ IDHOADON: 'INV123', 'Tổng tiền': 50000 }];
    mockFrom.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: mockData, error: null }),
    });

    const req = new NextRequest('http://localhost:3000/api/db?table=HOADON');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toEqual(mockData);
    expect(mockFrom).toHaveBeenCalledWith('HOADON');
  });

  it('GET /api/db?table=invalid rejects unauthorized table names', async () => {
    const req = new NextRequest('http://localhost:3000/api/db?table=non_existent_table');
    const res = await GET(req);
    expect(res.status).toBe(400);

    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it('POST /api/db successfully inserts with schema sanitization and numeric casting', async () => {
    const mockInsertSelect = vi.fn().mockResolvedValue({
      data: [{ IDHOADON: 'INV_NEW_1', 'Tổng tiền': 45000 }],
      error: null,
    });
    const mockInsert = vi.fn().mockReturnValue({ select: mockInsertSelect });
    mockFrom.mockReturnValue({ insert: mockInsert });

    const insertPayload = {
      table: 'HOADON',
      action: 'create',
      data: {
        IDHOADON: 'INV_NEW_1',
        IDBAN: 'BAN001',
        'Bàn': 'Bàn 01 (extra field that must be stripped)',
        'Nhân viên': 'Admin',
        'Khách hàng': 'Khách Test',
        'Ngày': '10/28/2026',
        'Tổng tiền': '45000', // Must be converted to number
        'VAT': '4500',        // Must be converted to number
        'Giảm giá': 0,
        'Khách trả': 50000,
        'Tiền thừa': 500,
        'Ghi chú': 'Test',
        'Trạng thái': 'Đã thanh toán',
        'Loại thanh toán': 'Tiền mặt'
      }
    };

    const req = new NextRequest('http://localhost:3000/api/db', {
      method: 'POST',
      body: JSON.stringify(insertPayload)
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    // Verify sanitization: 'Bàn' was stripped, 'Tổng tiền' became number 45000, 'VAT' became number 4500
    const insertedRecord = mockInsert.mock.calls[0][0][0];
    expect(insertedRecord).not.toHaveProperty('Bàn');
    expect(insertedRecord['Tổng tiền']).toBe(45000);
    expect(insertedRecord['VAT']).toBe(4500);
    expect(insertedRecord.IDBAN).toBe('BAN001');
  });

  it('POST /api/db successfully updates existing record', async () => {
    const mockEq = vi.fn().mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [{ IDHOADON: 'INV_1' }], error: null }),
    });
    const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq });
    mockFrom.mockReturnValue({ update: mockUpdate });

    const updatePayload = {
      table: 'HOADON',
      action: 'update',
      data: {
        IDHOADON: 'INV_1',
        'Trạng thái': 'Đã hủy'
      }
    };

    const req = new NextRequest('http://localhost:3000/api/db', {
      method: 'POST',
      body: JSON.stringify(updatePayload)
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mockUpdate).toHaveBeenCalled();
    expect(mockEq).toHaveBeenCalledWith('IDHOADON', 'INV_1');
  });

  it('POST /api/db intercepts HOADON delete and performs Anti-Loss Soft Delete with audit note', async () => {
    const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEq });

    mockFrom.mockImplementation((tableName: string) => {
      if (tableName === 'HOADON') {
        return { update: mockUpdate };
      }
      return {};
    });

    const deletePayload = {
      table: 'HOADON',
      action: 'delete',
      data: {
        IDHOADON: 'INV_TO_DELETE',
        cancel_reason: 'Khách đổi ý hủy món',
        cancelled_by: 'Admin'
      }
    };

    const req = new NextRequest('http://localhost:3000/api/db', {
      method: 'POST',
      body: JSON.stringify(deletePayload)
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.softDeleted).toBe(true);

    // Verify HOADONDETAIL is NOT deleted (preserving details for financial audit)
    expect(mockFrom).not.toHaveBeenCalledWith('HOADONDETAIL');
    expect(mockFrom).toHaveBeenCalledWith('HOADON');
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        'Trạng thái': 'Đã hủy',
        'Ghi chú': expect.stringContaining('Khách đổi ý hủy món')
      })
    );
    expect(mockUpdateEq).toHaveBeenCalledWith('IDHOADON', 'INV_TO_DELETE');
  });

  it('POST /api/db rejects HOADON delete when staff is regular employee without Admin/Manager role (403)', async () => {
    // Giả lập nhân viên bình thường (Nhân viên / Thu ngân / Phục vụ)
    getStaffRole.mockResolvedValueOnce({ role: 'Nhân viên', isAdmin: false });

    const deletePayload = {
      table: 'HOADON',
      action: 'delete',
      data: {
        IDHOADON: 'INV_TO_DELETE',
        cancel_reason: 'Nhân viên tự ý hủy',
        cancelled_by: 'Staff'
      }
    };

    const req = new NextRequest('http://localhost:3000/api/db', {
      method: 'POST',
      body: JSON.stringify(deletePayload)
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error).toContain('Chỉ Quản lý hoặc Quản trị viên (Admin) mới có quyền hủy hóa đơn.');
  });

  it('POST /api/db allows HOADON delete when staff has Quản lý role', async () => {
    getStaffRole.mockResolvedValueOnce({ role: 'Quản lý', isAdmin: false });

    const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEq });
    mockFrom.mockImplementation((tableName: string) => {
      if (tableName === 'HOADON') return { update: mockUpdate };
      return {};
    });

    const deletePayload = {
      table: 'HOADON',
      action: 'delete',
      data: {
        IDHOADON: 'INV_TO_DELETE',
        cancel_reason: 'Quản lý duyệt hủy đơn làm sai',
        cancelled_by: 'Quản lý ca'
      }
    };

    const req = new NextRequest('http://localhost:3000/api/db', {
      method: 'POST',
      body: JSON.stringify(deletePayload)
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.softDeleted).toBe(true);
  });

  it('GET /api/db enforces RBAC read matrix aligned with Postgres RLS (403 for Pending, Kitchen, and Cashier on restricted tables)', async () => {
    mockFrom.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    });

    // 1. Tài khoản Chờ duyệt bị chặn đọc mọi bảng
    getStaffRole.mockResolvedValueOnce({ role: 'Chờ duyệt', isAdmin: false });
    const pendingRes = await GET(new NextRequest('http://localhost:3000/api/db?table=DMHH'));
    expect(pendingRes.status).toBe(403);

    // 2. Pha chế bị chặn đọc HOADON, KHACHHANG, KHO_LEDGER
    getStaffRole.mockResolvedValueOnce({ role: 'Pha chế', isAdmin: false });
    const kitchenInvoiceRes = await GET(new NextRequest('http://localhost:3000/api/db?table=HOADON'));
    expect(kitchenInvoiceRes.status).toBe(403);

    getStaffRole.mockResolvedValueOnce({ role: 'Pha chế', isAdmin: false });
    const kitchenCustomerRes = await GET(new NextRequest('http://localhost:3000/api/db?table=KHACHHANG'));
    expect(kitchenCustomerRes.status).toBe(403);

    // 3. Thu ngân bị chặn đọc KHO_LEDGER & NHACUNGCAP, nhưng được đọc HOADON
    getStaffRole.mockResolvedValueOnce({ role: 'Thu ngân', isAdmin: false });
    const cashierLedgerRes = await GET(new NextRequest('http://localhost:3000/api/db?table=KHO_LEDGER'));
    expect(cashierLedgerRes.status).toBe(403);

    getStaffRole.mockResolvedValueOnce({ role: 'Thu ngân', isAdmin: false });
    const cashierInvoiceRes = await GET(new NextRequest('http://localhost:3000/api/db?table=HOADON'));
    expect(cashierInvoiceRes.status).toBe(200);
  });
});
