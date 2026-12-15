'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  BellRing,
  CheckCircle,
  AlertCircle,
  Clock,
  Package,
  Trash2,
  CheckCheck,
  RotateCcw,
  Search,
  ArrowRight,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { toast } from 'react-hot-toast';
import { createClient } from '@/lib/supabase/client';
import {
  getStoredNotifications,
  markAsRead,
  markAllAsRead,
  clearAllNotifications,
  resetDefaultNotifications,
  saveNotifications,
  getDesktopNotificationPermission,
  requestDesktopNotificationPermission,
  sendDesktopNotification,
  playDesktopChime,
  filterNotificationsByFeatures,
  type AppNotification,
} from '@/utils/notificationStore';
import authUtils from '@/utils/authUtils';
import { getPrintDeviceConfig } from '@/utils/printBridgeClient';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';

function isStaffCallNotification(n: AppNotification): boolean {
  const cat = String((n as any).category || '').toLowerCase();
  const title = String(n.title || '').toLowerCase();
  const msg = String(n.message || '').toLowerCase();
  return (
    cat === 'staff_call' ||
    cat === 'service_call' ||
    cat === 'service' ||
    title.includes('gọi phục vụ') ||
    title.includes('staff call') ||
    title.includes('hỗ trợ tại bàn') ||
    msg.includes('gọi phục vụ') ||
    msg.includes('hỗ trợ tại bàn') ||
    msg.includes('gọi nhân viên')
  );
}

