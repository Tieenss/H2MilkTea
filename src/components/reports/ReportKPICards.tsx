'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  DollarSign, 
  ShoppingCart, 
  TrendingUp, 
  TrendingDown,
  Package,
  Users,
  Clock,
  Target
} from 'lucide-react';
import { ReportData } from '@/hooks/useReportData';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';

interface ReportKPICardsProps {
  data: ReportData;
  className?: string;
}

export const ReportKPICards: React.FC<ReportKPICardsProps> = ({ data, className }) => {
  const formatCurrency = (amount: number) => {
    return Math.round(amount).toLocaleString('vi-VN') + ' ₫';
  };

  const formatPercentage = (value: number) => {
    return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;
  };

  const getGrowthColor = (isPositive: boolean) => {
    return isPositive ? 'text-green-600' : 'text-red-600';
  };

  const getGrowthIcon = (isPositive: boolean) => {
    return isPositive ? (
      <TrendingUp className="h-4 w-4 text-green-600" />
    ) : (
      <TrendingDown className="h-4 w-4 text-red-600" />
    );
  };

  const getTimeRangeLabel = () => {
    const { type, current } = data.timeRange;
    const fromDate = format(current.from, 'dd/MM/yyyy', { locale: vi });
    const toDate = format(current.to, 'dd/MM/yyyy', { locale: vi });
    
    switch (type) {
      case 'day':
        return `Ngày ${fromDate}`;
      case 'week':
        return `Tuần từ ${fromDate} đến ${toDate}`;
      case 'month':
        return `Tháng ${format(current.from, 'MM/yyyy', { locale: vi })}`;
      case 'quarter':
        return `Quý ${Math.ceil((current.from.getMonth() + 1) / 3)}/${current.from.getFullYear()}`;
      case 'year':
        return `Năm ${current.from.getFullYear()}`;
      default:
        return `Từ ${fromDate} đến ${toDate}`;
    }
  };

  const getPreviousPeriodLabel = () => {
    const { type, previous } = data.timeRange;
    const fromDate = format(previous.from, 'dd/MM/yyyy', { locale: vi });
    const toDate = format(previous.to, 'dd/MM/yyyy', { locale: vi });
    
    switch (type) {
      case 'day':
        return `Ngày ${fromDate}`;
      case 'week':
        return `Tuần từ ${fromDate} đến ${toDate}`;
      case 'month':
        return `Tháng ${format(previous.from, 'MM/yyyy', { locale: vi })}`;
      case 'quarter':
        return `Quý ${Math.ceil((previous.from.getMonth() + 1) / 3)}/${previous.from.getFullYear()}`;
      case 'year':
        return `Năm ${previous.from.getFullYear()}`;
      default:
        return `Từ ${fromDate} đến ${toDate}`;
    }
  };

  return (
    <div className={`space-y-6 ${className || ''}`}>
      {/* Time Range Info */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-4 bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-xl shadow-2xs">
        <div>
          <h3 className="text-base font-bold text-stone-900 dark:text-white">
            Kỳ báo cáo: {getTimeRangeLabel()}
          </h3>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
            Đối chiếu tăng trưởng so với {getPreviousPeriodLabel()}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 text-[#9A3412] dark:text-amber-300 border border-amber-200/70 dark:border-amber-800">
          ● Dữ liệu Hóa đơn Thực tế
        </span>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Revenue Card */}
        <Card className="min-w-0 border border-stone-200 dark:border-slate-800 border-l-4 border-l-[#9A3412] transition-colors duration-200 hover:border-stone-300 shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
            <CardTitle className="text-xs font-bold uppercase tracking-normal text-stone-500">Tổng Doanh Thu</CardTitle>
            <DollarSign className="h-4 w-4 text-[#9A3412] shrink-0" />
          </CardHeader>
          <CardContent className="min-w-0">
            <div className="text-lg sm:text-xl 2xl:text-2xl font-extrabold text-stone-900 dark:text-white num-tabular truncate" title={formatCurrency(data.current.revenue)}>
              {formatCurrency(data.current.revenue)}
            </div>
            <div className="flex items-center gap-1 text-xs mt-1 num-tabular">
              {getGrowthIcon(data.comparison.isRevenuePositive)}
              <span className={getGrowthColor(data.comparison.isRevenuePositive)}>
                {formatPercentage(data.comparison.revenueGrowth)}
              </span>
              <span className="text-muted-foreground truncate">so với kỳ trước</span>
            </div>
            <div className="text-xs text-muted-foreground mt-1 num-tabular truncate" title={formatCurrency(data.previous.revenue)}>
              Kỳ trước: {formatCurrency(data.previous.revenue)}
            </div>
          </CardContent>
        </Card>

        {/* Orders Card */}
        <Card className="min-w-0 border border-stone-200 dark:border-slate-800 border-l-4 border-l-[#15803D] transition-colors duration-200 hover:border-stone-300 shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-stone-500 truncate">Tổng Đơn Hàng</CardTitle>
            <ShoppingCart className="h-4 w-4 text-[#15803D] shrink-0" />
          </CardHeader>
          <CardContent className="min-w-0">
            <div className="text-lg sm:text-xl 2xl:text-2xl font-extrabold text-stone-900 dark:text-white num-tabular truncate">
              {data.current.orders.toLocaleString('vi-VN')}
            </div>
            <div className="flex items-center gap-1 text-xs mt-1 num-tabular">
              {getGrowthIcon(data.comparison.isOrdersPositive)}
              <span className={getGrowthColor(data.comparison.isOrdersPositive)}>
                {formatPercentage(data.comparison.ordersGrowth)}
              </span>
              <span className="text-muted-foreground truncate">so với kỳ trước</span>
            </div>
            <div className="text-xs text-muted-foreground mt-1 num-tabular truncate">
              Kỳ trước: {data.previous.orders.toLocaleString('vi-VN')} đơn
            </div>
          </CardContent>
        </Card>

        {/* Average Order Value Card */}
        <Card className="min-w-0 border border-stone-200 dark:border-slate-800 border-l-4 border-l-amber-600 transition-colors duration-200 hover:border-stone-300 shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-stone-500 truncate">Giá Trị TB/Đơn</CardTitle>
            <Target className="h-4 w-4 text-amber-600 shrink-0" />
          </CardHeader>
          <CardContent className="min-w-0">
            <div className="text-lg sm:text-xl 2xl:text-2xl font-extrabold text-stone-900 dark:text-white num-tabular truncate" title={formatCurrency(Math.round(data.current.averageOrderValue))}>
              {formatCurrency(Math.round(data.current.averageOrderValue))}
            </div>
            <div className="flex items-center gap-1 text-xs mt-1 num-tabular">
              {getGrowthIcon(data.comparison.isAverageOrderValuePositive)}
              <span className={getGrowthColor(data.comparison.isAverageOrderValuePositive)}>
                {formatPercentage(data.comparison.averageOrderValueGrowth)}
              </span>
              <span className="text-muted-foreground truncate">so với kỳ trước</span>
            </div>
            <div className="text-xs text-muted-foreground mt-1 num-tabular truncate" title={formatCurrency(Math.round(data.previous.averageOrderValue))}>
              Kỳ trước: {formatCurrency(Math.round(data.previous.averageOrderValue))}
            </div>
          </CardContent>
        </Card>

        {/* Top Product Card */}
        <Card className="border border-stone-200 dark:border-slate-800 border-l-4 border-l-stone-700 transition-colors duration-200 hover:border-stone-300 shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-stone-500">Sản Phẩm Bán Chạy</CardTitle>
            <Package className="h-4 w-4 text-stone-700 dark:text-slate-300" />
          </CardHeader>
          <CardContent>
            {data.current.products.length > 0 ? (
              <>
                <div className="text-lg font-extrabold text-stone-900 dark:text-white truncate">
                  {data.current.products[0].name}
                </div>
                <div className="text-sm text-muted-foreground num-tabular">
                  {data.current.products[0].quantity} {data.current.products[0].unit || 'món'} • {formatCurrency(data.current.products[0].revenue)}
                </div>
                <Badge variant="outline" className="mt-1 text-xs">
                  {data.current.products[0].category}
                </Badge>
              </>
            ) : (
              <div className="text-sm text-muted-foreground">
                Không có dữ liệu
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Categories Summary */}
        <Card className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
              <Package className="h-4 w-4 text-[#9A3412]" />
              Danh Mục Hàng Đầu
            </CardTitle>
            <p className="text-xs text-muted-foreground">Tỷ trọng % tính trên tổng doanh thu món gộp (trước giảm giá)</p>
          </CardHeader>
          <CardContent>
            {data.current.categories.slice(0, 3).map((category, index) => (
              <div key={index} className="flex items-center justify-between py-1.5 border-b border-stone-100 dark:border-slate-800 last:border-none">
                <span className="text-sm font-medium text-stone-800 dark:text-slate-200">{category.name}</span>
                <div className="text-right num-tabular">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">{formatCurrency(category.revenue)}</div>
                  <div className="text-xs text-muted-foreground">{category.percentage.toFixed(1)}%</div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Payment Methods Summary */}
        <Card className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-[#15803D]" />
              Phương Thức Thanh Toán
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.current.paymentMethods.slice(0, 3).map((payment, index) => (
              <div key={index} className="flex items-center justify-between py-1.5 border-b border-stone-100 dark:border-slate-800 last:border-none">
                <span className="text-sm font-medium text-stone-800 dark:text-slate-200">{payment.method}</span>
                <div className="text-right num-tabular">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">{payment.count} đơn</div>
                  <div className="text-xs text-muted-foreground">{payment.percentage.toFixed(1)}%</div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Performance Summary */}
        <Card className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-amber-600" />
              Hiệu Suất Tăng Trưởng
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2.5 num-tabular">
              <div className="flex items-center justify-between">
                <span className="text-sm text-stone-700 dark:text-slate-300">Tăng trưởng doanh thu</span>
                <Badge 
                  variant={data.comparison.isRevenuePositive ? "default" : "destructive"}
                  className="text-xs"
                >
                  {formatPercentage(data.comparison.revenueGrowth)}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-stone-700 dark:text-slate-300">Tăng trưởng đơn hàng</span>
                <Badge 
                  variant={data.comparison.isOrdersPositive ? "default" : "destructive"}
                  className="text-xs"
                >
                  {formatPercentage(data.comparison.ordersGrowth)}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-stone-700 dark:text-slate-300">Tăng trưởng giá trị TB</span>
                <Badge 
                  variant={data.comparison.isAverageOrderValuePositive ? "default" : "destructive"}
                  className="text-xs"
                >
                  {formatPercentage(data.comparison.averageOrderValueGrowth)}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}; 