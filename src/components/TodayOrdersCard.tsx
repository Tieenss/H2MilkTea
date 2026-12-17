'use client';

import { useTodayOrdersContext } from '@/context/TodayOrdersContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import authUtils from '@/utils/authUtils';

export const TodayOrdersCard = () => {
  const { todayOrdersCount, todayRevenue, loading } = useTodayOrdersContext();
  const userRole = String((authUtils.getUserData() as Record<string, unknown> | null)?.['Phân quyền'] || '');
  const canViewRevenue = userRole === 'Admin' || userRole === 'Quản lý';

  return (
    <Link href="/orders">
      <Card className="hover:shadow-md transition-shadow cursor-pointer h-full">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Đơn hàng hôm nay</CardTitle>
          <ShoppingCart className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold num-tabular">
            {loading ? (
              <div className="animate-pulse bg-gray-200 h-8 w-16 rounded"></div>
            ) : (
              todayOrdersCount
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {canViewRevenue && !loading
              ? `Doanh thu hôm nay: ${Math.round(todayRevenue).toLocaleString('vi-VN')} ₫`
              : 'Tổng số đơn hàng trong ngày'}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}; 