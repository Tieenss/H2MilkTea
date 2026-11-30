'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  BookOpen, 
  Search, 
  ChevronRight, 
  Home,
  Monitor,
  ShoppingCart,
  Users,
  Coffee,
  BarChart3,
  Settings,
  Keyboard,
  Smartphone,
  AlertTriangle,
  Phone,
  Download,
  ExternalLink,
  Check,
  Info,
  Lightbulb,
  Star,
  Gift,
  Bot,
  X,
  Printer,
  ShieldCheck,
  Bell,
  Calculator,
  ArrowRight,
  Zap,
  Database,
  Layers
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

interface Section {
  id: string;
  title: string;
  icon: React.ElementType;
  content: React.ReactNode;
  color: string;
}

const SECTION_KEYWORDS: Record<string, string[]> = {
  introduction: ['tổng quan', 'giới thiệu', 'h2 milktea', 'hệ thống', 'pos', 'erp'],
  login: ['đăng nhập', 'tài khoản', 'mật khẩu', 'dashboard', 'trình duyệt', 'otp'],
  pos: ['pos', 'bán hàng', 'chọn bàn', 'giỏ hàng', 'thanh toán', 'ưu đãi', 'f2', 'f4', 'lưới', 'danh sách', 'grid', 'list'],
  'erp-bom-cogs': ['bom', 'công thức', 'định lượng', 'giá vốn', 'cogs', 'lợi nhuận', 'chấm đỏ', 'nguyên liệu', 'thứ tự nhập'],
  'print-bridge-1click': ['trạm in', 'máy in', 'in từ xa', '1-click', 'bat', '18181', 'tem ly', 'k80', 'usb'],
  'diagnostics-notifications': ['thông báo', 'tinh tinh', 'chẩn đoán', 'máy tính', 'desktop', 'tài khoản mới', 'sức khỏe'],
  'admin-defense-guard': ['bảo vệ đồ án', '2026', 'mã pin', 'bật tắt bếp', 'kds', 'sepay', 'webhook', 'khôi phục mẫu'],
  orders: ['đơn hàng', 'hóa đơn', 'in hóa đơn', 'chờ xác nhận', 'đã thanh toán', 'hủy đơn'],
  customers: ['khách hàng', 'thành viên', 'vip', 'kim cương', 'tích điểm', 'giảm giá', 'thêm nhanh'],
  menu: ['menu', 'sản phẩm', 'món mới', 'đơn giá', 'đồ uống', 'trà sữa'],
  reports: ['báo cáo', 'thống kê', 'doanh thu', 'biểu đồ', 'xuất excel'],
  settings: ['cài đặt', 'máy in', 'vat', 'k80', 'k57', 'mẫu in', 'cấu hình'],
  shortcuts: ['phím tắt', 'shortcut', 'hotkey', 'f1', 'f2', 'f3', 'f4', 'f5', 'esc'],
  mobile: ['di động', 'mobile', 'qr', 'quét mã', 'điện thoại', 'responsive'],
  troubleshooting: ['lỗi', 'xử lý lỗi', 'mất mạng', 'offline', 'không in được', 'xung đột'],
  support: ['hỗ trợ', 'kỹ thuật', 'hotline', 'email', 'liên hệ', 'faq'],
  'ai-assistant': ['trợ lý ai', 'ai', 'chatbot', 'giọng nói', 'microphone', 'rag', 'gọi món'],
};

