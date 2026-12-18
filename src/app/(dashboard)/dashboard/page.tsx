'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import authUtils from '@/utils/authUtils';
import { navigation, filterNavigationByFeatures, NavigationItem } from '@/lib/navigation';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';
import { 
  Clock, 
  Search, 
  Star, 
  Grid3X3, 
  List,
  Zap,
  Users,
  Settings,
  TrendingUp,
  Activity ,
  
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TodayOrdersCard } from '@/components/reports/TodayOrdersCard';
import { ThemeIcon, useActiveTheme } from '@/components/common/ThemeIcon';
import { isBomRequiredProduct } from '@/lib/inventory/bomHelpers';

const DashboardPage = () => {
  const router = useRouter();
  const activeTheme = useActiveTheme();
  const { isFeatureEnabled } = useFeatureFlags();
  const isBomEnabled = isFeatureEnabled('module_bom_recipe');
  const isQrEnabled = isFeatureEnabled('module_qr_order');
  const [loading, setLoading] = useState(true);
  const [userPermissions, setUserPermissions] = useState<string[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userData, setUserData] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [favoriteApps, setFavoriteApps] = useState<string[]>([]);
  const [liveMetrics, setLiveMetrics] = useState<{
    tablesCount: number;
    productsCount: number;
    bomCount: number;
    bomProductsCount: number;
    loaded: boolean;
  }>({
    tablesCount: 0,
    productsCount: 0,
    bomCount: 0,
    bomProductsCount: 0,
    loaded: false,
  });

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    (async () => {
      try {
        const [tablesRes, productsRes, bomRes] = await Promise.all([
          authUtils.getAllBan(),
          authUtils.getAllSanPham(),
          isBomEnabled ? authUtils.getAllCauHinh() : Promise.resolve([]),
        ]);
        if (cancelled) return;
        const tables = Array.isArray(tablesRes) ? tablesRes : [];
        const products = Array.isArray(productsRes) ? productsRes : [];
        const boms = Array.isArray(bomRes) ? bomRes : [];
        const bomRequiredProducts = products.filter((p: any) => isBomRequiredProduct(p));
        const activeBoms = boms.filter((b: any) => b?.['Trạng thái'] !== 'Ngừng hoạt động');
        const bomProductIds = new Set(activeBoms.map((b: any) => String(b?.IDSP || '').trim()).filter(Boolean));
        const coveredBomCount = bomRequiredProducts.filter((p: any) => bomProductIds.has(String(p?.IDSP || '').trim())).length;
        setLiveMetrics({
          tablesCount: tables.length,
          productsCount: bomRequiredProducts.length > 0 ? bomRequiredProducts.length : products.length,
          bomCount: activeBoms.length,
          bomProductsCount: coveredBomCount,
          loaded: true,
        });
      } catch {
        // Giữ trạng thái fallback an toàn nếu chưa tải được
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, isBomEnabled]);

  useEffect(() => {
    const checkAuth = () => {
      if (!authUtils.isAuthenticated()) {
        router.push('/login?returnUrl=/dashboard');
        return;
      }

      const user = authUtils.getUserData();
      if (user) {
        setUserData(user);
        const permissions = user['Quyền View'] || '';
        const userRole = user['Phân quyền'] || '';

        setIsAdmin(userRole === 'Admin');

        if (userRole === 'Admin') {
          // Admin có quyền xem tất cả
          const allItems = getAllNavigationItems(navigation);
          setUserPermissions(allItems.map(nav => nav.name));
        } else {
          // Người dùng khác chỉ xem theo quyền được cấp
          const permissionList = permissions.split(',')
            .map((item: string) => item.trim())
            .filter(Boolean);
          setUserPermissions(permissionList);
        }

        // Load favorite apps from localStorage
        const savedFavorites = localStorage.getItem(`favorites_${user.id || user.email}`);
        if (savedFavorites) {
          setFavoriteApps(JSON.parse(savedFavorites));
        }
      }

      setLoading(false);
    };

    const timer = setTimeout(checkAuth, 100);
    return () => clearTimeout(timer);
  }, [router]);

  // Hàm lấy tất cả navigation items (bao gồm cả children trong groups)
  const getAllNavigationItems = (items: NavigationItem[]): NavigationItem[] => {
    const allItems: NavigationItem[] = [];

    items.forEach(item => {
      // Thêm item chính (trừ khi là group)
      if (!item.isGroup) {
        allItems.push(item);
      }

      // Thêm children nếu có
      if (item.children) {
        allItems.push(...item.children);
      }
    });

    return allItems;
  };

  // Hàm lấy tất cả items có dashboard: true, đang bật theo Feature Flags và user có quyền xem
  const getAllDashboardItems = useMemo(() => {
    const dashboardItems: NavigationItem[] = [];
    const activeNavigation = filterNavigationByFeatures(navigation, isFeatureEnabled);

    activeNavigation.forEach(item => {
      // Kiểm tra item chính
      if (item.dashboard && !item.isGroup && (isAdmin || userPermissions.includes(item.name))) {
        dashboardItems.push(item);
      }

      // Kiểm tra children
      if (item.children) {
        item.children.forEach(child => {
          if (child.dashboard && (isAdmin || userPermissions.includes(child.name))) {
            dashboardItems.push(child);
          }
        });
      }
    });

    return dashboardItems;
  }, [isAdmin, userPermissions, isFeatureEnabled]);

  // Filter items based on search term
  const filteredItems = useMemo(() => {
    if (!searchTerm) return getAllDashboardItems;
    
    return getAllDashboardItems.filter(item =>
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }, [getAllDashboardItems, searchTerm]);

  // Separate favorite and regular items
  const { favoriteItems, regularItems } = useMemo(() => {
    const favorites = filteredItems.filter(item => favoriteApps.includes(item.name));
    const regular = filteredItems.filter(item => !favoriteApps.includes(item.name));
    return { favoriteItems: favorites, regularItems: regular };
  }, [filteredItems, favoriteApps]);

  // Toggle favorite
  const toggleFavorite = (itemName: string) => {
    const newFavorites = favoriteApps.includes(itemName)
      ? favoriteApps.filter(name => name !== itemName)
      : [...favoriteApps, itemName];
    
    setFavoriteApps(newFavorites);
    
    // Save to localStorage
    if (userData) {
      localStorage.setItem(`favorites_${userData.id || userData.email}`, JSON.stringify(newFavorites));
    }
  };

  const getModuleAccentColors = (item: NavigationItem) => {
    const href = item.href || '';
    if (href.startsWith('/pos') || href.startsWith('/orders') || href.startsWith('/tables')) {
      return {
        bg: 'bg-theme-soft',
        border: 'border-theme-subtle',
        iconText: 'text-theme-primary',
      };
    }
    if (href.startsWith('/menu') || href.startsWith('/inventory') || href.startsWith('/manufacturing')) {
      return {
        bg: 'bg-theme-soft',
        border: 'border-theme-subtle',
        iconText: 'text-theme-accent',
      };
    }
    return {
      bg: 'bg-stone-100 dark:bg-slate-800',
      border: 'border-theme-subtle',
      iconText: 'text-stone-900 dark:text-slate-200',
    };
  };

  const renderAppCard = (item: NavigationItem, isFavorite = false) => {
    const accent = getModuleAccentColors(item);
    
    if (viewMode === 'list') {
      return (
        <div
          key={`${item.name}-${item.href}`}
          className="flex items-center p-4 bg-white dark:bg-slate-900 rounded-theme-card border border-theme-subtle hover:border-theme-primary shadow-theme-card transition-colors duration-200 group"
        >
          <div 
            className={cn(
              "w-10 h-10 border flex items-center justify-center mr-4 transition-colors",
              activeTheme.iconContainerClass,
              accent.bg,
              accent.border,
              accent.iconText
            )}
          >
            <ThemeIcon href={item.href} itemName={item.name} className="w-5 h-5" />
          </div>
          
          <div className="flex-1 min-w-0">
            <Link href={item.href || '#'} className="block">
              <h3 className="font-semibold text-stone-900 dark:text-white group-hover:text-theme-primary transition-colors">
                {item.name}
              </h3>
              {item.description && (
                <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5 truncate">{item.description}</p>
              )}
            </Link>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              aria-label={isFavorite ? `Bỏ yêu thích ${item.name}` : `Thêm ${item.name} vào yêu thích`}
              onClick={() => toggleFavorite(item.name)}
              className={cn(
                "p-2 rounded-lg transition-colors",
                isFavorite 
                  ? "text-amber-600 hover:text-amber-700" 
                  : "text-stone-400 hover:text-amber-600"
              )}
            >
              <Star className={cn("w-4 h-4", isFavorite && "fill-current")} />
            </button>
          </div>
        </div>
      );
    }

    // Grid view — Unified Theme Tactile Cards (Synced with activeTheme radius, shadow & ThemeIcon)
    return (
      <div key={`${item.name}-${item.href}`} className="relative group">
        <Link
          href={item.href || '#'}
          className="flex flex-col items-center p-4 bg-white dark:bg-slate-900 rounded-theme-card border border-theme-subtle hover:border-theme-primary shadow-theme-card transition-colors duration-200 h-full"
        >
          <div 
            className={cn(
              "w-12 h-12 border flex items-center justify-center mb-3 relative transition-colors",
              activeTheme.iconContainerClass,
              accent.bg,
              accent.border,
              accent.iconText
            )}
          >
            <ThemeIcon href={item.href} itemName={item.name} className="w-6 h-6" />
          </div>
          <span className="text-sm font-semibold text-stone-800 dark:text-slate-100 text-center leading-tight group-hover:text-theme-primary transition-colors">
            {item.name}
          </span>
          {item.description && (
            <span className="text-xs text-stone-500 dark:text-slate-400 text-center mt-1 line-clamp-2">
              {item.description}
            </span>
          )}
        </Link>
        
        <button
          type="button"
          aria-label={isFavorite ? `Bỏ yêu thích ${item.name}` : `Thêm ${item.name} vào yêu thích`}
          onClick={() => toggleFavorite(item.name)}
          className={cn(
            "absolute top-2 right-2 p-1.5 rounded-lg transition-opacity opacity-0 group-hover:opacity-100",
            isFavorite 
              ? "text-amber-600 opacity-100" 
              : "text-stone-400 hover:text-amber-600"
          )}
        >
          <Star className={cn("w-4 h-4", isFavorite && "fill-current")} />
        </button>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="h-[calc(100vh-2rem)] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 mx-auto">
      {/* Search and Controls */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 mb-1">Tất cả ứng dụng</h2>
          <p className="text-sm text-gray-500">
            {filteredItems.length} ứng dụng
            {!isAdmin && (
              <span className="ml-2 text-xs text-blue-600">
                (theo quyền của bạn)
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Tìm kiếm ứng dụng..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            />
          </div>

          {/* View Mode Toggle */}
          <div className="flex rounded-lg border border-stone-300 dark:border-slate-700 overflow-hidden">
            <button
              type="button"
              aria-label="Chế độ xem dạng lưới"
              onClick={() => setViewMode('grid')}
              className={cn(
                "p-2 transition-colors",
                viewMode === 'grid' 
                  ? "bg-theme-primary text-white" 
                  : "text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800"
              )}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Chế độ xem dạng danh sách"
              onClick={() => setViewMode('list')}
              className={cn(
                "p-2 transition-colors",
                viewMode === 'list' 
                  ? "bg-theme-primary text-white" 
                  : "text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800"
              )}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 4-Card Shift Command Center - Chỉ hiển thị cho Admin */}
      {isAdmin && (
        <div className="mb-8">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-theme-primary" />
              <h3 className="font-bold text-stone-900 dark:text-white">Trung tâm Điều hành Ca (Shift Command Center)</h3>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {liveMetrics.loaded
                ? isBomEnabled
                  ? `● BOM phủ ${liveMetrics.productsCount > 0 ? Math.round((liveMetrics.bomProductsCount / liveMetrics.productsCount) * 100) : 0}% (${liveMetrics.bomProductsCount}/${liveMetrics.productsCount} món)`
                  : `● Thực đơn sẵn sàng (${liveMetrics.productsCount} món)`
                : '● Đang đồng bộ CSDL...'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <TodayOrdersCard />

            <Link
              href="/pos"
              className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-stone-200/90 dark:border-slate-800 hover:border-[#9A3412]/50 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  Quầy POS &amp; Phục vụ
                </span>
                <span className="p-2 rounded-lg bg-[#9A3412]/10 text-[#9A3412] dark:text-amber-400">
                  <Zap className="w-4 h-4" />
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold text-stone-900 dark:text-white num-tabular">
                  {liveMetrics.loaded
                    ? isQrEnabled
                      ? `${liveMetrics.tablesCount} Bàn & QR`
                      : `${liveMetrics.tablesCount} Bàn phục vụ`
                    : '...'}
                </div>
                <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                  {isQrEnabled
                    ? 'Đồng bộ giỏ hàng OCC đa thiết bị & điều phối KDS tức thì'
                    : 'Đồng bộ giỏ hàng bán tại quầy & quản lý trạng thái bàn'}
                </p>
              </div>
            </Link>

            <Link
              href={isBomEnabled ? '/menu/cauhinhnguyenlieu' : '/menu/products'}
              className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-stone-200/90 dark:border-slate-800 hover:border-[#15803D]/50 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  {isBomEnabled ? 'Định mức BOM & Giá vốn' : 'Thực đơn & Sản phẩm'}
                </span>
                <span className="p-2 rounded-lg bg-[#15803D]/10 text-[#15803D] dark:text-emerald-400">
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold text-[#15803D] dark:text-emerald-400 num-tabular">
                  {liveMetrics.loaded
                    ? isBomEnabled
                      ? `${liveMetrics.productsCount} Món • ${liveMetrics.bomCount} BOM`
                      : `${liveMetrics.productsCount} Món đang bán`
                    : '...'}
                </div>
                <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                  {isBomEnabled
                    ? 'Trừ kho BOM nguyên tử (ACID) & phân tích biên lợi nhuận gộp'
                    : 'Quản lý danh mục đồ uống, đơn giá và trạng thái kinh doanh'}
                </p>
              </div>
            </Link>

            <Link
              href="/settings/appearance"
              className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-stone-200/90 dark:border-slate-800 hover:border-stone-400 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  Giao diện &amp; Hạ tầng
                </span>
                <span className="p-2 rounded-lg bg-stone-100 dark:bg-slate-800 text-stone-800 dark:text-slate-200">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold text-stone-900 dark:text-white num-tabular">
                  Concept A / B
                </div>
                <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                  Chuyển đổi 1-Click Specialty Tea &amp; Modern Slate ERP
                </p>
              </div>
            </Link>
          </div>
        </div>
      )}

      {/* Applications */}
      {filteredItems.length > 0 ? (
        <div className="space-y-6">
          {/* Favorite Apps */}
          {favoriteItems.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Star className="w-5 h-5 text-yellow-500 fill-current" />
                <h3 className="font-medium text-gray-800">Ứng dụng yêu thích</h3>
              </div>
              <div className={cn(
                viewMode === 'grid' 
                  ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-4"
                  : "space-y-3"
              )}>
                {favoriteItems.map(item => renderAppCard(item, true))}
              </div>
            </div>
          )}

          {/* Regular Apps */}
          {regularItems.length > 0 && (
            <div>
              {favoriteItems.length > 0 && (
                <div className="flex items-center gap-2 mb-4">
                  <Settings className="w-5 h-5 text-gray-500" />
                  <h3 className="font-medium text-gray-800">Tất cả ứng dụng</h3>
                </div>
              )}
              <div className={cn(
                viewMode === 'grid' 
                  ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-4"
                  : "space-y-3"
              )}>
                {regularItems.map(item => renderAppCard(item, false))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-12">
          <div className="text-gray-400 mb-4">
            {searchTerm ? <Search className="w-16 h-16 mx-auto" /> : <Clock className="w-16 h-16 mx-auto" />}
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            {searchTerm ? 'Không tìm thấy ứng dụng' : 'Không có ứng dụng nào'}
          </h3>
          <p className="text-gray-500 text-sm">
            {searchTerm 
              ? `Không có ứng dụng nào khớp với "${searchTerm}"`
              : 'Bạn chưa có quyền truy cập vào ứng dụng nào. Liên hệ quản trị viên để được cấp quyền.'
            }
          </p>
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="mt-4 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
            >
              Xóa tìm kiếm
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default DashboardPage;