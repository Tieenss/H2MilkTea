import { useState, useEffect } from 'react';
import type { ForecastData, ForecastStats, ForecastFilter } from '../types/forecast';
import { generateBacktestForecastRows, generateForecastData } from '../utils/formatters';
import { JsonFileManager } from '@/utils/jsonFileManager';
import { parseFlexibleDate } from '@/utils/dateUtils';
import authUtils from '@/utils/authUtils';

const FORECAST_SETTINGS_STORAGE_KEY = 'h2_inventory_forecast_settings';

function getLocalDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Đợt 3 (3.4): Tính chuỗi tiêu thụ thật 30 ngày gần nhất của từng nguyên liệu
 * từ BOM bán hàng (HOADONDETAIL x CAUHINH của hóa đơn không bị hủy) + Xuất kho (NHAPXUATKHO),
 * dùng parseFlexibleDate và đơn giá nhập thật (không hardcode 45000).
 */
function buildRealConsumptionAndPrices(
  materialsData: any[],
  transactionsData: any[],
  invoicesData: any[],
  orderDetailsData: any[],
  bomConfigsData: any[]
) {
  const invoiceDateById = new Map<string, string>();
  const cancelledIds = new Set<string>();
  for (const hd of Array.isArray(invoicesData) ? invoicesData : []) {
    const id = String(hd?.IDHOADON || hd?.IDHD || '').trim();
    if (!id) continue;
    if (String(hd?.['Trạng thái'] || '').trim() === 'Đã hủy') {
      cancelledIds.add(id);
      continue;
    }
    const dt = hd?.created_at ? new Date(hd.created_at) : parseFlexibleDate(hd?.['Ngày'] || hd?.['Thời gian']);
    if (dt && !isNaN(dt.getTime())) {
      invoiceDateById.set(id, getLocalDayKey(dt));
    }
  }

  const bomByProduct = new Map<string, Array<{ idNvl: string; perUnit: number }>>();
  for (const cfg of Array.isArray(bomConfigsData) ? bomConfigsData : []) {
    if (cfg?.['Trạng thái'] === 'Ngừng hoạt động') continue;
    const idsp = String(cfg?.IDSP || '').trim();
    const idNvl = String(cfg?.IDNguyenLieu || '').trim();
    if (!idsp || !idNvl) continue;
    const conv = Number(cfg?.['Số lượng quy đổi']) || 0;
    const base = Number(cfg?.['Số lượng cần']) || 0;
    const perUnit = conv > 0 ? conv : base;
    if (perUnit > 0) {
      const list = bomByProduct.get(idsp) || [];
      list.push({ idNvl, perUnit });
      bomByProduct.set(idsp, list);
    }
  }

  // dailyConsumption[idNvl][YYYY-MM-DD] = quantity consumed
  const dailyConsumption = new Map<string, Map<string, number>>();
  const addConsumption = (idNvl: string, dayKey: string, qty: number) => {
    if (!idNvl || !dayKey || qty <= 0) return;
    let dayMap = dailyConsumption.get(idNvl);
    if (!dayMap) {
      dayMap = new Map<string, number>();
      dailyConsumption.set(idNvl, dayMap);
    }
    dayMap.set(dayKey, (dayMap.get(dayKey) || 0) + qty);
  };

  // 1) Tiêu thụ từ BOM bán hàng
  for (const d of Array.isArray(orderDetailsData) ? orderDetailsData : []) {
    const invId = String(d?.IDHOADON || d?.IDHD || '').trim();
    if (!invId || cancelledIds.has(invId)) continue;
    const dayKey = invoiceDateById.get(invId);
    if (!dayKey) continue;
    const idsp = String(d?.IDSP || '').trim();
    const soldQty = Number(d?.['Số lượng']) || 0;
    if (soldQty <= 0) continue;
    const configs = bomByProduct.get(idsp) || [];
    for (const c of configs) {
      addConsumption(c.idNvl, dayKey, soldQty * c.perUnit);
    }
  }

  // 2) Tiêu thụ từ Xuất kho + thu thập đơn giá nhập thật từ Nhập kho
  const importUnitPriceMap = new Map<string, number>();
  for (const tx of Array.isArray(transactionsData) ? transactionsData : []) {
    if (tx?.TrangThai && tx.TrangThai !== 'Hoàn thành') continue;
    const txDate = tx?.created_at ? new Date(tx.created_at) : parseFlexibleDate(tx?.NgayGiaoDich);
    const dayKey = txDate && !isNaN(txDate.getTime()) ? getLocalDayKey(txDate) : '';
    const details = Array.isArray(tx?.ChiTiet) ? tx.ChiTiet : [];
    for (const det of details) {
      const idNvl = String(det?.IDNguyenLieu || '').trim();
      if (!idNvl) continue;
      const qty = Math.max(0, Number(det?.SoLuong) || 0);
      const price = Math.max(0, Number(det?.DonGia) || 0);
      if (tx?.LoaiGiaoDich === 'Xuất kho' && dayKey) {
        addConsumption(idNvl, dayKey, qty);
      } else if (tx?.LoaiGiaoDich === 'Nhập kho' && price > 0 && !importUnitPriceMap.has(idNvl)) {
        importUnitPriceMap.set(idNvl, price);
      }
    }
  }

  // Chuẩn bị mảng 30 ngày gần nhất
  const last30Keys = Array.from({ length: 30 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (29 - i));
    return getLocalDayKey(d);
  });

  return {
    getHistory30Days(materialId: string): number[] {
      const dayMap = dailyConsumption.get(materialId);
      return last30Keys.map((k) => Math.round(((dayMap?.get(k) || 0) * 1000)) / 1000);
    },
    getRealUnitPrice(material: any): number {
      const idNvl = String(material?.IDNguyenLieu || '').trim();
      const dbPrice = Math.max(0, Number(material?.['Đơn giá nhập gần nhất'] ?? material?.['Giá nhập'] ?? 0) || 0);
      return dbPrice || importUnitPriceMap.get(idNvl) || 0;
    },
  };
}