function normalizeGuideText(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function UserGuidePage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSection, setActiveSection] = useState('introduction');
  const isProgrammaticScrollRef = useRef(false);
  const scrollLockTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Scroll to section khi bấm vào mục lục
  const scrollToSection = (sectionId: string) => {
    setActiveSection(sectionId);
    isProgrammaticScrollRef.current = true;
    if (scrollLockTimeoutRef.current) {
      clearTimeout(scrollLockTimeoutRef.current);
    }
    scrollLockTimeoutRef.current = setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 650);

    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const sections: Section[] = [
    {
      id: 'introduction',
      title: 'Giới thiệu chung',
      icon: Home,
      color: 'bg-blue-500',
      content: (
        <div className="space-y-6">
          <div className="text-center py-8">
            <div className="w-24 h-24 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center mx-auto mb-6">
              <Monitor className="w-12 h-12 text-white" />
            </div>
            <h1 className="text-4xl font-bold text-gray-800 mb-4">H2 MilkTea System</h1>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              Hệ thống quản lý bán hàng toàn diện dành cho nhà hàng, quán cafe và các cửa hàng F&B
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <Card className="border-l-4 border-l-blue-500">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Monitor className="w-5 h-5 text-blue-500" />
                  POS Bán hàng
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-600">Giao diện bán hàng trực quan, nhanh chóng với đầy đủ tính năng</p>
              </CardContent>
            </Card>

            <Card className="border-l-4 border-l-green-500">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-green-500" />
                  Quản lý khách hàng
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-600">Hệ thống khách hàng thân thiết với ưu đãi tự động</p>
              </CardContent>
            </Card>

            <Card className="border-l-4 border-l-purple-500">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-purple-500" />
                  Báo cáo thống kê
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-600">Phân tích doanh thu và hiệu quả kinh doanh chi tiết</p>
              </CardContent>
            </Card>
          </div>

          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-6 rounded-lg border border-blue-200">
            <h3 className="text-lg font-semibold text-blue-800 mb-3 flex items-center gap-2">
              <Star className="w-5 h-5" />
              Tính năng nổi bật
            </h3>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span className="text-blue-700">Giao diện responsive trên mọi thiết bị</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span className="text-blue-700">Tích hợp đầy đủ phương thức thanh toán</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span className="text-blue-700">Quản lý kho và nguyên liệu thông minh</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span className="text-blue-700">Báo cáo và thống kê realtime</span>
              </div>
            </div>
          </div>
        </div>
      )
    },
    {
      id: 'login',
      title: 'Đăng nhập hệ thống',
      icon: Monitor,
      color: 'bg-green-500',
      content: (
        <div className="space-y-6">
          <div className="bg-green-50 p-6 rounded-lg border border-green-200">
            <h3 className="text-lg font-semibold text-green-800 mb-4">Các bước đăng nhập</h3>
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 bg-green-500 text-white rounded-full flex items-center justify-center text-sm font-semibold">1</span>
                <div>
                  <h4 className="font-medium text-green-800">Truy cập trang đăng nhập</h4>
                  <p className="text-green-700 text-sm">Mở trình duyệt và truy cập địa chỉ hệ thống</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 bg-green-500 text-white rounded-full flex items-center justify-center text-sm font-semibold">2</span>
                <div>
                  <h4 className="font-medium text-green-800">Nhập thông tin đăng nhập</h4>
                  <p className="text-green-700 text-sm">Tên đăng nhập và mật khẩu được cấp</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 bg-green-500 text-white rounded-full flex items-center justify-center text-sm font-semibold">3</span>
                <div>
                  <h4 className="font-medium text-green-800">Truy cập Dashboard</h4>
                  <p className="text-green-700 text-sm">Vào trang chính với các ứng dụng</p>
                </div>
              </div>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>💡 Lưu ý quan trọng</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p>• Đảm bảo kết nối internet ổn định</p>
              <p>• Sử dụng trình duyệt web hiện đại (Chrome, Firefox, Edge)</p>
              <p>• Liên hệ Admin nếu quên mật khẩu</p>
            </CardContent>
          </Card>
        </div>
      )
    },
    {
      id: 'pos',
      title: 'POS Bán hàng',
      icon: Monitor,
      color: 'bg-orange-500',
      content: (
        <div className="space-y-6">
          <div className="bg-orange-50 p-6 rounded-lg border border-orange-200">
            <h3 className="text-lg font-semibold text-orange-800 mb-4 flex items-center gap-2">
              <Monitor className="w-5 h-5" />
              Giao diện POS
            </h3>
            <div className="grid md:grid-cols-3 gap-4">
              <div className="bg-white p-4 rounded border border-orange-200">
                <h4 className="font-medium text-orange-800">Khu vực sản phẩm</h4>
                <p className="text-orange-700 text-sm">Danh sách menu và tìm kiếm</p>
              </div>
              <div className="bg-white p-4 rounded border border-orange-200">
                <h4 className="font-medium text-orange-800">Giỏ hàng</h4>
                <p className="text-orange-700 text-sm">Các món đã chọn và tổng tiền</p>
              </div>
              <div className="bg-white p-4 rounded border border-orange-200">
                <h4 className="font-medium text-orange-800">Thanh công cụ</h4>
                <p className="text-orange-700 text-sm">Chọn bàn, lọc, tìm kiếm</p>
              </div>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5" />
                Quy trình bán hàng
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded">
                <span className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center font-semibold">1</span>
                <div>
                  <h4 className="font-medium">Chọn bàn</h4>
                  <p className="text-sm text-gray-600">Nhấn "Chọn bàn" hoặc F2</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded">
                <span className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center font-semibold">2</span>
                <div>
                  <h4 className="font-medium">Chọn sản phẩm</h4>
                  <p className="text-sm text-gray-600">Nhấn vào món để thêm vào giỏ</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded">
                <span className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center font-semibold">3</span>
                <div>
                  <h4 className="font-medium">Chọn khách hàng</h4>
                  <p className="text-sm text-gray-600">Tùy chọn - để nhận ưu đãi</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded">
                <span className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center font-semibold">4</span>
                <div>
                  <h4 className="font-medium">Thanh toán</h4>
                  <p className="text-sm text-gray-600">Nhấn "Thanh toán" hoặc F4</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="bg-green-50 p-6 rounded-lg border border-green-200">
            <h3 className="text-lg font-semibold text-green-800 mb-3 flex items-center gap-2">
              <Gift className="w-5 h-5" />
              Hệ thống ưu đãi khách hàng
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-white rounded border">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">Khách thường</Badge>
                  <span>Không ưu đãi</span>
                </div>
                <span className="text-gray-500">0%</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-white rounded border">
                <div className="flex items-center gap-2">
                  <Badge className="bg-yellow-500">Khách VIP</Badge>
                  <span>Giảm giá tự động</span>
                </div>
                <span className="text-yellow-600 font-semibold">10%</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-white rounded border">
                <div className="flex items-center gap-2">
                  <Badge className="bg-purple-500">Khách kim cương</Badge>
                  <span>Giảm giá tự động</span>
                </div>
                <span className="text-purple-600 font-semibold">20%</span>
              </div>
            </div>
          </div>
        </div>
      )
    },
    {
      id: 'orders',
      title: 'Quản lý đơn hàng',
      icon: ShoppingCart,
      color: 'bg-blue-500',
      content: (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5" />
                Các thao tác với đơn hàng
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div className="flex items-center gap-3 p-3 border rounded">
                  <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center">
                    <span className="text-white">👁️</span>
                  </div>
                  <div>
                    <h4 className="font-medium">Xem chi tiết</h4>
                    <p className="text-sm text-gray-600">Thông tin đầy đủ đơn hàng</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 border rounded">
                  <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center">
                    <span className="text-white">🖨️</span>
                  </div>
                  <div>
                    <h4 className="font-medium">In hóa đơn</h4>
                    <p className="text-sm text-gray-600">In lại hóa đơn cho khách</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 border rounded">
                  <div className="w-8 h-8 bg-yellow-500 rounded-full flex items-center justify-center">
                    <span className="text-white">✅</span>
                  </div>
                  <div>
                    <h4 className="font-medium">Xác nhận thanh toán</h4>
                    <p className="text-sm text-gray-600">Đối với đơn chờ xác nhận</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 border rounded">
                  <div className="w-8 h-8 bg-red-500 rounded-full flex items-center justify-center">
                    <span className="text-white">❌</span>
                  </div>
                  <div>
                    <h4 className="font-medium">Hủy đơn</h4>
                    <p className="text-sm text-gray-600">Chỉ Admin/Manager</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="bg-yellow-50 p-6 rounded-lg border border-yellow-200">
            <h3 className="text-lg font-semibold text-yellow-800 mb-4">Trạng thái đơn hàng</h3>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Badge className="bg-yellow-500">🔄 Chờ xác nhận</Badge>
                <span>Đơn vừa tạo, chờ xử lý</span>
              </div>
              <div className="flex items-center gap-3">
                <Badge className="bg-green-500">✅ Đã thanh toán</Badge>
                <span>Hoàn tất giao dịch thành công</span>
              </div>
              <div className="flex items-center gap-3">
                <Badge className="bg-red-500">❌ Đã hủy</Badge>
                <span>Đơn hàng bị hủy bỏ</span>
              </div>
            </div>
          </div>
        </div>
      )
    },
    {
      id: 'customers',
      title: 'Quản lý khách hàng',
      icon: Users,
      color: 'bg-purple-500',
      content: (
        <div className="space-y-6">
          <div className="bg-purple-50 p-6 rounded-lg border border-purple-200">
            <h3 className="text-lg font-semibold text-purple-800 mb-4">Phân loại khách hàng</h3>
            <div className="grid md:grid-cols-3 gap-4">
              <Card className="border-l-4 border-l-gray-400">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Badge variant="secondary">Khách thường</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-gray-600">Không có ưu đãi đặc biệt</p>
                  <p className="font-semibold text-gray-700">0% giảm giá</p>
                </CardContent>
              </Card>

              <Card className="border-l-4 border-l-yellow-400">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Badge className="bg-yellow-500">Khách VIP</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-gray-600">Ưu đãi tự động mỗi đơn hàng</p>
                  <p className="font-semibold text-yellow-600">10% giảm giá</p>
                </CardContent>
              </Card>

              <Card className="border-l-4 border-l-purple-400">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Badge className="bg-purple-500">Khách kim cương</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-gray-600">Ưu đãi cao nhất hệ thống</p>
                  <p className="font-semibold text-purple-600">20% giảm giá</p>
                </CardContent>
              </Card>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>💰 Hệ thống điểm tích lũy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-green-50 p-4 rounded border border-green-200">
                <h4 className="font-medium text-green-800 mb-2">Quy tắc tích điểm</h4>
                <div className="space-y-2">
                  <p className="text-green-700">• 1.000 VNĐ = 1 điểm tích lũy</p>
                  <p className="text-green-700">• Điểm được cộng tự động sau mỗi giao dịch</p>
                  <p className="text-green-700">• Theo dõi lịch sử mua hàng chi tiết</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>📋 Quản lý thông tin khách hàng</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Thêm khách hàng mới</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Cập nhật thông tin liên lạc</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Theo dõi điểm tích lũy</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Xem lịch sử mua hàng</span>
              </div>
            </CardContent>
          </Card>
        </div>
      )
    },
    {
      id: 'menu',
      title: 'Menu & Sản phẩm',
      icon: Coffee,
      color: 'bg-brown-500',
      content: (
        <div className="space-y-6">
          <div className="bg-amber-50 p-6 rounded-lg border border-amber-200">
            <h3 className="text-lg font-semibold text-amber-800 mb-4">Quản lý sản phẩm</h3>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-500" />
                  <span>Thêm sản phẩm mới</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-500" />
                  <span>Chỉnh sửa thông tin</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-500" />
                  <span>Phân loại theo danh mục</span>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-500" />
                  <span>Cập nhật giá bán</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-500" />
                  <span>Quản lý hình ảnh</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-green-500" />
                  <span>Theo dõi tồn kho</span>
                </div>
              </div>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Coffee className="w-5 h-5" />
                Quản lý nguyên liệu
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 border rounded">
                  <h4 className="font-medium mb-2">📦 Danh sách nguyên liệu</h4>
                  <p className="text-sm text-gray-600">Quản lý tất cả nguyên liệu trong kho</p>
                </div>
                <div className="p-4 border rounded">
                  <h4 className="font-medium mb-2">⚖️ Đơn vị tính và quy đổi</h4>
                  <p className="text-sm text-gray-600">Thiết lập đơn vị và hệ số quy đổi</p>
                </div>
                <div className="p-4 border rounded">
                  <h4 className="font-medium mb-2">⚠️ Cảnh báo hết hàng</h4>
                  <p className="text-sm text-gray-600">Thông báo khi nguyên liệu sắp hết</p>
                </div>
                <div className="p-4 border rounded">
                  <h4 className="font-medium mb-2">🔧 Cấu hình định mức</h4>
                  <p className="text-sm text-gray-600">Định mức nguyên liệu cho từng sản phẩm</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )
    },
    {
      id: 'reports',
      title: 'Báo cáo & Thống kê',
      icon: BarChart3,
      color: 'bg-indigo-500',
      content: (
        <div className="space-y-6">
          <div className="bg-indigo-50 p-6 rounded-lg border border-indigo-200">
            <h3 className="text-lg font-semibold text-indigo-800 mb-4">Dashboard tổng quan</h3>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white p-4 rounded border border-indigo-200">
                <h4 className="font-medium text-indigo-800 mb-2">💰 Doanh thu</h4>
                <p className="text-indigo-700 text-sm">Theo dõi doanh thu theo ngày/tuần/tháng</p>
              </div>
              <div className="bg-white p-4 rounded border border-indigo-200">
                <h4 className="font-medium text-indigo-800 mb-2">📈 Biểu đồ xu hướng</h4>
                <p className="text-indigo-700 text-sm">Phân tích xu hướng kinh doanh</p>
              </div>
              <div className="bg-white p-4 rounded border border-indigo-200">
                <h4 className="font-medium text-indigo-800 mb-2">🏆 Top sản phẩm</h4>
                <p className="text-indigo-700 text-sm">Món bán chạy nhất</p>
              </div>
              <div className="bg-white p-4 rounded border border-indigo-200">
                <h4 className="font-medium text-indigo-800 mb-2">👥 Thống kê khách hàng</h4>
                <p className="text-indigo-700 text-sm">Phân tích hành vi khách hàng</p>
              </div>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>📊 Các loại báo cáo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-3 p-3 bg-blue-50 rounded">
                  <BarChart3 className="w-5 h-5 text-blue-500" />
                  <div>
                    <h4 className="font-medium">Báo cáo bán hàng</h4>
                    <p className="text-sm text-gray-600">Doanh thu, số đơn, giá trị trung bình</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-green-50 rounded">
                  <Coffee className="w-5 h-5 text-green-500" />
                  <div>
                    <h4 className="font-medium">Báo cáo món bán chạy</h4>
                    <p className="text-sm text-gray-600">Ranking và thống kê sản phẩm</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-purple-50 rounded">
                  <Users className="w-5 h-5 text-purple-500" />
                  <div>
                    <h4 className="font-medium">Báo cáo nhân viên</h4>
                    <p className="text-sm text-gray-600">Hiệu suất và KPI nhân viên</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="bg-green-50 p-6 rounded-lg border border-green-200">
            <h3 className="text-lg font-semibold text-green-800 mb-3">📄 Xuất báo cáo</h3>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-green-600" />
                <span className="text-green-700">Xuất file Excel để phân tích chi tiết</span>
              </div>
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-green-600" />
                <span className="text-green-700">In báo cáo giấy cho quản lý</span>
              </div>
            </div>
          </div>
        </div>
      )
    },
    {
      id: 'settings',
      title: 'Cài đặt hệ thống',
      icon: Settings,
      color: 'bg-gray-500',
      content: (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="w-5 h-5" />
                Cài đặt mẫu in
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span>Tùy chỉnh mẫu hóa đơn</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span>Thông tin công ty</span>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span>Khổ giấy và font chữ</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span>Cài đặt cho POS và Kitchen</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>👨‍💼 Quản lý nhân viên (Admin/Manager)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-blue-50 p-4 rounded border border-blue-200">
                <h4 className="font-medium text-blue-800 mb-2">Phân quyền hệ thống</h4>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-blue-700">Admin</span>
                    <Badge className="bg-red-500">Toàn quyền hệ thống</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-blue-700">Manager</span>
                    <Badge className="bg-yellow-500">Quản lý vận hành</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-blue-700">Nhân viên</span>
                    <Badge variant="secondary">Bán hàng cơ bản</Badge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>💾 Cài đặt data</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Sao lưu dữ liệu định kỳ</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Đồng bộ hóa giữa các thiết bị</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Dọn dẹp và tối ưu dữ liệu</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Kiểm tra tính toàn vẹn dữ liệu</span>
              </div>
            </CardContent>
          </Card>
        </div>
      )
    },
    {
      id: 'shortcuts',
      title: 'Phím tắt',
      icon: Keyboard,
      color: 'bg-teal-500',
      content: (
        <div className="space-y-6">
          <div className="bg-teal-50 p-6 rounded-lg border border-teal-200">
            <h3 className="text-lg font-semibold text-teal-800 mb-4 flex items-center gap-2">
              <Keyboard className="w-5 h-5" />
              Phím tắt hữu ích
            </h3>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-white rounded border">
                  <span className="font-mono font-medium">F1</span>
                  <span>Reset bộ lọc</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-white rounded border">
                  <span className="font-mono font-medium">F2</span>
                  <span>Mở danh sách bàn</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-white rounded border">
                  <span className="font-mono font-medium">F4</span>
                  <span>Thanh toán nhanh</span>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-white rounded border">
                  <span className="font-mono font-medium">F5</span>
                  <span>Đồng bộ dữ liệu</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-white rounded border">
                  <span className="font-mono font-medium">Esc</span>
                  <span>Xóa giỏ hàng</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-white rounded border">
                  <span className="font-mono font-medium">Ctrl+S</span>
                  <span>Lưu nhanh</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-blue-50 p-6 rounded-lg border border-blue-200">
            <h3 className="text-lg font-semibold text-blue-800 mb-3 flex items-center gap-2">
              <Lightbulb className="w-5 h-5" />
              Mẹo sử dụng hiệu quả
            </h3>
            <div className="space-y-2">
              <p className="text-blue-700">• Sử dụng phím tắt để tăng tốc độ làm việc</p>
              <p className="text-blue-700">• Thiết lập khách hàng thường xuyên để nhận ưu đãi</p>
              <p className="text-blue-700">• Kiểm tra báo cáo hàng ngày để theo dõi kinh doanh</p>
              <p className="text-blue-700">• Sao lưu dữ liệu định kỳ để đảm bảo an toàn</p>
            </div>
          </div>
        </div>
      )
    },
    {
      id: 'mobile',
      title: 'Hỗ trợ di động',
      icon: Smartphone,
      color: 'bg-pink-500',
      content: (
        <div className="space-y-6">
          <div className="bg-pink-50 p-6 rounded-lg border border-pink-200">
            <h3 className="text-lg font-semibold text-pink-800 mb-4 flex items-center gap-2">
              <Smartphone className="w-5 h-5" />
              Giao diện responsive
            </h3>
            <div className="grid md:grid-cols-3 gap-4">
              <Card className="border-l-4 border-l-pink-400">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">📱 Tablet</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-gray-600">Giao diện tối ưu cho màn hình cảm ứng</p>
                </CardContent>
              </Card>
              
              <Card className="border-l-4 border-l-pink-400">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">📲 Smartphone</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-gray-600">Bố cục thu gọn, dễ thao tác</p>
                </CardContent>
              </Card>
              
              <Card className="border-l-4 border-l-pink-400">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">💻 Desktop</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-gray-600">Giao diện đầy đủ tính năng</p>
                </CardContent>
              </Card>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>✨ Tính năng mobile</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Thao tác bằng cảm ứng trực quan</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Giao diện tìm kiếm mở rộng thân thiện</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Giỏ hàng thu gọn tiết kiệm không gian</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-green-500" />
                <span>Điều hướng nhanh chóng giữa các trang</span>
              </div>
            </CardContent>
          </Card>
        </div>
      )
    },
    {
      id: 'troubleshooting',
      title: 'Xử lý lỗi',
      icon: AlertTriangle,
      color: 'bg-red-500',
      content: (
        <div className="space-y-6">
          <div className="bg-red-50 p-6 rounded-lg border border-red-200">
            <h3 className="text-lg font-semibold text-red-800 mb-4 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              Các lỗi thường gặp
            </h3>
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-red-800">🔐 Lỗi đăng nhập</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Kiểm tra tên đăng nhập và mật khẩu</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Đảm bảo kết nối internet ổn định</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Liên hệ Admin để reset mật khẩu</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-red-800">💳 Lỗi thanh toán</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Kiểm tra số tiền khách trả {'>='} tổng tiền</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Đảm bảo đã chọn bàn</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Kiểm tra giỏ hàng không trống</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-red-800">🖨️ Lỗi in hóa đơn</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Kiểm tra máy in đã kết nối</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Vào Cài đặt mẫu in để cấu hình</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Thử in lại từ menu Đơn hàng</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-red-800">🔄 Lỗi đồng bộ dữ liệu</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Nhấn F5 để đồng bộ thủ công</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Kiểm tra kết nối mạng</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-sm">Tải lại trang nếu cần thiết</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )
    },
    {
      id: 'support',
      title: 'Hỗ trợ kỹ thuật',
      icon: Phone,
      color: 'bg-green-500',
      content: (
        <div className="space-y-6">
          <div className="bg-green-50 p-6 rounded-lg border border-green-200">
            <h3 className="text-lg font-semibold text-green-800 mb-4 flex items-center gap-2">
              <Phone className="w-5 h-5" />
              Thông tin liên hệ
            </h3>
            <div className="grid md:grid-cols-2 gap-4">
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center">
                      <Phone className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h4 className="font-medium">Hotline</h4>
                      <p className="text-green-600 font-semibold">0985561909</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center">
                      <span className="text-white text-sm">📧</span>
                    </div>
                    <div>
                      <h4 className="font-medium">Email</h4>
                      <p className="text-blue-600 font-semibold">tiengame2k5@maillo.io.vn</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="mt-4 p-4 bg-white rounded border border-green-200">
              <h4 className="font-medium text-green-800 mb-2">🕐 Thời gian hỗ trợ</h4>
              <p className="text-green-700">8:00 - 22:00 (Thứ 2 - Chủ nhật)</p>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>📚 Tài liệu bổ sung</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3 p-3 border rounded hover:bg-gray-50 cursor-pointer">
                <Info className="w-5 h-5 text-blue-500" />
                <div>
                  <h4 className="font-medium">FAQ - Câu hỏi thường gặp</h4>
                  <p className="text-sm text-gray-600">Giải đáp các thắc mắc phổ biến</p>
                </div>
                <ExternalLink className="w-4 h-4 text-gray-400 ml-auto" />
              </div>
              
              <div className="flex items-center gap-3 p-3 border rounded hover:bg-gray-50 cursor-pointer">
                <span className="text-red-500">🎥</span>
                <div>
                  <h4 className="font-medium">Video hướng dẫn</h4>
                  <p className="text-sm text-gray-600">Tutorial chi tiết từng tính năng</p>
                </div>
                <ExternalLink className="w-4 h-4 text-gray-400 ml-auto" />
              </div>
              
              <div className="flex items-center gap-3 p-3 border rounded hover:bg-gray-50 cursor-pointer">
                <span className="text-green-500">💬</span>
                <div>
                  <h4 className="font-medium">Chat support</h4>
                  <p className="text-sm text-gray-600">Hỗ trợ trực tuyến realtime</p>
                </div>
                <ExternalLink className="w-4 h-4 text-gray-400 ml-auto" />
              </div>
            </CardContent>
          </Card>

          <div className="text-center py-6 border-t">
            <p className="text-gray-600 mb-4">© 2024 H2 MilkTea System - All Rights Reserved</p>
            <p className="text-sm text-gray-500">
              Tài liệu này được cập nhật liên tục để phản ánh những thay đổi mới nhất của hệ thống
            </p>
          </div>
        </div>
      )
    },
    {
      id: 'ai-assistant',
      title: 'Trợ lý AI & Hybrid RAG',
      icon: Bot,
      color: 'bg-indigo-600',
      content: (
        <div className="space-y-6">
          <div className="bg-gradient-to-r from-indigo-50 via-purple-50 to-blue-50 p-6 rounded-xl border border-indigo-200">
            <h3 className="text-lg font-bold text-indigo-950 mb-2 flex items-center gap-2">
              <Bot className="w-5 h-5 text-indigo-600" />
              Hệ thống Trợ lý AI Kép (Thu ngân POS &amp; Khách quét QR)
            </h3>
            <p className="text-sm text-indigo-800 leading-relaxed">
              H2 MilkTea tích hợp kiến trúc <strong>In-App Hybrid RAG (4 nguồn tri thức nội bộ)</strong> giúp tư vấn thực đơn chuẩn giá 100%, nhận lệnh giọng nói tiếng Việt và thao tác trực tiếp lên giỏ hàng mà không bao giờ bịa giá (Zero-Hallucination).
            </p>

            {/* Sơ đồ minh họa Kiến trúc Hybrid RAG */}
            <div className="mt-5 p-4 bg-white rounded-xl border border-indigo-100 shadow-2xs">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 mb-3 text-center">
                📊 Sơ Đồ Minh Họa Luồng Xử Lý Lệnh AI (In-App Hybrid RAG Pipeline)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 items-center text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div className="font-bold text-slate-900">1. Giọng nói / Văn bản</div>
                  <div className="text-[11px] text-slate-500 mt-1">&ldquo;Thêm 2 trà sữa trân châu size L ít đá cho Bàn 3&rdquo;</div>
                </div>
                <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-center">
                  <div className="font-bold text-indigo-900">2. Intent &amp; Drink Parser</div>
                  <div className="text-[11px] text-indigo-700 mt-1">Tách món, Size M/L (+5k), % Đường/Đá &amp; Topping</div>
                </div>
                <div className="p-3 rounded-lg bg-purple-50 border border-purple-200 text-center">
                  <div className="font-bold text-purple-900">3. Hybrid RAG (Top-K)</div>
                  <div className="text-[11px] text-purple-700 mt-1">Đối chiếu DMHH, Công thức BOM, FAQ &amp; Sổ tay</div>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-center">
                  <div className="font-bold text-emerald-900">4. Thực thi An toàn</div>
                  <div className="text-[11px] text-emerald-700 mt-1">Đưa vào giỏ hàng POS/QR &amp; Ghi log kiểm toán</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <Card className="border-l-4 border-l-indigo-600">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">🖥️ Trợ lý AI Toàn Hệ Thống (Cho Nhân viên)</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-gray-700 space-y-2">
                <p>• Mở nút nổi ở góc phải màn hình bất kỳ trang nào.</p>
                <p>• Hỗ trợ nạp món vào bàn: <em>&ldquo;Bàn 02 thêm 3 hồng trà đào size L&rdquo;</em>.</p>
                <p>• Hỗ trợ gửi bếp, thanh toán, tra cứu công thức pha chế chuẩn và tạo bàn hàng loạt.</p>
              </CardContent>
            </Card>

            <Card className="border-l-4 border-l-orange-500">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">📱 Trợ lý AI Tư vấn Menu QR (Cho Khách hàng)</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-gray-700 space-y-2">
                <p>• Nút <strong>AI tư vấn</strong> trên màn hình điện thoại khi khách quét mã QR tại bàn.</p>
                <p>• Gợi ý món theo khẩu vị (ít ngọt, thanh mát, không cafein) kèm thẻ chọn nhanh Size, Đường, Đá, Topping.</p>
                <p>• Bấm 1 chạm để đưa tất cả món AI gợi ý vào giỏ và gửi thẳng xuống quầy POS.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      ),
    },
    {
      id: 'erp-bom-cogs',
      title: 'Định mức BOM & Giá vốn COGS',
      icon: Calculator,
      color: 'bg-rose-600',
      content: (
        <div className="space-y-6">
          <div className="bg-rose-50/80 p-6 rounded-xl border border-rose-200 space-y-4">
            <h3 className="text-lg font-bold text-rose-950 flex items-center gap-2">
              <Database className="w-5 h-5 text-rose-600" />
              Thứ tự 4 Bước Nhập Dữ Liệu Chuẩn ERP (Sau khi tạo quán mới / Reset DB)
            </h3>
            <p className="text-sm text-rose-800">
              Để hệ thống tự động trừ kho nguyên liệu và tính đúng Giá vốn hàng bán (COGS) mà không bị lỗi thiếu liên kết, hãy nhập dữ liệu theo đúng sơ đồ tuần tự 4 bước sau:
            </p>

            {/* Sơ đồ minh họa Thứ tự 4 bước nhập dữ liệu */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-white border-2 border-blue-200 shadow-2xs relative">
                <Badge className="bg-blue-600 text-white mb-1.5">Bước 1</Badge>
                <div className="font-bold text-sm text-slate-900">Sơ đồ Bàn (DSBAN)</div>
                <p className="text-xs text-slate-600 mt-1">Tạo các bàn theo khu vực &amp; in mã QR tại mục <strong>Quản lý bàn</strong>.</p>
              </div>
              <div className="p-3.5 rounded-xl bg-white border-2 border-emerald-200 shadow-2xs relative">
                <Badge className="bg-emerald-600 text-white mb-1.5">Bước 2</Badge>
                <div className="font-bold text-sm text-slate-900">Nguyên liệu (NGUYENLIEU)</div>
                <p className="text-xs text-slate-600 mt-1">Khai báo trà, sữa, trân châu, đơn vị tồn và <strong>Giá nhập chuẩn</strong>.</p>
              </div>
              <div className="p-3.5 rounded-xl bg-white border-2 border-amber-200 shadow-2xs relative">
                <Badge className="bg-amber-600 text-white mb-1.5">Bước 3</Badge>
                <div className="font-bold text-sm text-slate-900">Thực đơn (DMHH)</div>
                <p className="text-xs text-slate-600 mt-1">Thêm món đồ uống, giá bán lẻ, nhóm thực đơn và hình ảnh.</p>
              </div>
              <div className="p-3.5 rounded-xl bg-white border-2 border-rose-300 shadow-2xs relative">
                <Badge className="bg-rose-600 text-white mb-1.5">Bước 4</Badge>
                <div className="font-bold text-sm text-slate-900">Công thức BOM (CAUHINH)</div>
                <p className="text-xs text-slate-600 mt-1">Gắn định lượng gam/ml nguyên liệu cho từng món (xóa chấm đỏ).</p>
              </div>
            </div>
          </div>

          {/* Sơ đồ Minh họa Công thức Tính Giá Vốn COGS & Cảnh báo BOM Không Chặn Bán */}
          <Card className="border-indigo-200">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2 text-indigo-950">
                <Calculator className="w-5 h-5 text-indigo-600" />
                Sơ đồ Minh họa: Tính Giá Vốn (COGS) &amp; Cơ chế Cảnh báo BOM Không Chặn Bán Hàng
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs space-y-2">
                <div className="font-bold text-indigo-900">Ví dụ minh họa 1 ly Trà Sữa Trân Châu Đường Đen (Giá bán: 30.000đ):</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-slate-700">
                  <div className="p-2 bg-white rounded border">• Hồng trà (15g × 180đ/g) = <strong>2.700đ</strong></div>
                  <div className="p-2 bg-white rounded border">• Sữa tươi (120ml × 35đ/ml) = <strong>4.200đ</strong></div>
                  <div className="p-2 bg-white rounded border">• Trân châu (50g × 46đ/g) = <strong>2.300đ</strong></div>
                </div>
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>👉 <strong>Tổng Giá vốn BOM (COGS):</strong> <span className="text-amber-700 font-bold">9.200đ/ly</span></span>
                  <span>👉 <strong>Lợi nhuận gộp:</strong> <span className="text-emerald-700 font-bold">+20.800đ/ly (Tỷ suất lãi gộp: 69.3%)</span></span>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200">
                  <div className="font-bold text-red-900 flex items-center gap-1.5 mb-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
                    Chấm đỏ Cảnh báo Món thiếu BOM
                  </div>
                  <p className="text-xs text-red-800 leading-relaxed">
                    Món nào mới thêm vào Menu nhưng chưa được gắn công thức nguyên liệu sẽ hiển thị <strong>huy hiệu chấm đỏ trên thanh Sidebar</strong> và danh sách cảnh báo ở đầu trang <em>Cấu hình nguyên liệu</em>. Bấm trực tiếp vào tên món để mở nhanh form gắn công thức.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="font-bold text-emerald-900 flex items-center gap-1.5 mb-1">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Huy hiệu &ldquo;ERP Data Synced 100%&rdquo; tại POS
                  </div>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    Khi thanh toán món thiếu BOM hoặc nguyên liệu trong kho không đủ tồn, hệ thống <strong>vẫn cho thanh toán 100% để không gián đoạn bán hàng</strong>, đồng thời khấu trừ an toàn về 0 và gửi cảnh báo chi tiết vào Trung tâm thông báo.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      id: 'print-bridge-1click',
      title: 'Trạm In 1-Click & In Từ Xa',
      icon: Printer,
      color: 'bg-emerald-600',
      content: (
        <div className="space-y-6">
          <div className="bg-emerald-50/80 p-6 rounded-xl border border-emerald-200 space-y-4">
            <h3 className="text-lg font-bold text-emerald-950 flex items-center gap-2">
              <Printer className="w-5 h-5 text-emerald-600" />
              Kiến trúc Trạm In Trực Tiếp USB &amp; In Từ Xa Điện Thoại → Máy Tính Quầy (Không qua Ctrl+P)
            </h3>
            <p className="text-sm text-emerald-800">
              Giải pháp <strong>Hybrid Print Bridge (Cổng 18181)</strong> cho phép bấm in trên Web là máy in nhiệt K80 và máy in tem nhãn dán ly nhả giấy ngay lập tức trong 0.3 giây mà không hiện hộp thoại xem trước của trình duyệt.
            </p>

            {/* Sơ đồ kiến trúc Trạm In */}
            <div className="p-4 bg-white rounded-xl border border-emerald-200 shadow-2xs">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 mb-3 text-center">
                🖨️ Sơ Đồ Luồng Điều Phối Lệnh In Trực Tiếp &amp; In Từ Xa (Remote Print Relay)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs items-center">
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-center space-y-1">
                  <div className="font-bold text-blue-900">📱 Điện thoại / Máy POS</div>
                  <div className="text-[11px] text-blue-700">Thu ngân bấm &ldquo;In Hóa Đơn&rdquo; hoặc &ldquo;In Tem Ly&rdquo; tại bất kỳ bàn nào</div>
                </div>
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-center space-y-1">
                  <div className="font-bold text-indigo-900">⚡ Trạm In Cục Bộ (127.0.0.1:18181)</div>
                  <div className="text-[11px] text-indigo-700">Chạy file <code>H2-Start-PrintBridge.bat</code> trên PC cắm cáp USB máy in</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-1">
                  <div className="font-bold text-emerald-900">🧾 Máy in K80 &amp; Máy in Tem 50x30</div>
                  <div className="text-[11px] text-emerald-700">Tự động nhận đúng khổ giấy và cắt giấy tức thì (Fallback Ctrl+P nếu tắt trạm)</div>
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 bg-white rounded-xl border border-emerald-100">
                <div className="font-bold text-xs text-emerald-700 uppercase">Bước 1: Tải file chạy 1-Click</div>
                <p className="text-xs text-slate-600 mt-1">
                  Vào mục <strong>Cài đặt mẫu in (/receipt-settings)</strong> → Bấm nút màu xanh <strong>&ldquo;Tải file chạy Trạm In 1-Click (.bat)&rdquo;</strong> và nháy đúp mở file trên PC quầy.
                </p>
              </div>
              <div className="p-3.5 bg-white rounded-xl border border-emerald-100">
                <div className="font-bold text-xs text-emerald-700 uppercase">Bước 2: Quét &amp; Tự động gán</div>
                <p className="text-xs text-slate-600 mt-1">
                  Bấm nút màu tím <strong>&ldquo;Quét &amp; Tự động gán máy in (1-Click)&rdquo;</strong>. Hệ thống tự nhận diện máy in hóa đơn K80 và máy in tem trên Windows rồi đồng bộ lên Cloud.
                </p>
              </div>
              <div className="p-3.5 bg-white rounded-xl border border-emerald-100">
                <div className="font-bold text-xs text-emerald-700 uppercase">Bước 3: In từ Điện thoại</div>
                <p className="text-xs text-slate-600 mt-1">
                  Trên điện thoại nhân viên, chọn chế độ <strong>&ldquo;In từ xa (Điện thoại → PC)&rdquo;</strong>. Bấm in trên điện thoại là máy in ở quầy tự động nhả phiếu!
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'diagnostics-notifications',
      title: 'Chẩn đoán & Thông báo PC',
      icon: Bell,
      color: 'bg-amber-500',
      content: (
        <div className="space-y-6">
          <div className="bg-amber-50/80 p-6 rounded-xl border border-amber-200 space-y-4">
            <h3 className="text-lg font-bold text-amber-950 flex items-center gap-2">
              <Bell className="w-5 h-5 text-amber-600" />
              Thông báo Nổi Máy Tính (&ldquo;Tinh tinh&rdquo;) &amp; Bảng Chẩn Đoán Sức Khỏe Hệ Thống
            </h3>
            <p className="text-sm text-amber-900">
              Tại trang <strong>Trung tâm thông báo (/notifications)</strong>, hệ thống cung cấp bộ kiểm tra tự động cho tài khoản mới và cơ chế gửi thông báo thẳng xuống góc màn hình Windows/macOS ngay cả khi bạn đang thu nhỏ trình duyệt.
            </p>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-4 bg-white rounded-xl border border-amber-200 space-y-2">
                <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <span>🔔</span> Bật Thông báo Máy tính &amp; Chuông &ldquo;Tinh tinh&rdquo;
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  1. Vào <strong>Trung tâm thông báo</strong> → Bấm nút <strong>&ldquo;Cho phép thông báo máy tính&rdquo;</strong> trên thanh banner đầu trang.<br />
                  2. Bấm <strong>&ldquo;Test chuông + Thông báo PC&rdquo;</strong> để nghe âm báo 2 nốt <em>Tinh tinh</em> (tạo bằng Web Audio API).<br />
                  3. Khi khách tại bàn bấm gọi nhân viên hoặc gửi đơn QR mới, máy tính quầy sẽ phát tiếng chuông và bật popup góc màn hình ngay cả khi bạn đang mở phần mềm khác.
                </p>
              </div>

              <div className="p-4 bg-white rounded-xl border border-amber-200 space-y-2">
                <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <span>🩺</span> 3 Thẻ Chẩn Đoán Tự Động Cho Tài Khoản Mới
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  • <strong>Thẻ 1 (Hồ sơ cá nhân):</strong> Nhắc tài khoản mới tạo điền đầy đủ Họ tên, SĐT, Email tại <code>/profile</code> để phục vụ khôi phục mật khẩu OTP.<br />
                  • <strong>Thẻ 2 (Thiết lập Máy in):</strong> Kiểm tra máy mới đã chọn kiểu in và máy in mặc định tại <code>/receipt-settings</code> chưa.<br />
                  • <strong>Thẻ 3 (Độ sẵn sàng Database):</strong> Kiểm tra 4 bảng lõi đã đủ dữ liệu vận hành chưa.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'admin-defense-guard',
      title: 'Bật/Tắt Module & Bảo vệ Đồ án',
      icon: ShieldCheck,
      color: 'bg-teal-600',
      content: (
        <div className="space-y-6">
          <div className="bg-teal-50/80 p-6 rounded-xl border border-teal-200 space-y-4">
            <h3 className="text-lg font-bold text-teal-950 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-600" />
              Cơ chế Bật/Tắt Chức năng Toàn Hệ Thống An Toàn &amp; Lá Chắn Bảo Vệ Đồ Án (Độc quyền Admin)
            </h3>
            <p className="text-sm text-teal-900">
              Dành riêng cho tài khoản <strong>Admin</strong> để tùy biến quy trình vận hành của quán mà tuyệt đối không làm ảnh hưởng đến tính toàn vẹn của dữ liệu bán hàng ERP:
            </p>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-4 bg-white rounded-xl border border-teal-200 space-y-2">
                <div className="font-bold text-sm text-teal-950">1. Tắt Bếp KDS An Toàn (Auto-Drain &amp; Auto-Fulfill)</div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Khi quán nhỏ chỉ cần dùng màn hình POS mà không dùng màn hình Bếp, Admin vào <strong>Cài đặt chức năng (/settings/features)</strong> tắt công tắc <em>&ldquo;Màn hình Bếp KDS&rdquo;</em>:<br />
                  • Hệ thống tự động <strong>ẩn tab Màn hình Bếp trên thanh Sidebar</strong>.<br />
                  • POS tự động <strong>ngừng bắn đơn xuống bếp</strong> và khi duyệt đơn QR sẽ tự động chốt trạng thái <code>Đã phục vụ (served)</code> để đơn không bao giờ bị treo.
                </p>
              </div>

              <div className="p-4 bg-white rounded-xl border border-teal-200 space-y-2">
                <div className="font-bold text-sm text-teal-950">2. Lá Chắn Mã PIN &ldquo;2026&rdquo; &amp; Khôi phục Mẫu 1-Click</div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  • Tại <strong>Cài đặt data (/settingdata)</strong>, công tắc <strong>Lá Chắn Bảo Vệ Đồ Án</strong> mặc định BẬT, yêu cầu nhập mã PIN <code>2026</code> trước khi xóa dữ liệu.<br />
                  • Nút <strong>&ldquo;Khôi phục Dữ liệu Mẫu Chuẩn Đồ Án (1-Click)&rdquo;</strong> giúp nạp lại toàn bộ 53 món, 129 dòng công thức BOM và hóa đơn mẫu trong 2 giây.<br />
                  • Trong popup Thanh toán VietQR tại POS, Admin có nút <strong>&ldquo;⚡ Giả lập nhận tiền SePay Webhook&rdquo;</strong> để demo khớp lệnh chuyển khoản tự động.
                </p>
              </div>
            </div>
          </div>
        </div>
      ),
    },
  ];

  const normalizedQuery = normalizeGuideText(searchTerm);
  const filteredSections = normalizedQuery
    ? sections.filter((section) => {
        const titleNorm = normalizeGuideText(section.title);
        const idNorm = normalizeGuideText(section.id);
        const kws = (SECTION_KEYWORDS[section.id] || []).map((k) => normalizeGuideText(k));
        return (
          titleNorm.includes(normalizedQuery) ||
          idNorm.includes(normalizedQuery) ||
          kws.some((kw) => kw.includes(normalizedQuery))
        );
      })
    : sections;

  // ScrollSpy: Tự động làm sáng mục lục bên trái theo vùng nội dung đang xem khi cuộn chuột
  useEffect(() => {
    const scrollContainer = document.querySelector('[data-scroll-container]');
    const sectionIds = filteredSections.map((s) => s.id);
    if (sectionIds.length === 0) return;

    const handleScrollSpy = () => {
      if (isProgrammaticScrollRef.current) return;

      const triggerLine = 180; // Vị trí 180px từ đỉnh màn hình xuống
      let currentId = sectionIds[0];

      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= triggerLine) {
          currentId = id;
        } else {
          break;
        }
      }

      setActiveSection((prev) => {
        if (prev !== currentId) {
          const tocBtn = document.getElementById(`toc-btn-${currentId}`);
          if (tocBtn) {
            tocBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          return currentId;
        }
        return prev;
      });
    };

    if (scrollContainer) {
      scrollContainer.addEventListener('scroll', handleScrollSpy, { passive: true });
    }
    window.addEventListener('scroll', handleScrollSpy, { passive: true });

    return () => {
      if (scrollContainer) {
        scrollContainer.removeEventListener('scroll', handleScrollSpy);
      }
      window.removeEventListener('scroll', handleScrollSpy);
    };
  }, [filteredSections]);

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="bg-white shadow-sm border-b sticky top-0 z-50">
        <div className=" mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-6 h-6 text-blue-600" />
                <h1 className="text-xl font-bold text-gray-800">Hướng dẫn H2 MilkTea</h1>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              <div className="relative hidden md:block">
                <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <Input
                  type="text"
                  placeholder="Tìm kiếm..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 pr-8 w-64"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <Button variant="outline" size="sm">
                <Download className="w-4 h-4 mr-2" />
                Tải PDF
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex">
        {/* Sidebar */}
        <aside className="sticky top-16 h-[calc(100vh-4rem)] w-80 bg-white border-r border-gray-200">
          <div className="p-6 h-full overflow-y-auto">
            <div className="mb-6">
              <h2 className="font-semibold text-gray-800 mb-4">Mục lục</h2>
              
              {/* Search */}
              <div className="relative mb-6">
                <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <Input
                  type="text"
                  placeholder="Tìm kiếm..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 pr-8"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <nav className="space-y-1">
              {filteredSections.length === 0 ? (
                <div className="p-4 text-center text-sm text-gray-500 bg-gray-50 rounded-lg border border-dashed border-gray-200 space-y-2">
                  <p>Không tìm thấy mục hướng dẫn nào khớp với từ khóa</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm('')}
                    className="text-xs"
                  >
                    Xóa bộ lọc
                  </Button>
                </div>
              ) : (
                filteredSections.map((section) => {
                  const Icon = section.icon;
                  const isActive = activeSection === section.id;

                  return (
                    <button
                      key={section.id}
                      id={`toc-btn-${section.id}`}
                      onClick={() => scrollToSection(section.id)}
                      className={`
                        w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer
                        ${isActive 
                          ? 'bg-blue-50 text-blue-700 font-bold border-r-4 border-blue-600 shadow-2xs scale-[1.01]' 
                          : 'text-gray-700 hover:bg-gray-50 font-medium'
                        }
                      `}
                    >
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform ${section.color} ${isActive ? 'scale-105 shadow-xs' : ''}`}>
                        <Icon className="w-4 h-4 text-white" />
                      </div>
                      <span className="truncate text-sm">{section.title}</span>
                      {isActive && <ChevronRight className="w-4 h-4 ml-auto shrink-0 text-blue-600" />}
                    </button>
                  );
                })
              )}
            </nav>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 lg:ml-0">
          <div className="max-w-4xl mx-auto px-6 py-8">
            {filteredSections.length === 0 ? (
              <Card className="border-dashed border-gray-300 bg-gray-50/70">
                <CardContent className="py-12 text-center space-y-3">
                  <Search className="w-10 h-10 text-gray-300 mx-auto" />
                  <h3 className="text-lg font-semibold text-gray-800">
                    Không tìm thấy mục hướng dẫn nào khớp với từ khóa
                  </h3>
                  <p className="text-sm text-gray-500">
                    Từ khóa &ldquo;{searchTerm}&rdquo; không khớp với tài liệu hướng dẫn nào. Vui lòng thử từ khóa khác (ví dụ: POS, phím tắt, máy in, QR, khách hàng...).
                  </p>
                  <Button type="button" variant="outline" onClick={() => setSearchTerm('')}>
                    Hiển thị lại tất cả hướng dẫn
                  </Button>
                </CardContent>
              </Card>
            ) : (
              filteredSections.map((section) => (
                <section key={section.id} id={section.id} className="mb-16 scroll-mt-20">
                  <div className="flex items-center gap-3 mb-6">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${section.color}`}>
                      <section.icon className="w-6 h-6 text-white" />
                    </div>
                    <h2 className="text-3xl font-bold text-gray-800">{section.title}</h2>
                  </div>
                  {section.content}
                </section>
              ))
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
