import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Package, TrendingUp, TrendingDown, AlertTriangle } from 'lucide-react';
import type { MaterialInventoryStats as MaterialInventoryStatItem } from '../hooks/useMaterialInventory';
import { formatNumber } from '../utils/formatters';

interface MaterialInventoryStatsProps {
  stats: MaterialInventoryStatItem[];
  loading: boolean;
}

export const MaterialInventoryStats: React.FC<MaterialInventoryStatsProps> = ({ stats, loading }) => {
  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Đang tải...</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-8 bg-gray-200 animate-pulse rounded"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const totalMaterials = stats.length;
  const inStockSkus = stats.filter(item => item['Số lượng tồn'] > 0).length;
  const totalGiaTri = stats.reduce((sum, item) => sum + item['Giá trị tồn'], 0);

  // Đợt 3 (3.3): Cảnh báo "Sắp hết" đúng chuẩn (ton > 0 && ton <= canhBao) & không cộng dồn khác đơn vị (Kg + Lít + Gói)
  const outOfStockMaterials = stats.filter(item =>
    item.isOutOfStock !== undefined ? item.isOutOfStock : item['Số lượng tồn'] <= 0
  );
  const lowStockMaterials = stats.filter(item => {
    if (item.isLowStock !== undefined) return item.isLowStock;
    const threshold = Number(item['Số lượng cảnh báo']) || 0;
    return item['Số lượng tồn'] > 0 && threshold > 0 && item['Số lượng tồn'] <= threshold;
  });

  return (
    <div className="space-y-6">
      {/* Thống kê tổng quan */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Tổng mã NVL</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatNumber(totalMaterials)}</div>
            <p className="text-xs text-muted-foreground">
              {formatNumber(inStockSkus)} mã đang còn tồn kho
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Sắp hết hàng</CardTitle>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">
              {formatNumber(lowStockMaterials.length)}
            </div>
            <p className="text-xs text-muted-foreground">
              Mã NVL có tồn &gt; 0 và ≤ định mức cảnh báo
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Đã hết hàng</CardTitle>
            <TrendingDown className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {formatNumber(outOfStockMaterials.length)}
            </div>
            <p className="text-xs text-muted-foreground">
              Mã NVL có tồn kho = 0 cần nhập bổ sung
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Tổng giá trị tồn</CardTitle>
            <TrendingUp className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {formatNumber(totalGiaTri)} đ
            </div>
            <p className="text-xs text-muted-foreground">
              Quy đổi thống nhất theo VNĐ (không cộng gộp khác đơn vị)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Cảnh báo tồn kho */}
      {(lowStockMaterials.length > 0 || outOfStockMaterials.length > 0) && (
        <Card className="border-orange-200 bg-orange-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-orange-800">
              <AlertTriangle className="h-5 w-5" />
              Cảnh báo tồn kho
            </CardTitle>
            <CardDescription className="text-orange-700">
              Có {outOfStockMaterials.length} NVL hết hàng và {lowStockMaterials.length} NVL sắp hết
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {outOfStockMaterials.length > 0 && (
                <div>
                  <h4 className="font-medium text-red-700 mb-2">Hết hàng:</h4>
                  <div className="flex flex-wrap gap-2">
                    {outOfStockMaterials.map((item) => (
                      <Badge key={item.IDNguyenLieu} variant="destructive">
                        {item['Tên nguyên liệu']}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              
              {lowStockMaterials.length > 0 && (
                <div>
                  <h4 className="font-medium text-orange-700 mb-2">Sắp hết hàng:</h4>
                  <div className="flex flex-wrap gap-2">
                    {lowStockMaterials.map((item) => (
                      <Badge key={item.IDNguyenLieu} variant="secondary" className="bg-orange-100 text-orange-800">
                        {item['Tên nguyên liệu']} ({item['Số lượng tồn']} {item['Đơn vị tính']})
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Bảng thống kê chi tiết */}
      <Card>
        <CardHeader>
          <CardTitle>Thống kê chi tiết tồn kho</CardTitle>
          <CardDescription>
            Số lượng nhập, bán và tồn của từng nguyên vật liệu
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2 font-medium">Tên NVL</th>
                  <th className="text-right p-2 font-medium">Nhập</th>
                  <th className="text-right p-2 font-medium">Bán</th>
                  <th className="text-right p-2 font-medium">Tồn</th>
                  <th className="text-right p-2 font-medium">Giá trị tồn</th>
                  <th className="text-center p-2 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((item) => {
                  const isOutOfStock =
                    item.isOutOfStock !== undefined ? item.isOutOfStock : item['Số lượng tồn'] <= 0;
                  const threshold = Number(item['Số lượng cảnh báo']) || 0;
                  const isLowStock =
                    item.isLowStock !== undefined
                      ? item.isLowStock
                      : item['Số lượng tồn'] > 0 && threshold > 0 && item['Số lượng tồn'] <= threshold;
                  
                  return (
                    <tr key={item.IDNguyenLieu} className="border-b hover:bg-gray-50">
                      <td className="p-2 font-medium">{item['Tên nguyên liệu']}</td>
                      <td className="p-2 text-right text-green-600">
                        {formatNumber(item['Số lượng nhập'])} {item['Đơn vị tính']}
                      </td>
                      <td className="p-2 text-right text-red-600">
                        {formatNumber(item['Số lượng bán'])} {item['Đơn vị tính']}
                      </td>
                      <td className="p-2 text-right font-medium">
                        {formatNumber(item['Số lượng tồn'])} {item['Đơn vị tính']}
                      </td>
                      <td className="p-2 text-right">
                        {formatNumber(item['Giá trị tồn'])} VNĐ
                      </td>
                      <td className="p-2 text-center">
                        {isOutOfStock ? (
                          <Badge variant="destructive">Hết hàng</Badge>
                        ) : isLowStock ? (
                          <Badge variant="secondary" className="bg-orange-100 text-orange-800">
                            Sắp hết
                          </Badge>
                        ) : (
                          <Badge variant="default" className="bg-green-100 text-green-800">
                            Đủ hàng
                          </Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}; 