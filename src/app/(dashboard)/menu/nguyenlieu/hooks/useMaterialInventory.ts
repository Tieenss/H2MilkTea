import { useState, useEffect, useCallback } from 'react';
import { Material } from '../types/material';
import authUtils from '@/utils/authUtils';
import { computeUnifiedMaterialStock } from '@/lib/inventory/stockValuation';

export interface MaterialInventoryStats {
  IDNguyenLieu: string;
  'Tên nguyên liệu': string;
  'Đơn vị tính': string;
  'Số lượng cảnh báo'?: number;
  'Số lượng nhập': number;
  'Số lượng bán': number;
  'Số lượng tồn': number;
  'Giá trị tồn': number;
  isOutOfStock?: boolean;
  isLowStock?: boolean;
}

export const useMaterialInventory = () => {
  const [inventoryStats, setInventoryStats] = useState<MaterialInventoryStats[]>([]);
  const [loading, setLoading] = useState(true);

  const calculateInventoryStats = useCallback(async () => {
    try {
      setLoading(true);

      const [materialsRes, transactionsRes, orderDetailsRes, productMaterialsRes, invoicesRes] =
        await Promise.all([
          authUtils.apiRequest('NGUYENLIEU', 'getall', {}).catch(() => []),
          authUtils.apiRequest('NHAPXUATKHO', 'getall', {}).catch(() => []),
          authUtils.apiRequest('HOADONDETAIL', 'getall', {}).catch(() => []),
          authUtils.apiRequest('CAUHINH', 'getall', {}).catch(() => []),
          authUtils.apiRequest('HOADON', 'getall', {}).catch(() => []),
        ]);

      const materialsData: Material[] = Array.isArray(materialsRes) ? materialsRes : [];
      const transactionsData: Record<string, unknown>[] = Array.isArray(transactionsRes)
        ? transactionsRes
        : [];
      const orderDetailsData: Record<string, unknown>[] = Array.isArray(orderDetailsRes)
        ? orderDetailsRes
        : [];
      const productMaterialsData: Record<string, unknown>[] = Array.isArray(productMaterialsRes)
        ? productMaterialsRes
        : [];
      const invoicesData: Record<string, unknown>[] = Array.isArray(invoicesRes)
        ? invoicesRes
        : [];

      const stats = computeUnifiedMaterialStock({
        materials: materialsData as unknown as Record<string, unknown>[],
        transactions: transactionsData,
        orderDetails: orderDetailsData,
        productMaterials: productMaterialsData,
        invoices: invoicesData,
      });

      setInventoryStats(stats);
    } catch (error) {
      console.error('Lỗi khi tính toán thống kê tồn kho:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    calculateInventoryStats();
  }, [calculateInventoryStats]);

  const refreshStats = () => {
    calculateInventoryStats();
  };

  return {
    inventoryStats,
    loading,
    refreshStats,
  };
};
