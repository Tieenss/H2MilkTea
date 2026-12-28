import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { computeUnifiedMaterialStock } from '@/lib/inventory/stockValuation';
import { computeSeasonalAndWeekdayStats } from '@/app/(dashboard)/inventory/forecast/components/SeasonalAnalysis';
import { canRolePerform } from '@/lib/security/rolePermissions';
import type { ForecastData } from '@/app/(dashboard)/inventory/forecast/types/forecast';

const { getAuthenticatedStaff, createAdminSupabaseClient } = vi.hoisted(() => ({
  getAuthenticatedStaff: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedStaff,
  createAdminSupabaseClient,
}));

import { POST as uploadPost } from '@/app/api/upload/route';

describe('Wave 3 — Core Stability & Defense Readiness', () => {
  describe('1. Unified BOM Stock Valuation & Cancelled Invoice Restoration (R-03, R-04)', () => {
    it('tính tồn kho nhất quán: Nhập(Hoàn thành) - Xuất(Hoàn thành) - BOM(HOADON khác Đã hủy)', () => {
      const stats = computeUnifiedMaterialStock({
        materials: [
          {
            IDNguyenLieu: 'NL01',
            'Tên nguyên liệu': 'Trà đen',
            'Đơn vị tính': 'Kg',
            'Số lượng cảnh báo': 2,
          },
        ],
        transactions: [
          {
            LoaiGiaoDich: 'Nhập kho',
            TrangThai: 'Hoàn thành',
            ChiTiet: [{ IDNguyenLieu: 'NL01', SoLuong: 10, DonGia: 150000 }],
          },
          {
            LoaiGiaoDich: 'Nhập kho',
            TrangThai: 'Chờ duyệt', // Không được tính vào tồn kho
            ChiTiet: [{ IDNguyenLieu: 'NL01', SoLuong: 50, DonGia: 150000 }],
          },
          {
            LoaiGiaoDich: 'Xuất kho',
            TrangThai: 'Hoàn thành',
            ChiTiet: [{ IDNguyenLieu: 'NL01', SoLuong: 1, DonGia: 150000 }],
          },
        ],
        productMaterials: [
          {
            IDSP: 'SP01',
            IDNguyenLieu: 'NL01',
            'Số lượng quy đổi': 0.05,
            'Trạng thái': 'Hoạt động',
          },
        ],
        invoices: [
          { IDHOADON: 'HD01', 'Trạng thái': 'Đã thanh toán' },
          { IDHOADON: 'HD02', 'Trạng thái': 'Đã hủy' },
        ],
        orderDetails: [
          { IDHOADON: 'HD01', IDSP: 'SP01', 'Số lượng': 40 }, // 40 * 0.05 = 2 Kg
          { IDHOADON: 'HD02', IDSP: 'SP01', 'Số lượng': 100 }, // Đơn hủy -> hoàn kho, không trừ
        ],
      });

      expect(stats).toHaveLength(1);
      expect(stats[0]['Số lượng nhập']).toBe(10);
      expect(stats[0]['Số lượng xuất']).toBe(1);
      expect(stats[0]['Số lượng bán']).toBe(2);
      // 10 - 1 - 2 = 7 Kg
      expect(stats[0]['Số lượng tồn']).toBe(7);
      expect(stats[0]['Giá trị tồn']).toBe(7 * 150000);
      expect(stats[0].isLowStock).toBe(false);
    });
  });

  describe('2. Real SeasonalAnalysis without mock data (R-10)', () => {
    it('trả về hasRealData=false khi chưa có dữ liệu dự báo thay vì hardcode số giả', () => {
      const empty = computeSeasonalAndWeekdayStats([]);
      expect(empty.hasRealData).toBe(false);
      expect(empty.totalDemand).toBe(0);
      expect(empty.peakSeason).toBeNull();
    });

    it('tổng hợp đúng phân bố theo mùa và ngày trong tuần từ ForecastData thật', () => {
      const sample: ForecastData[] = [
        {
          IDDuBao: 'DB1',
          IDNguyenLieu: 'NL01',
          TenNguyenLieu: 'Trà đen',
          NgayDuBao: '15/05/2026', // Thứ 6, Mùa hè (Tháng 5)
          SoLuongDuBao: 20,
          SoLuongThucTe: 25,
          ChenhLech: 5,
          TyLeChinhXac: 80,
          PhuongPhapDuBao: 'Trung bình trượt',
          DonViTinh: 'Kg',
          DonGia: 100000,
          GiaTriDuBao: 2000000,
          GhiChu: '',
          TrangThai: 'Hoàn thành',
        },
        {
          IDDuBao: 'DB2',
          IDNguyenLieu: 'NL01',
          TenNguyenLieu: 'Trà đen',
          NgayDuBao: '2026-01-12', // Thứ 2, Mùa xuân (Tháng 1)
          SoLuongDuBao: 15,
          SoLuongThucTe: 0,
          ChenhLech: 0,
          TyLeChinhXac: 0,
          PhuongPhapDuBao: 'Trung bình trượt',
          DonViTinh: 'Kg',
          DonGia: 100000,
          GiaTriDuBao: 1500000,
          GhiChu: '',
          TrangThai: 'Đang thực hiện',
        },
      ];

      const stats = computeSeasonalAndWeekdayStats(sample);
      expect(stats.hasRealData).toBe(true);
      expect(stats.totalDemand).toBe(40); // 25 (thực tế) + 15 (dự báo)
      expect(stats.peakSeason?.season).toBe('Mùa hè');
      expect(stats.peakWeekday?.day).toBe('Thứ 6');
      expect(stats.lowWeekday?.day).toBe('Thứ 2');
    });
  });

  describe('3. RBAC pos:operate Matrix (R-06)', () => {
    it('cho phép Admin, Quản lý, Thu ngân, Nhân viên thao tác POS và chặn Bếp/Thủ kho', () => {
      expect(canRolePerform('pos:operate', 'Admin')).toBe(true);
      expect(canRolePerform('pos:operate', 'Quản lý')).toBe(true);
      expect(canRolePerform('pos:operate', 'Thu ngân')).toBe(true);
      expect(canRolePerform('pos:operate', 'Nhân viên')).toBe(true);
      expect(canRolePerform('pos:operate', 'Pha chế')).toBe(false);
      expect(canRolePerform('pos:operate', 'Thủ kho')).toBe(false);
    });
  });

  describe('4. Authenticated Supabase Storage /api/upload', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('chặn người chưa đăng nhập với HTTP 401', async () => {
      getAuthenticatedStaff.mockResolvedValue(null);
      const req = new NextRequest('http://localhost/api/upload', { method: 'POST' });
      const res = await uploadPost(req);
      expect(res.status).toBe(401);
    });

    it('tải ảnh webp thành công cho nhân viên đã đăng nhập', async () => {
      getAuthenticatedStaff.mockResolvedValue({ id: 'staff-1', email: 'admin@h2.com' });
      const uploadMock = vi.fn(async () => ({ error: null }));
      const getPublicUrlMock = vi.fn(() => ({
        data: { publicUrl: 'https://demo.supabase.co/storage/v1/object/public/h2-uploads/products/test.webp' },
      }));
      createAdminSupabaseClient.mockReturnValue({
        storage: {
          listBuckets: vi.fn(async () => ({ data: [{ name: 'h2-uploads' }], error: null })),
          from: vi.fn(() => ({
            upload: uploadMock,
            getPublicUrl: getPublicUrlMock,
          })),
        },
      });

      const form = new FormData();
      form.append('file', new File([new Uint8Array([1, 2, 3, 4])], 'tea.webp', { type: 'image/webp' }));
      form.append('folder', 'products');

      const req = new NextRequest('http://localhost/api/upload', {
        method: 'POST',
        body: form,
      });

      const res = await uploadPost(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.storage).toBe('supabase');
      expect(json.url).toContain('h2-uploads/products/test.webp');
    });
  });
});
