import { useState, useEffect, useCallback, useRef } from 'react';
import {
  InventoryTransaction,
  InventoryTransactionFormData,
  InventoryStats,
} from '../types/inventory';
import { generateTransactionId, calculateTotalAmount } from '../utils/formatters';
import authUtils from '@/utils/authUtils';
import { parseFlexibleDate } from '@/utils/dateUtils';
import { JsonFileManager } from '@/utils/jsonFileManager';
import { computeTotalMaterialValue } from '@/lib/inventory/stockValuation';

export const useInventoryTransactions = () => {
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const materialValueRef = useRef<number | null>(null);
  const [stats, setStats] = useState<InventoryStats>({
    tongNhap: 0,
    tongXuat: 0,
    tonKho: 0,
    giaTriTonKho: 0,
    soGiaoDichThang: 0,
    soGiaoDichNgay: 0,
  });

  const calculateStats = useCallback((data: InventoryTransaction[]) => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const currentDay = now.getDate();

    const monthlyTransactions = data.filter((t) => {
      const transactionDate = parseFlexibleDate(t.NgayGiaoDich);
      return (
        transactionDate &&
        transactionDate.getMonth() === currentMonth &&
        transactionDate.getFullYear() === currentYear
      );
    });

    const dailyTransactions = data.filter((t) => {
      const transactionDate = parseFlexibleDate(t.NgayGiaoDich);
      return (
        transactionDate &&
        transactionDate.getDate() === currentDay &&
        transactionDate.getMonth() === currentMonth &&
        transactionDate.getFullYear() === currentYear
      );
    });

    // Đợt 3 (3.3): Tách bạch Giá trị nhập/xuất (VNĐ) với Số mã/số dòng hàng, chỉ tính phiếu 'Hoàn thành'
    const completedTx = data.filter((t) => !t.TrangThai || t.TrangThai === 'Hoàn thành');

    const tongNhap = completedTx
      .filter((t) => t.LoaiGiaoDich === 'Nhập kho')
      .reduce((sum, t) => sum + (Number(t.TongTien) || 0), 0);

    const tongXuat = completedTx
      .filter((t) => t.LoaiGiaoDich === 'Xuất kho')
      .reduce((sum, t) => sum + (Number(t.TongTien) || 0), 0);

    const distinctMaterials = new Set<string>();
    completedTx.forEach((t) => {
      if (Array.isArray(t.ChiTiet)) {
        t.ChiTiet.forEach((d) => {
          if (d?.IDNguyenLieu) distinctMaterials.add(String(d.IDNguyenLieu));
        });
      }
    });

    const materialInventoryValue =
      materialValueRef.current !== null
        ? materialValueRef.current
        : Math.max(0, tongNhap - tongXuat);

    setStats({
      tongNhap,
      tongXuat,
      // tonKho biểu diễn số mã NVL đang luân chuyển (không nhầm giá trị VNĐ sang số lượng)
      tonKho: distinctMaterials.size,
      giaTriTonKho: materialInventoryValue,
      soGiaoDichThang: monthlyTransactions.length,
      soGiaoDichNgay: dailyTransactions.length,
    });
  }, []);

  const fetchTransactions = useCallback(async () => {
    try {
      setLoading(true);
      const [data, materialsData] = await Promise.all([
        JsonFileManager.fetchDataFromJson<InventoryTransaction>('NHAPXUATKHO'),
        JsonFileManager.fetchDataFromJson<any>('NGUYENLIEU').catch(() => []),
      ]);
      materialValueRef.current =
        Array.isArray(materialsData) && materialsData.length > 0
          ? computeTotalMaterialValue(materialsData)
          : null;
      setTransactions(data);
      calculateStats(data);
    } catch (error) {
      console.error('Error fetching transactions:', error);
      setTransactions([]);
    } finally {
      setLoading(false);
    }
  }, [calculateStats]);

  const addTransaction = useCallback(
    async (formData: InventoryTransactionFormData) => {
      try {
        const userData = authUtils.getUserData();
        const staffName = userData?.['Họ và Tên'] || userData?.username || 'Quản lý kho';

        const newTransaction: InventoryTransaction = {
          IDGiaoDich: generateTransactionId(),
          LoaiGiaoDich: formData.LoaiGiaoDich,
          NgayGiaoDich: authUtils.formatVNDateTime(new Date()),
          NhaCungCap: formData.NhaCungCap,
          NhanVienThucHien: staffName,
          GhiChu: formData.GhiChu,
          TongTien: calculateTotalAmount(formData.ChiTiet),
          TrangThai: 'Hoàn thành',
          ChiTiet: formData.ChiTiet.map((detail) => ({
            ...detail,
            ThanhTien: detail.SoLuong * detail.DonGia,
          })),
        };

        await authUtils.addNhapXuatKho(newTransaction);

        setTransactions((prev) => {
          const updated = [newTransaction, ...prev];
          calculateStats(updated);
          return updated;
        });

        return newTransaction;
      } catch (error) {
        console.error('Error adding transaction:', error);
        throw error;
      }
    },
    [calculateStats]
  );

  const updateTransaction = useCallback(
    async (transactionId: string, formData: InventoryTransactionFormData) => {
      try {
        const updatedFields = {
          LoaiGiaoDich: formData.LoaiGiaoDich,
          NhaCungCap: formData.NhaCungCap,
          GhiChu: formData.GhiChu,
          TongTien: calculateTotalAmount(formData.ChiTiet),
          ChiTiet: formData.ChiTiet.map((detail) => ({
            ...detail,
            ThanhTien: detail.SoLuong * detail.DonGia,
          })),
        };

        await authUtils.updateNhapXuatKho(transactionId, updatedFields);

        setTransactions((prev) => {
          const updated = prev.map((t) =>
            t.IDGiaoDich === transactionId ? { ...t, ...updatedFields } : t
          );
          calculateStats(updated);
          return updated;
        });
      } catch (error) {
        console.error('Error updating transaction:', error);
        throw error;
      }
    },
    [calculateStats]
  );

  const deleteTransaction = useCallback(
    async (transactionId: string) => {
      try {
        await authUtils.deleteNhapXuatKho(transactionId);

        setTransactions((prev) => {
          const updated = prev.filter((t) => t.IDGiaoDich !== transactionId);
          calculateStats(updated);
          return updated;
        });
      } catch (error) {
        console.error('Error deleting transaction:', error);
        throw error;
      }
    },
    [calculateStats]
  );

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  return {
    transactions,
    loading,
    stats,
    fetchTransactions,
    addTransaction,
    updateTransaction,
    deleteTransaction,
  };
};