export function useForecast() {
  const [forecastData, setForecastData] = useState<ForecastData[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<ForecastStats>({
    tongDuBao: 0,
    duBaoChinhXac: 0,
    duBaoCanDieuChinh: 0,
    tyLeChinhXacTrungBinh: 0,
    tongGiaTriDuBao: 0,
    tongChenhLech: 0
  });

  // Fetch forecast data
  const fetchForecastData = async () => {
    try {
      setLoading(true);
      
      // Fetch materials, transactions, invoices, invoice details & BOM configs
      const [materialsData, transactionsData, invoicesData, orderDetailsData, bomConfigsData] = await Promise.all([
        JsonFileManager.fetchDataFromJson<any>('NGUYENLIEU'),
        JsonFileManager.fetchDataFromJson<any>('NHAPXUATKHO'),
        authUtils.apiRequest('HOADON', 'getall', {}),
        authUtils.apiRequest('HOADONDETAIL', 'getall', {}),
        authUtils.apiRequest('CAUHINH', 'getall', {}),
      ]);

      const { getHistory30Days, getRealUnitPrice } = buildRealConsumptionAndPrices(
        materialsData,
        transactionsData,
        Array.isArray(invoicesData) ? invoicesData : [],
        Array.isArray(orderDetailsData) ? orderDetailsData : [],
        Array.isArray(bomConfigsData) ? bomConfigsData : []
      );

      // Generate forecast data for each material
      const forecastData: ForecastData[] = [];

      materialsData.forEach((material: any) => {
        const materialId = material.IDNguyenLieu;
        const historicalQuantities = getHistory30Days(materialId);
        const realUnitPrice = getRealUnitPrice(material);

        const materialName = material['Tên nguyên liệu'] || material.TenNguyenLieu || materialId;
        const materialUnit = material['Đơn vị tính'] || material.DonViTinh || 'Kg';
        const backtests = generateBacktestForecastRows(
          materialId,
          materialName,
          historicalQuantities,
          'moving_average',
          materialUnit,
          forecastData.length + 1,
          realUnitPrice
        );
        forecastData.push(...backtests);
        const forecasts = generateForecastData(
          materialId,
          materialName,
          historicalQuantities,
          30,
          'moving_average',
          materialUnit,
          forecastData.length + 1,
          realUnitPrice
        );
        forecastData.push(...forecasts);
      });
      
      setForecastData(forecastData);
      calculateStats(forecastData);
    } catch (error) {
      console.error('Error fetching forecast data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Calculate statistics (chỉ tính độ chính xác trên các dòng backtest/hoàn tất có số liệu thực tế)
  const calculateStats = (data: ForecastData[]) => {
    const evaluated = data.filter(
      (item) => item.TrangThai !== 'Đang thực hiện' && item.SoLuongThucTe > 0
    );
    const stats = {
      tongDuBao: data.length,
      duBaoChinhXac: evaluated.filter((item) => item.TyLeChinhXac >= 85).length,
      duBaoCanDieuChinh: data.filter((item) => item.TrangThai === 'Cần điều chỉnh').length,
      tyLeChinhXacTrungBinh:
        evaluated.length > 0
          ? evaluated.reduce((sum, item) => sum + item.TyLeChinhXac, 0) / evaluated.length
          : 0,
      tongGiaTriDuBao: data.reduce((sum, item) => sum + item.GiaTriDuBao, 0),
      tongChenhLech: evaluated.reduce((sum, item) => sum + Math.abs(item.ChenhLech), 0)
    };
    setStats(stats);
  };

  // Generate new forecast
  const generateForecast = async (filter: ForecastFilter) => {
    try {
      setLoading(true);
      
      // Fetch materials, transactions, invoices, invoice details & BOM configs
      const [materialsData, transactionsData, invoicesData, orderDetailsData, bomConfigsData] = await Promise.all([
        JsonFileManager.fetchDataFromJson<any>('NGUYENLIEU'),
        JsonFileManager.fetchDataFromJson<any>('NHAPXUATKHO'),
        authUtils.apiRequest('HOADON', 'getall', {}),
        authUtils.apiRequest('HOADONDETAIL', 'getall', {}),
        authUtils.apiRequest('CAUHINH', 'getall', {}),
      ]);

      const { getHistory30Days, getRealUnitPrice } = buildRealConsumptionAndPrices(
        materialsData,
        transactionsData,
        Array.isArray(invoicesData) ? invoicesData : [],
        Array.isArray(orderDetailsData) ? orderDetailsData : [],
        Array.isArray(bomConfigsData) ? bomConfigsData : []
      );

      const completedForecasts = forecastData.filter(item => item.TrangThai === 'Hoàn thành');
      const maxCompletedNum = completedForecasts.reduce((max, item) => {
        const num = parseInt(String(item.IDDuBao || '').replace(/\D/g, ''), 10);
        return Number.isFinite(num) ? Math.max(max, num) : max;
      }, 0);
      const newForecasts: ForecastData[] = [];

      materialsData.forEach((material: any) => {
        const materialId = material.IDNguyenLieu;
        const historicalQuantities = getHistory30Days(materialId);
        const realUnitPrice = getRealUnitPrice(material);

        const materialName = material['Tên nguyên liệu'] || material.TenNguyenLieu || materialId;
        const materialUnit = material['Đơn vị tính'] || material.DonViTinh || 'Kg';
        const backtests = generateBacktestForecastRows(
          materialId,
          materialName,
          historicalQuantities,
          filter.method,
          materialUnit,
          maxCompletedNum + newForecasts.length + 1,
          realUnitPrice
        );
        newForecasts.push(...backtests);
        const forecasts = generateForecastData(
          materialId,
          materialName,
          historicalQuantities,
          filter.period,
          filter.method,
          materialUnit,
          maxCompletedNum + newForecasts.length + 1,
          realUnitPrice
        );
        newForecasts.push(...forecasts);
      });
      
      // Update existing forecasts with new ones
      const updatedData = [...completedForecasts, ...newForecasts];
      setForecastData(updatedData);
      calculateStats(updatedData);
      
    } catch (error) {
      console.error('Error generating forecast:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  // Update forecast settings (lưu thật vào app_settings qua API thay cho setTimeout giả)
  const updateForecastSettings = async (settings: any) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(FORECAST_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      }
      const res = await fetch('/api/settings/features', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'inventory_forecast_settings', value: settings }),
      });
      if (!res.ok) {
        console.warn('Lưu cài đặt dự báo lên server trả về HTTP', res.status);
      }
    } catch (error) {
      console.error('Error updating forecast settings:', error);
      throw error;
    }
  };

  // Update actual values and recalculate accuracy
  const updateActualValues = async (forecastId: string, actualValue: number) => {
    try {
      const updatedData = forecastData.map(item => {
        if (item.IDDuBao === forecastId) {
          const chenhLech = actualValue - item.SoLuongDuBao;
          const tyLeChinhXac = Math.max(0, 100 - Math.abs(chenhLech / actualValue) * 100);
          const trangThai: 'Hoàn thành' | 'Cần điều chỉnh' =
            tyLeChinhXac >= 85 ? 'Hoàn thành' : 'Cần điều chỉnh';
          
          return {
            ...item,
            SoLuongThucTe: actualValue,
            ChenhLech: chenhLech,
            TyLeChinhXac: tyLeChinhXac,
            TrangThai: trangThai
          };
        }
        return item;
      });
      
      setForecastData(updatedData);
      calculateStats(updatedData);
      
    } catch (error) {
      console.error('Error updating actual values:', error);
      throw error;
    }
  };

  // Load forecast data on component mount
  useEffect(() => {
    fetchForecastData();
  }, []);

  return {
    forecastData,
    loading,
    stats,
    fetchForecastData,
    generateForecast,
    updateForecastSettings,
    updateActualValues
  };
} 