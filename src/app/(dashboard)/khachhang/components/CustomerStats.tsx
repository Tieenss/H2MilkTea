// components/CustomerStats.tsx
'use client';

import { Users, UserPlus, Crown, Diamond, Activity, Gift, TrendingUp, DollarSign } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, formatPoints } from '../utils/customerFormatters';
import type { CustomerStats } from '../types/customer';

interface CustomerStatsProps {
  stats: CustomerStats;
}

export const CustomerStatsComponent: React.FC<CustomerStatsProps> = ({ stats }) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Tổng khách hàng</CardTitle>
          <Users className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold truncate num-tabular" title={String(stats.totalCustomers)}>
            {stats.totalCustomers.toLocaleString('vi-VN')}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Khách hàng trong hệ thống
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Khách mới tháng này</CardTitle>
          <UserPlus className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold text-green-600 truncate num-tabular" title={String(stats.newCustomersThisMonth)}>
            {stats.newCustomersThisMonth.toLocaleString('vi-VN')}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Khách hàng mới trong tháng
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Khách VIP</CardTitle>
          <Crown className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold text-blue-600 truncate num-tabular" title={String(stats.vipCustomers)}>
            {stats.vipCustomers.toLocaleString('vi-VN')}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Khách hàng VIP
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Khách kim cương</CardTitle>
          <Diamond className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold text-purple-600 truncate num-tabular" title={String(stats.diamondCustomers)}>
            {stats.diamondCustomers.toLocaleString('vi-VN')}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Khách hàng kim cương
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Đang hoạt động</CardTitle>
          <Activity className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold text-emerald-600 truncate num-tabular" title={String(stats.activeCustomers)}>
            {stats.activeCustomers.toLocaleString('vi-VN')}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Khách hàng hoạt động
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Tổng điểm tích lũy</CardTitle>
          <Gift className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold text-orange-600 truncate num-tabular" title={formatPoints(stats.totalLoyaltyPoints)}>
            {formatPoints(stats.totalLoyaltyPoints)}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Điểm tích lũy toàn hệ thống
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Tổng chi tiêu</CardTitle>
          <DollarSign className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold text-indigo-600 truncate num-tabular" title={formatCurrency(stats.totalSpending)}>
            {formatCurrency(stats.totalSpending)}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Tổng doanh thu từ khách hàng
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 gap-2">
          <CardTitle className="text-sm font-medium truncate">Chi tiêu TB</CardTitle>
          <TrendingUp className="h-4 w-4 text-muted-foreground shrink-0" />
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="text-lg sm:text-xl 2xl:text-2xl font-bold text-teal-600 truncate num-tabular" title={formatCurrency(stats.averageSpending)}>
            {formatCurrency(stats.averageSpending)}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Chi tiêu trung bình/khách
          </p>
        </CardContent>
      </Card>
    </div>
  );
};