export default function NotificationsPage() {
  const router = useRouter();
  const { isFeatureEnabled, isLoading: isFeatureLoading } = useFeatureFlags();
  const isInventoryEnabled = isFeatureEnabled('module_inventory');
  const isBomEnabled = isInventoryEnabled && isFeatureEnabled('module_bom_recipe');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [filterType, setFilterType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [desktopPerm, setDesktopPerm] = useState<string>('default');
  const [healthChecks, setHealthChecks] = useState<Array<{
    id: string;
    title: string;
    status: 'ok' | 'warning' | 'error';
    detail: string;
    actionLabel: string;
    route: string;
    guideRoute: string;
  }>>([]);

  const runSystemHealthDiagnostics = async () => {
    const checks: Array<{
      id: string;
      title: string;
      status: 'ok' | 'warning' | 'error';
      detail: string;
      actionLabel: string;
      route: string;
      guideRoute: string;
    }> = [];

    // 1. Kiểm tra thông tin tài khoản mới / hồ sơ cá nhân
    const user = authUtils.getUserData();
    const missingProfileFields: string[] = [];
    if (!user?.['Họ và Tên']) missingProfileFields.push('Họ và tên');
    if (!user?.['Số điện thoại']) missingProfileFields.push('Số điện thoại');
    if (!user?.['Email']) missingProfileFields.push('Email');
    if (!user?.['Địa chỉ']) missingProfileFields.push('Địa chỉ');
    if (!user?.['Ngày sinh']) missingProfileFields.push('Ngày sinh');

    if (missingProfileFields.length > 0) {
      checks.push({
        id: 'chk-profile',
        title: 'Hồ sơ tài khoản chưa điền đầy đủ thông tin',
        status: 'warning',
        detail: `Tài khoản @${user?.username || 'hiện tại'} còn thiếu: ${missingProfileFields.join(', ')}. Bạn nên cập nhật đầy đủ tại Quản lý thông tin cá nhân.`,
        actionLabel: 'Điền hồ sơ cá nhân',
        route: '/profile',
        guideRoute: '/user-guide',
      });
    } else {
      checks.push({
        id: 'chk-profile',
        title: 'Hồ sơ tài khoản & phân quyền hợp lệ',
        status: 'ok',
        detail: `Tài khoản @${user?.username} (${user?.['Phân quyền'] || 'Nhân viên'}) đã điền đầy đủ thông tin cá nhân.`,
        actionLabel: 'Xem hồ sơ',
        route: '/profile',
        guideRoute: '/user-guide',
      });
    }

    // 2. Kiểm tra thiết lập máy in & kiểu in cho máy mới
    const printCfg = getPrintDeviceConfig();
    const hasConfiguredPrint = Boolean(
      typeof window !== 'undefined' &&
        (localStorage.getItem('h2_local_print_device_config_v1') || localStorage.getItem('receiptSettings'))
    );
    if (!hasConfiguredPrint) {
      checks.push({
        id: 'chk-printer',
        title: 'Thiết bị mới chưa kiểm tra thiết lập máy in & kiểu in',
        status: 'warning',
        detail: `Máy tính này đang dùng cấu hình mặc định (${printCfg.mode}). Hãy kiểm tra khổ giấy (K80/K57/Tem) và kết nối Trạm in.`,
        actionLabel: 'Thiết lập máy in ngay',
        route: '/receipt-settings',
        guideRoute: '/user-guide',
      });
    } else {
      checks.push({
        id: 'chk-printer',
        title: 'Đã thiết lập kiểu in trên thiết bị này',
        status: 'ok',
        detail: `Chế độ in hiện tại: ${printCfg.mode === 'local_bridge' ? 'In trực tiếp Trạm In Windows' : printCfg.mode === 'remote_relay' ? 'Gửi về Trạm In từ xa' : 'Hộp thoại trình duyệt (Ctrl+P)'}.`,
        actionLabel: 'Cấu hình mẫu in',
        route: '/receipt-settings',
        guideRoute: '/user-guide',
      });
    }

    // 3. Kiểm tra dữ liệu Database & Thứ tự nhập dữ liệu vận hành
    try {
      const [banRes, nvlRes, dmhhRes, bomRes] = await Promise.all([
        authUtils.apiRequest('DSBAN', 'getall', {}).catch(() => []),
        isInventoryEnabled ? authUtils.apiRequest('NGUYENLIEU', 'getall', {}).catch(() => []) : Promise.resolve([]),
        authUtils.apiRequest('DMHH', 'getall', {}).catch(() => []),
        isBomEnabled ? authUtils.apiRequest('CAUHINH', 'getall', {}).catch(() => []) : Promise.resolve([]),
      ]);
      const bans = Array.isArray(banRes) ? banRes : [];
      const nvls = Array.isArray(nvlRes) ? nvlRes : [];
      const prods = Array.isArray(dmhhRes) ? dmhhRes : [];
      const boms = Array.isArray(bomRes) ? bomRes : [];

      if (!isBomEnabled) {
        try {
          localStorage.setItem('h2_unconfigured_bom_count', '0');
          window.dispatchEvent(new Event('h2_feature_state_updated'));
        } catch {}

        if (prods.length === 0 || bans.length === 0) {
          const missingSteps: string[] = [];
          if (bans.length === 0) missingSteps.push('Bước 1: Sơ đồ bàn (/tables)');
          if (prods.length === 0) missingSteps.push('Bước 2: Danh mục Thực đơn (/menu/products)');

          checks.push({
            id: 'chk-db-order',
            title: 'Cơ sở dữ liệu Bàn hoặc Thực đơn đang trống!',
            status: 'error',
            detail: `Cần nhập dữ liệu cốt lõi trước khi bán hàng: ${missingSteps.join(' → ')}.`,
            actionLabel: prods.length === 0 ? 'Nhập Thực đơn' : 'Thiết lập Bàn',
            route: prods.length === 0 ? '/menu/products' : '/tables',
            guideRoute: '/user-guide',
          });
        } else {
          checks.push({
            id: 'chk-core-pos-ok',
            title: 'Dữ liệu Bàn & Thực đơn (Core POS) đã sẵn sàng 100%',
            status: 'ok',
            detail: `Hệ thống đã có ${bans.length} bàn và ${prods.length} món phục vụ bán hàng (Module Kho/BOM đang tạm tắt).`,
            actionLabel: 'Mở POS Bán hàng',
            route: '/pos',
            guideRoute: '/user-guide',
          });
        }
      } else {
        const configuredIds = new Set(boms.map((b: any) => String(b.IDSP || '').trim()));
        const unconfiguredProds = prods.filter((p: any) => p.IDSP && !configuredIds.has(String(p.IDSP).trim()));
        try {
          localStorage.setItem('h2_unconfigured_bom_count', String(unconfiguredProds.length));
          window.dispatchEvent(new Event('h2_feature_state_updated'));
        } catch {}

        if (prods.length === 0 || nvls.length === 0 || bans.length === 0) {
          const missingSteps: string[] = [];
          if (bans.length === 0) missingSteps.push('Bước 1: Sơ đồ bàn (/tables)');
          if (nvls.length === 0) missingSteps.push('Bước 2: Nguyên vật liệu kho (/menu/nguyenlieu)');
          if (prods.length === 0) missingSteps.push('Bước 3: Danh mục Thực đơn (/menu/products)');
          missingSteps.push('Bước 4: Công thức pha chế BOM (/menu/cauhinhnguyenlieu)');

          checks.push({
            id: 'chk-db-order',
            title: 'Cơ sở dữ liệu trống hoặc chưa nhập đủ sau khi làm mới quán!',
            status: 'error',
            detail: `Cần nhập dữ liệu theo đúng thứ tự trước khi bán hàng: ${missingSteps.join(' → ')}.`,
            actionLabel: nvls.length === 0 ? 'Nhập Nguyên liệu trước' : prods.length === 0 ? 'Nhập Thực đơn' : 'Thiết lập Bàn',
            route: nvls.length === 0 ? '/menu/nguyenlieu' : prods.length === 0 ? '/menu/products' : '/tables',
            guideRoute: '/user-guide',
          });
        } else if (unconfiguredProds.length > 0) {
          checks.push({
            id: 'chk-bom-missing',
            title: `Còn ${unconfiguredProds.length}/${prods.length} món thực đơn chưa cấu hình công thức pha chế (BOM)`,
            status: 'warning',
            detail: `Đã có ${bans.length} bàn, ${nvls.length} nguyên liệu và ${prods.length} món, nhưng còn ${unconfiguredProds.length} món (VD: ${unconfiguredProds.slice(0, 3).map((p: any) => p['Tên sản phẩm']).join(', ')}...) có chấm đỏ chưa gắn công thức trừ kho.`,
            actionLabel: 'Cấu hình công thức (Chấm đỏ)',
            route: '/menu/cauhinhnguyenlieu',
            guideRoute: '/user-guide',
          });
        } else {
          checks.push({
            id: 'chk-bom-ok',
            title: 'Dữ liệu Bàn, Nguyên liệu, Thực đơn & Công thức BOM đã đồng bộ 100%',
            status: 'ok',
            detail: `Hệ thống đã có ${bans.length} bàn, ${nvls.length} nguyên liệu, ${prods.length} món và 100% món đã có công thức pha chế.`,
            actionLabel: 'Xem cấu hình BOM',
            route: '/menu/cauhinhnguyenlieu',
            guideRoute: '/user-guide',
          });
        }
      }
    } catch {
      checks.push({
        id: 'chk-sync',
        title: 'Kiểm tra kết nối đồng bộ dữ liệu đám mây',
        status: 'warning',
        detail: 'Không thể kiểm tra đầy đủ các bảng dữ liệu. Hãy kiểm tra kết nối mạng hoặc trang Sao lưu & Dữ liệu.',
        actionLabel: 'Kiểm tra đồng bộ',
        route: '/settingdata',
        guideRoute: '/user-guide',
      });
    }

    setHealthChecks(checks);
  };

  const refresh = () => {
    setNotifications(getStoredNotifications());
  };

  useEffect(() => {
    if (!isFeatureLoading) {
      void runSystemHealthDiagnostics();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFeatureLoading, isInventoryEnabled, isBomEnabled]);

  useEffect(() => {
    refresh();
    setDesktopPerm(getDesktopNotificationPermission());
    const handleUpdate = () => refresh();
    window.addEventListener('h2_notifications_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    // Lắng nghe Realtime yêu cầu Gọi phục vụ từ khách tại bàn khi đang mở Trung tâm Thông báo
    let client: ReturnType<typeof createClient> | null = null;
    let serviceChannel: any = null;
    try {
      client = createClient();
      if (client) {
        serviceChannel = client
          .channel('staff-service-calls-notifications')
          .on('broadcast', { event: 'service-call' }, ({ payload }) => {
            const tableName = payload?.tableName || `Bàn ${payload?.tableId || ''}`.trim();
            const reqType = payload?.requestType || 'Hỗ trợ tại bàn';
            const newItem: AppNotification = {
              id: `staff-call-${Date.now()}`,
              title: `Gọi phục vụ - ${tableName}`,
              message: `${tableName} yêu cầu hỗ trợ tại bàn: ${reqType}`,
              time: 'Vừa xong',
              createdAt: payload?.timestamp || new Date().toISOString(),
              type: 'warning',
              unread: true,
              route: '/pos',
              actionLabel: 'Mở POS hỗ trợ bàn',
              category: 'staff_call' as any,
            };
            const next = [newItem, ...getStoredNotifications()];
            saveNotifications(next);
            setNotifications(next);
            sendDesktopNotification(newItem.title, newItem.message, '/pos');
          })
          .subscribe();
      }
    } catch {
      // Bỏ qua nếu chưa cấu hình Supabase Realtime
    }

    return () => {
      window.removeEventListener('h2_notifications_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      if (client && serviceChannel) {
        void client.removeChannel(serviceChannel);
      }
    };
  }, []);

  const handleMarkAsRead = (id: string | number) => {
    const updated = markAsRead(id);
    setNotifications(updated);
  };

  const handleMarkAllRead = () => {
    const updated = markAllAsRead();
    setNotifications(updated);
    toast.success('Đã đánh dấu tất cả thông báo là đã đọc');
  };

  const handleClearAll = () => {
    if (window.confirm('Bạn có chắc chắn muốn dọn sạch toàn bộ thông báo không?')) {
      const updated = clearAllNotifications();
      setNotifications(updated);
      toast.success('Đã dọn dẹp danh sách thông báo');
    }
  };

  const handleResetDefaults = () => {
    const updated = resetDefaultNotifications();
    setNotifications(updated);
    toast.success('Đã khôi phục các thông báo hệ thống');
  };

  const handleDeleteOne = (id: string | number, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = notifications.filter((n) => n.id !== id);
    saveNotifications(updated);
    setNotifications(updated);
    toast.success('Đã xóa thông báo');
  };

  const handleNavigate = (item: AppNotification) => {
    handleMarkAsRead(item.id);
    if (item.route) {
      router.push(item.route);
    }
  };

  // Lọc thông báo theo Feature Flags và bộ lọc người dùng
  const visibleNotifications = filterNotificationsByFeatures(notifications, isFeatureEnabled);

  const filteredNotifications = visibleNotifications.filter((n) => {
    // Lọc theo type hoặc category
    if (filterType === 'unread' && !n.unread) return false;
    if (filterType === 'warning' && n.category !== 'inventory' && n.type !== 'warning') return false;
    if (filterType === 'order' && n.category !== 'order' && n.category !== 'kitchen') return false;
    if (filterType === 'staff_call' && !isStaffCallNotification(n)) return false;
    if (filterType === 'inventory' && n.category !== 'inventory') return false;

    // Lọc tìm kiếm
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q);
    }
    return true;
  });

  const unreadCount = visibleNotifications.filter((n) => n.unread).length;
  const warningCount = visibleNotifications.filter((n) => n.category === 'inventory' || n.type === 'warning').length;
  const orderCount = visibleNotifications.filter((n) => n.category === 'order' || n.category === 'kitchen').length;
  const staffCallCount = visibleNotifications.filter((n) => isStaffCallNotification(n)).length;

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center text-white shadow-md">
            <Bell className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              Trung tâm thông báo
              {unreadCount > 0 && (
                <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-200 border-0 text-xs">
                  {unreadCount} chưa đọc
                </Badge>
              )}
            </h1>
            <p className="text-sm text-gray-500">
              Quản lý các cảnh báo đơn hàng, tồn kho, bếp KDS và hệ thống
            </p>
          </div>
        </div>

        {/* Global actions */}
        <div className="flex items-center flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0}
            className="text-xs flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4 text-emerald-600" />
            Đã đọc tất cả
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleClearAll}
            disabled={notifications.length === 0}
            className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50 flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            Dọn thông báo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetDefaults}
            className="text-xs text-gray-600 hover:bg-gray-100 flex items-center gap-1.5"
            title="Khôi phục thông báo mặc định"
          >
            <RotateCcw className="w-4 h-4" />
            Khôi phục mẫu
          </Button>
        </div>
      </div>

      {/* Thanh Thông báo Máy tính (Desktop OS Notifications) */}
      <div className="bg-gradient-to-r from-indigo-50 via-blue-50 to-cyan-50 border border-blue-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BellRing className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-gray-900 text-sm sm:text-base">
              Thông báo đẩy tới Máy tính (Kèm chuông &quot;Tinh tinh&quot; khi thu nhỏ Web)
            </h2>
            <Badge className={desktopPerm === 'granted' ? 'bg-emerald-100 text-emerald-800 border-0' : 'bg-amber-100 text-amber-800 border-0'}>
              {desktopPerm === 'granted' ? 'Đã bật trên máy này' : desktopPerm === 'denied' ? 'Đang bị chặn trên trình duyệt' : 'Chưa kích hoạt'}
            </Badge>
          </div>
          <p className="text-xs text-gray-600">
            Khi tài khoản đang đăng nhập trên thiết bị này và đã cấp quyền, máy tính sẽ hiện popup góc màn hình kèm tiếng chuông báo ngay cả khi bạn đang mở phần mềm khác.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {desktopPerm !== 'granted' && (
            <Button
              size="sm"
              onClick={async () => {
                const res = await requestDesktopNotificationPermission();
                setDesktopPerm(res);
                if (res === 'granted') toast.success('Đã cấp quyền gửi thông báo tới máy tính!');
                else toast.error('Trình duyệt chưa cấp quyền thông báo.');
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
            >
              <Bell className="w-3.5 h-3.5 mr-1.5" />
              Cho phép thông báo máy tính
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              playDesktopChime();
              sendDesktopNotification(
                'H2MilkTea — Kiểm tra thông báo máy tính',
                'Chuông báo "Tinh tinh" và popup máy tính đang hoạt động tốt trên thiết bị này!',
                '/notifications'
              );
              toast.success('Đã phát chuông "Tinh tinh" & gửi thông báo thử tới máy tính!');
            }}
            className="text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-100"
          >
            Thử chuông &amp; thông báo
          </Button>
        </div>
      </div>

      {/* Bảng Chẩn đoán Thiết lập Tài khoản, Máy in & Thứ tự Dữ liệu (System Health & Onboarding) */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <h2 className="font-bold text-gray-900 text-base flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-blue-600" />
              Kiểm tra Thiết lập Tài khoản, Máy in &amp; Thứ tự Dữ liệu Vận hành
            </h2>
            <p className="text-xs text-gray-500">
              Tự động rà soát hồ sơ tài khoản mới, cấu hình máy in, đồng bộ dữ liệu và thứ tự nhập Thực đơn → Nguyên liệu → Công thức pha chế (BOM).
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void runSystemHealthDiagnostics()} className="text-xs">
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Quét kiểm tra lại
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {healthChecks.map((chk) => (
            <div
              key={chk.id}
              className={`rounded-xl border p-3.5 flex flex-col justify-between space-y-3 ${
                chk.status === 'error'
                  ? 'bg-red-50/70 border-red-200'
                  : chk.status === 'warning'
                  ? 'bg-amber-50/70 border-amber-200'
                  : 'bg-emerald-50/50 border-emerald-200'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-xs sm:text-sm text-gray-900 flex items-center gap-1.5">
                    {chk.status !== 'ok' && (
                      <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
                    )}
                    {chk.title}
                  </span>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">{chk.detail}</p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  size="sm"
                  variant={chk.status === 'ok' ? 'outline' : 'default'}
                  onClick={() => router.push(chk.route)}
                  className="text-xs h-7 px-2.5"
                >
                  {chk.actionLabel}
                </Button>
                <button
                  type="button"
                  onClick={() => router.push(chk.guideRoute)}
                  className="text-[11px] text-blue-600 hover:underline font-medium"
                >
                  Sách hướng dẫn →
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="flex items-center flex-wrap gap-2 w-full md:w-auto">
          <Button
            variant={filterType === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterType('all')}
            className="text-xs rounded-xl"
          >
            Tất cả ({visibleNotifications.length})
          </Button>
          <Button
            variant={filterType === 'unread' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterType('unread')}
            className="text-xs rounded-xl"
          >
            Chưa đọc ({unreadCount})
          </Button>
          {isInventoryEnabled && isBomEnabled && (
            <Button
              variant={filterType === 'warning' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterType('warning')}
              className="text-xs rounded-xl"
            >
              Cảnh báo kho ({warningCount})
            </Button>
          )}
          <Button
            variant={filterType === 'order' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterType('order')}
            className="text-xs rounded-xl"
          >
            Đơn & Bếp ({orderCount})
          </Button>
          <Button
            variant={filterType === 'staff_call' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterType('staff_call')}
            className="text-xs rounded-xl flex items-center gap-1.5"
          >
            <BellRing className="w-3.5 h-3.5" />
            Gọi phục vụ ({staffCallCount})
          </Button>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm thông báo..."
            className="pl-9 pr-4 py-2 text-xs bg-white rounded-xl border-gray-200"
          />
        </div>
      </div>

      {/* Notifications Cards */}
      <div className="space-y-3">
        {filteredNotifications.length === 0 ? (
          <div className="bg-white p-12 text-center rounded-2xl border border-gray-100 shadow-sm">
            <Bell className="w-12 h-12 text-gray-300 mx-auto mb-3 stroke-[1.5]" />
            <p className="text-gray-600 font-medium">
              {filterType === 'unread'
                ? 'Bạn đã xem hết tất cả thông báo'
                : filterType === 'staff_call'
                ? 'Hiện chưa có yêu cầu gọi phục vụ tại bàn nào'
                : 'Không tìm thấy thông báo nào'}
            </p>
            <p className="text-xs text-gray-400 mt-1">
              {filterType === 'staff_call'
                ? 'Khi khách tại bàn bấm nút Gọi phục vụ từ menu QR, yêu cầu sẽ hiển thị ngay tại đây.'
                : 'Bạn đã xử lý hết mọi thông báo hoặc bộ lọc không có dữ liệu trùng khớp.'}
            </p>
          </div>
        ) : (
          filteredNotifications.map((item) => {
            const isStaffCall = isStaffCallNotification(item);
            const isWarning = item.type === 'warning';
            const isSuccess = item.type === 'success';

            return (
              <div
                key={item.id}
                onClick={() => handleNavigate(item)}
                className={`group relative bg-white p-5 rounded-2xl border transition-all duration-200 cursor-pointer hover:shadow-md flex items-start gap-4 ${
                  item.unread
                    ? isStaffCall
                      ? 'border-orange-200 bg-orange-50/25 shadow-sm'
                      : 'border-emerald-200 bg-emerald-50/20 shadow-sm'
                    : 'border-gray-100 hover:border-gray-200'
                }`}
              >
                {/* Icon */}
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    isStaffCall
                      ? 'bg-orange-100 text-orange-700'
                      : isWarning
                      ? 'bg-amber-100 text-amber-700'
                      : isSuccess
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {isStaffCall ? (
                    <BellRing className="w-5 h-5" />
                  ) : isWarning ? (
                    <AlertCircle className="w-5 h-5" />
                  ) : isSuccess ? (
                    <CheckCircle className="w-5 h-5" />
                  ) : (
                    <Package className="w-5 h-5" />
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center flex-wrap gap-2">
                      <h3 className="font-bold text-gray-900 text-sm">{item.title}</h3>
                      {isStaffCall && (
                        <Badge variant="outline" className="text-[11px] bg-orange-50 text-orange-700 border-orange-200">
                          Gọi phục vụ
                        </Badge>
                      )}
                      {item.unread && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          Mới
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-gray-400 flex items-center gap-1 flex-shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      {item.time}
                    </span>
                  </div>

                  <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">{item.message}</p>

                  <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-50">
                    <span className="text-xs font-semibold text-blue-600 group-hover:text-blue-700 flex items-center gap-1">
                      {item.actionLabel || 'Đi đến tính năng xử lý'}
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                    </span>

                    <div className="flex items-center gap-1">
                      {item.unread && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkAsRead(item.id);
                            toast.success(isStaffCall ? 'Đã xác nhận hỗ trợ bàn' : 'Đã đánh dấu đã đọc');
                          }}
                          className="text-xs text-emerald-700 hover:bg-emerald-50 px-2 py-1 rounded flex items-center gap-1 transition-colors"
                          title={isStaffCall ? 'Xác nhận đã hỗ trợ' : 'Đánh dấu đã đọc'}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isStaffCall ? 'Đã hỗ trợ' : 'Đã đọc'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => handleDeleteOne(item.id, e)}
                        className="text-xs text-gray-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors"
                        title="Xóa thông báo này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
