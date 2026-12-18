// pages/reports/sales/page.tsx
'use client';

import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { 
  RefreshCw,
  AlertCircle,
  Database
} from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  LineElement,
  PointElement,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { DateRange } from 'react-day-picker';
import { useReportData, ReportFilters } from '@/hooks/useReportData';
import { ReportFilters as ReportFiltersComponent } from '@/components/reports/ReportFilters';
import { ReportKPICards } from '@/components/reports/ReportKPICards';
import { ExportDropdownButton } from '@/components/reports/ExportDropdownButton';
import { ExportColumn } from '@/utils/exportUtils';
import toast from 'react-hot-toast';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  LineElement,
  PointElement
);

const SalesReport = () => {
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [categories, setCategories] = useState<string[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [minAmount, setMinAmount] = useState<number | undefined>(undefined);
  const [maxAmount, setMaxAmount] = useState<number | undefined>(undefined);

  const filters: ReportFilters = useMemo(() => ({
    dateRange,
    categories: categories.length > 0 ? categories : undefined,
    paymentMethods: paymentMethods.length > 0 ? paymentMethods : undefined,
    minAmount,
    maxAmount
  }), [dateRange, categories, paymentMethods, minAmount, maxAmount]);

  const { data, loading, error, refresh, reseedTestDatabase } = useReportData(filters);

  const chartData = useMemo(() => {
    if (!data) return null;

    return {
      revenueChart: {
        labels: data.current.dailyData.map(d => d.date),
        datasets: [
          {
            label: 'Doanh thu (VNĐ)',
            data: data.current.dailyData.map(d => d.revenue),
            borderColor: '#9A3412',
            backgroundColor: 'rgba(154, 52, 18, 0.12)',
            tension: 0.2,
          },
        ],
      },
      ordersChart: {
        labels: data.current.dailyData.map(d => d.date),
        datasets: [
          {
            label: 'Số đơn hàng',
            data: data.current.dailyData.map(d => d.orders),
            borderColor: '#15803D',
            backgroundColor: 'rgba(21, 128, 61, 0.12)',
            tension: 0.2,
          },
        ],
      },
      combinedChart: {
        labels: data.current.dailyData.map(d => d.date),
        datasets: [
          {
            label: 'Doanh thu (VNĐ)',
            data: data.current.dailyData.map(d => d.revenue),
            borderColor: '#9A3412',
            backgroundColor: 'rgba(154, 52, 18, 0.12)',
            yAxisID: 'y',
            tension: 0.2,
          },
          {
            label: 'Số đơn hàng',
            data: data.current.dailyData.map(d => d.orders),
            borderColor: '#15803D',
            backgroundColor: 'rgba(21, 128, 61, 0.12)',
            yAxisID: 'y1',
            tension: 0.2,
          },
        ],
      },
      hourlyChart: {
        labels: data.current.hourlyData.map(h => `${h.hour}:00`),
        datasets: [
          {
            label: 'Số đơn hàng',
            data: data.current.hourlyData.map(h => h.orders),
            backgroundColor: '#9A3412',
          },
        ],
      },
      categoryChart: {
        labels: data.current.categories.map(c => c.name),
        datasets: [
          {
            label: 'Doanh thu (VNĐ)',
            data: data.current.categories.map(c => c.revenue),
            backgroundColor: '#15803D',
          },
        ],
      }
    };
  }, [data]);

  const handleReset = () => {
    setDateRange(undefined);
    setCategories([]);
    setPaymentMethods([]);
    setMinAmount(undefined);
    setMaxAmount(undefined);
  };

  const handleSeedDemo = async () => {
    const res = await reseedTestDatabase();
    toast.success(`Đã đồng bộ ${res.invoices} hóa đơn mẫu thành công!`);
  };

  const exportColumns: ExportColumn[] = [
    { key: 'date', label: 'Ngày', align: 'center' },
    { key: 'orders', label: 'Số đơn hàng', align: 'right' },
    { key: 'revenue', label: 'Doanh thu (VNĐ)', align: 'right', format: (v) => `${Number(v || 0).toLocaleString('vi-VN')} ₫` },
    { key: 'avgOrder', label: 'Trung bình/đơn (VNĐ)', align: 'right', format: (v) => `${Number(v || 0).toLocaleString('vi-VN')} ₫` },
  ];

  const exportRows = useMemo(() => {
    if (!data) return [];
    return data.current.dailyData.map((d) => ({
      date: d.date,
      orders: d.orders,
      revenue: d.revenue,
      avgOrder: d.orders > 0 ? Math.round(d.revenue / d.orders) : 0,
    }));
  }, [data]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#9A3412]"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Có lỗi xảy ra</h3>
          <p className="text-gray-600 mb-4">{error}</p>
          <Button onClick={refresh} variant="outline">
            <RefreshCw className="h-4 w-4 mr-2" />
            Thử lại
          </Button>
        </div>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">Báo Cáo Bán Hàng</h1>
          <p className="text-sm text-stone-600 dark:text-slate-400">Phân tích chi tiết doanh số và xu hướng bán hàng</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_SHOW_DEV_SEED === 'true' && (
            <Button variant="outline" size="sm" onClick={handleSeedDemo} className="border-indigo-200 text-indigo-700 hover:bg-indigo-50">
              <Database className="h-4 w-4 mr-2" />
              Đồng bộ DB Mẫu (Test)
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Làm mới
          </Button>
          <ExportDropdownButton
            data={exportRows}
            columns={exportColumns}
            filename="Bao_Cao_Doanh_So_Ban_Hang"
            title="BÁO CÁO DOANH SỐ BÁN HÀNG THEO NGÀY"
            subtitle={`Tổng doanh thu: ${data.current.revenue.toLocaleString('vi-VN')} ₫ | Tổng đơn: ${data.current.orders}`}
            summaryStats={[
              { label: 'Doanh thu kỳ này', value: `${data.current.revenue.toLocaleString('vi-VN')} ₫` },
              { label: 'Doanh thu kỳ trước', value: `${data.previous.revenue.toLocaleString('vi-VN')} ₫` },
              { label: 'Tăng trưởng doanh thu', value: `${data.comparison.revenueGrowth >= 0 ? '+' : ''}${data.comparison.revenueGrowth.toFixed(1)}%` },
            ]}
          />
        </div>
      </div>

      {/* Filters */}
      <ReportFiltersComponent
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        categories={categories}
        onCategoriesChange={setCategories}
        paymentMethods={paymentMethods}
        onPaymentMethodsChange={setPaymentMethods}
        minAmount={minAmount}
        onMinAmountChange={setMinAmount}
        maxAmount={maxAmount}
        onMaxAmountChange={setMaxAmount}
        onReset={handleReset}
      />

      {/* KPI Cards */}
      <ReportKPICards data={data} />

      {/* Charts and Analytics */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="overview">Tổng Quan</TabsTrigger>
          <TabsTrigger value="daily">Theo Ngày</TabsTrigger>
          <TabsTrigger value="hourly">Theo Giờ</TabsTrigger>
          <TabsTrigger value="categories">Danh Mục</TabsTrigger>
          <TabsTrigger value="payment">Thanh Toán</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Xu Hướng Doanh Thu &amp; Đơn Hàng</CardTitle>
                <CardDescription>Theo dõi doanh thu và số đơn hàng theo thời gian</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <Line 
                    data={chartData?.combinedChart || { labels: [], datasets: [] }} 
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      interaction: {
                        intersect: false,
                        mode: 'index',
                      },
                      scales: {
                        y: {
                          type: 'linear',
                          display: true,
                          position: 'left',
                          beginAtZero: true,
                          ticks: {
                            callback: function(value) {
                              return value.toLocaleString('vi-VN') + ' ₫';
                            }
                          }
                        },
                        y1: {
                          type: 'linear',
                          display: true,
                          position: 'right',
                          beginAtZero: true,
                          grid: {
                            drawOnChartArea: false,
                          },
                        },
                      }
                    }} 
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Thống Kê So Sánh</CardTitle>
                <CardDescription>So sánh hiệu suất với kỳ trước</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4 num-tabular">
                  <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="font-bold text-[#9A3412] dark:text-amber-300">Doanh Thu</h4>
                      <Badge variant={data.comparison.isRevenuePositive ? "default" : "destructive"} className="text-xs">
                        {data.comparison.revenueGrowth >= 0 ? '+' : ''}{data.comparison.revenueGrowth.toFixed(1)}%
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-stone-500">Kỳ này</p>
                        <p className="font-extrabold text-lg text-stone-900 dark:text-white">{data.current.revenue.toLocaleString('vi-VN')} ₫</p>
                      </div>
                      <div>
                        <p className="text-stone-500">Kỳ trước</p>
                        <p className="font-bold text-lg text-stone-700 dark:text-slate-300">{data.previous.revenue.toLocaleString('vi-VN')} ₫</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="font-bold text-[#15803D] dark:text-emerald-300">Đơn Hàng</h4>
                      <Badge variant={data.comparison.isOrdersPositive ? "default" : "destructive"} className="text-xs">
                        {data.comparison.ordersGrowth >= 0 ? '+' : ''}{data.comparison.ordersGrowth.toFixed(1)}%
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-stone-500">Kỳ này</p>
                        <p className="font-extrabold text-lg text-stone-900 dark:text-white">{data.current.orders.toLocaleString('vi-VN')}</p>
                      </div>
                      <div>
                        <p className="text-stone-500">Kỳ trước</p>
                        <p className="font-bold text-lg text-stone-700 dark:text-slate-300">{data.previous.orders.toLocaleString('vi-VN')}</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-stone-100/80 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="font-bold text-stone-800 dark:text-slate-200">Giá Trị TB/Đơn</h4>
                      <Badge variant={data.comparison.isAverageOrderValuePositive ? "default" : "destructive"} className="text-xs">
                        {data.comparison.averageOrderValueGrowth >= 0 ? '+' : ''}{data.comparison.averageOrderValueGrowth.toFixed(1)}%
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-stone-500">Kỳ này</p>
                        <p className="font-extrabold text-lg text-stone-900 dark:text-white">{Math.round(data.current.averageOrderValue).toLocaleString('vi-VN')} ₫</p>
                      </div>
                      <div>
                        <p className="text-stone-500">Kỳ trước</p>
                        <p className="font-bold text-lg text-stone-700 dark:text-slate-300">{Math.round(data.previous.averageOrderValue).toLocaleString('vi-VN')} ₫</p>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="daily" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Xu Hướng Doanh Thu Hàng Ngày</CardTitle>
                <CardDescription>Theo dõi doanh thu từng ngày trong khoảng thời gian đã chọn</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <Line 
                    data={chartData?.revenueChart || { labels: [], datasets: [] }} 
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      scales: {
                        y: {
                          beginAtZero: true
                        }
                      }
                    }} 
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Xu Hướng Đơn Hàng Hàng Ngày</CardTitle>
                <CardDescription>Theo dõi số lượng đơn hàng từng ngày</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <Line 
                    data={chartData?.ordersChart || { labels: [], datasets: [] }} 
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      scales: {
                        y: {
                          beginAtZero: true
                        }
                      }
                    }} 
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
            <CardHeader>
              <CardTitle className="text-stone-900 dark:text-white">Chi Tiết Theo Ngày</CardTitle>
              <CardDescription>Bảng dữ liệu chi tiết từng ngày</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full num-tabular">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-2.5">Ngày</th>
                      <th className="text-right p-2.5">Doanh Thu</th>
                      <th className="text-right p-2.5">Số Đơn Hàng</th>
                      <th className="text-right p-2.5">Giá Trị TB/Đơn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.current.dailyData.map((day, index) => (
                      <tr key={index} className="border-b hover:bg-stone-50 dark:hover:bg-slate-800/60">
                        <td className="p-2.5 font-medium">{day.date}</td>
                        <td className="p-2.5 text-right font-bold text-[#9A3412] dark:text-amber-400">
                          {day.revenue.toLocaleString('vi-VN')} ₫
                        </td>
                        <td className="p-2.5 text-right">{day.orders}</td>
                        <td className="p-2.5 text-right text-stone-600 dark:text-slate-400">
                          {day.orders > 0 ? Math.round(day.revenue / day.orders).toLocaleString('vi-VN') : 0} ₫
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="hourly" className="space-y-4">
          <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
            <CardHeader>
              <CardTitle className="text-stone-900 dark:text-white">Phân Bố Đơn Hàng Theo Giờ</CardTitle>
              <CardDescription>Xem giờ nào có nhiều khách hàng nhất</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-80">
                <Bar 
                  data={chartData?.hourlyChart || { labels: [], datasets: [] }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                      y: {
                        beginAtZero: true
                      }
                    }
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="categories" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Doanh Thu Theo Danh Mục</CardTitle>
                <CardDescription>Phân tích doanh thu theo từng danh mục sản phẩm</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  <Bar 
                    data={chartData?.categoryChart || { labels: [], datasets: [] }}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                    }}
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Chi Tiết Danh Mục</CardTitle>
                <CardDescription>Thông tin chi tiết từng danh mục</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3 max-h-80 overflow-y-auto num-tabular">
                  {data.current.categories.map((category, index) => (
                    <div key={index} className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/80 dark:border-slate-700">
                      <div className="flex-1">
                        <p className="font-semibold text-stone-900 dark:text-white">{category.name}</p>
                        <div className="w-full bg-stone-200 dark:bg-slate-700 rounded-full h-2 mt-2">
                          <div 
                            className="bg-[#9A3412] h-2 rounded-full transition-all duration-500 ease-out" 
                            style={{ width: `${Math.min(100, category.percentage)}%` }}
                          ></div>
                        </div>
                      </div>
                      <div className="text-right ml-4">
                        <p className="font-bold text-stone-900 dark:text-white">{category.revenue.toLocaleString('vi-VN')} ₫</p>
                        <p className="text-xs text-stone-500">{category.orders} lượt món</p>
                        <Badge variant="outline" className="border-amber-300 text-[#9A3412] dark:text-amber-300 mt-0.5">
                          {category.percentage.toFixed(1)}%
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="payment" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Phương Thức Thanh Toán</CardTitle>
                <CardDescription>Thống kê các hình thức thanh toán</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3 num-tabular">
                  {data.current.paymentMethods.map((method, index) => (
                    <div key={index} className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/80 dark:border-slate-700">
                      <div>
                        <p className="font-semibold text-stone-900 dark:text-white">{method.method}</p>
                        <div className="w-32 bg-stone-200 dark:bg-slate-700 rounded-full h-2 mt-1.5">
                          <div 
                            className="bg-[#15803D] h-2 rounded-full" 
                            style={{ width: `${method.percentage}%` }}
                          ></div>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-stone-900 dark:text-white">{method.count} đơn</p>
                        <p className="text-xs text-stone-500">{method.revenue.toLocaleString('vi-VN')} ₫</p>
                        <Badge variant="outline" className="border-emerald-300 text-[#15803D] dark:text-emerald-300 mt-0.5">
                          {method.percentage.toFixed(1)}%
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="border border-stone-200 dark:border-slate-800 shadow-2xs">
              <CardHeader>
                <CardTitle className="text-stone-900 dark:text-white">Tổng Quan Thanh Toán</CardTitle>
                <CardDescription>Phân tích hiệu quả từng phương thức</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4 num-tabular">
                  {data.current.paymentMethods.map((method, index) => (
                    <div key={index} className="p-4 border border-stone-200 dark:border-slate-700 rounded-xl">
                      <div className="flex justify-between items-center mb-2">
                        <h4 className="font-semibold text-stone-900 dark:text-white">{method.method}</h4>
                        <Badge variant="outline">{method.count} đơn</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <p className="text-stone-500">Tổng doanh thu</p>
                          <p className="font-bold text-stone-900 dark:text-white">{method.revenue.toLocaleString('vi-VN')} ₫</p>
                        </div>
                        <div>
                          <p className="text-stone-500">Trung bình/đơn</p>
                          <p className="font-bold text-stone-900 dark:text-white">{Math.round(method.revenue / Math.max(1, method.count)).toLocaleString('vi-VN')} ₫</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default SalesReport;
