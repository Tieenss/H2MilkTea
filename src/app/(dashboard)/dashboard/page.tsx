'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import authUtils from '@/utils/authUtils';
import { navigation, NavigationItem } from '@/lib/navigation';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';
import { useTodayOrdersContext } from '@/context/TodayOrdersContext';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  TrendingUp,
  UtensilsCrossed,
  ArrowUpRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThemeIcon, useActiveTheme } from '@/components/ThemeIcon';

const ACTIVE_TABLES_CACHE_KEY = 'h2_dashboard_active_tables_v1';
const TABLES_MAP_CACHE_KEY = 'h2_dashboard_tables_map_v1';
const TABLES_MAP_TTL_MS = 10 * 60 * 1000; // 10 phút cache tên bàn để tránh gọi getAllBan() mỗi lần mở trang
const POS_ACTIVE_TABLE_STORAGE_KEY = 'h2_pos_active_table_id';

const PRIMARY_HREFS = [
  '/pos',
  '/kitchen',
  '/orders',
  '/tables',
  '/khachhang',
  '/reports',
  '/reports/sales',
];

const currencyFormatter = new Intl.NumberFormat('vi-VN');

interface RawCartItem {
  quantity?: number;
  price?: number;
  unitPrice?: number;
  toppingPrice?: number;
  sizeAdjust?: number;
  totalPrice?: number;
}

interface RawCartDraft {
  table_id?: string;
  cart?: RawCartItem[];
  updated_at?: string;
}

interface ServingTableSummary {
  tableId: string;
  tableName: string;
  itemCount: number;
  estimatedTotal: number;
  updatedAt?: string;
}

interface TablesMapCache {
  updatedAt: number;
  map: Record<string, string>;
}

function getAllNavigationItems(items: NavigationItem[]): NavigationItem[] {
  const allItems: NavigationItem[] = [];
  items.forEach((item) => {
    if (!item.isGroup) {
      allItems.push(item);
    }
    if (item.children) {
      allItems.push(...item.children);
    }
  });
  return allItems;
}

function estimateCartTotal(cart: RawCartItem[]): number {
  return cart.reduce((sum, item) => {
    const qty = Math.max(1, Number(item?.quantity) || 1);
    const totalPrice = Number(item?.totalPrice);
    if (Number.isFinite(totalPrice) && totalPrice > 0) {
      return sum + totalPrice;
    }
    const price = Number(item?.price);
    if (Number.isFinite(price) && price > 0) {
      // item.price từ POS (useCart.ts) đã bao gồm sizeAdjust + toppingPrice
      return sum + price * qty;
    }
    const unit = Number(item?.unitPrice) || 0;
    const extras = (Number(item?.toppingPrice) || 0) + (Number(item?.sizeAdjust) || 0);
    return sum + (unit + extras) * qty;
  }, 0);
}

function formatRelativeMinutes(iso?: string): string {
  if (!iso) return 'Đang mở';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Đang mở';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Vừa cập nhật';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `${hours}g ${mins}p trước` : `${hours} giờ trước`;
}

function readCachedTablesMap(): TablesMapCache | null {
  try {
    const raw = localStorage.getItem(TABLES_MAP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TablesMapCache;
    if (parsed && typeof parsed.updatedAt === 'number' && parsed.map && typeof parsed.map === 'object') {
      return parsed;
    }
  } catch {
    // Bỏ qua lỗi đọc cache
  }
  return null;
}

function readCachedActiveTables(): ServingTableSummary[] {
  try {
    const raw = localStorage.getItem(ACTIVE_TABLES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function resolveTableDisplayName(tableId: string, nameMap: Record<string, string>): string {
  if (tableId === 'Khách mua về') return 'Mua về';
  return nameMap[tableId] || tableId;
}

const DashboardPage = () => {
  const router = useRouter();
  const activeTheme = useActiveTheme();
  const { isFeatureEnabled } = useFeatureFlags();
  const { todayOrdersCount, todayRevenue, loading: ordersLoading, refetch: refetchOrders } = useTodayOrdersContext();

  const [authReady, setAuthReady] = useState(false);
  const [userPermissions, setUserPermissions] = useState<string[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canViewRevenue, setCanViewRevenue] = useState(false);
  const [userData, setUserData] = useState<Record<string, unknown> | null>(null);

  const [servingTables, setServingTables] = useState<ServingTableSummary[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesRefreshing, setTablesRefreshing] = useState(false);

  const [showAllApps, setShowAllApps] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [favoriteApps, setFavoriteApps] = useState<string[]>([]);
  const [todayLabel, setTodayLabel] = useState('');

  // Kiểm tra đăng nhập & nạp cache tức thì (không delay setTimeout)
  useEffect(() => {
    setTodayLabel(
      new Intl.DateTimeFormat('vi-VN', {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date())
    );

    if (!authUtils.isAuthenticated()) {
      router.push('/?returnUrl=/dashboard');
      return;
    }

    const user = authUtils.getUserData();
    if (user) {
      setUserData(user);
      const permissions = String(user['Quyền View'] || '');
      const userRole = String(user['Phân quyền'] || '');
      const adminFlag = userRole === 'Admin';
      setIsAdmin(adminFlag);
      setCanViewRevenue(adminFlag || userRole === 'Quản lý');

      if (adminFlag) {
        const allItems = getAllNavigationItems(navigation);
        setUserPermissions(allItems.map((nav) => nav.name));
      } else {
        const permissionList = permissions
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        setUserPermissions(permissionList);
      }

      try {
        const savedFavorites = localStorage.getItem(`favorites_${user.id || user.email}`);
        if (savedFavorites) {
          const parsed = JSON.parse(savedFavorites);
          if (Array.isArray(parsed)) setFavoriteApps(parsed);
        }
      } catch {
        // Bỏ qua lỗi đọc favorites
      }
    }

    // Stale-While-Revalidate: hiển thị ngay danh sách bàn đã cache (0ms)
    const cachedTables = readCachedActiveTables();
    if (cachedTables.length > 0) {
      setServingTables(cachedTables);
      setTablesLoading(false);
    }

    setAuthReady(true);
  }, [router]);

  const loadServingTables = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setTablesRefreshing(true);
    }

    try {
      const response = await fetch('/api/pos/cart-draft', {
        method: 'GET',
        cache: 'no-store',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = await response.json();
      const drafts: RawCartDraft[] = Array.isArray(payload?.drafts) ? payload.drafts : [];
      const activeDrafts = drafts.filter(
        (draft) =>
          typeof draft?.table_id === 'string' &&
          draft.table_id.trim().length > 0 &&
          Array.isArray(draft?.cart) &&
          draft.cart.length > 0
      );

      // Chỉ gọi getAllBan() nếu cache tên bàn chưa có, đã cũ (>10 phút), hoặc có bàn lạ
      const mapCache = readCachedTablesMap();
      let nameMap = mapCache?.map || {};
      const isMapStale = !mapCache || Date.now() - mapCache.updatedAt > TABLES_MAP_TTL_MS;
      const hasUnknownTable = activeDrafts.some(
        (draft) => draft.table_id && draft.table_id !== 'Khách mua về' && !nameMap[draft.table_id]
      );

      if (activeDrafts.length > 0 && (isMapStale || hasUnknownTable)) {
        try {
          const tablesRes = await authUtils.getAllBan();
          const tables = Array.isArray(tablesRes) ? tablesRes : [];
          const nextMap: Record<string, string> = {};
          tables.forEach((t: Record<string, unknown>) => {
            const id = String(t?.IDBAN || '').trim();
            const name = String(t?.['Tên bàn'] || t?.IDBAN || '').trim();
            if (id) nextMap[id] = name || id;
          });
          nameMap = nextMap;
          localStorage.setItem(
            TABLES_MAP_CACHE_KEY,
            JSON.stringify({ updatedAt: Date.now(), map: nextMap })
          );
        } catch {
          // Fallback về ID bàn nếu chưa lấy được danh sách tên bàn
        }
      }

      const summaries: ServingTableSummary[] = activeDrafts
        .map((draft) => {
          const tableId = String(draft.table_id).trim();
          const cart = Array.isArray(draft.cart) ? draft.cart : [];
          const itemCount = cart.reduce((sum, item) => sum + Math.max(1, Number(item?.quantity) || 1), 0);
          return {
            tableId,
            tableName: resolveTableDisplayName(tableId, nameMap),
            itemCount,
            estimatedTotal: estimateCartTotal(cart),
            updatedAt: draft.updated_at,
          };
        })
        .sort((a, b) => {
          const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
          const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
          return tb - ta;
        });

      setServingTables(summaries);
      try {
        localStorage.setItem(ACTIVE_TABLES_CACHE_KEY, JSON.stringify(summaries));
      } catch {
        // Bỏ qua lỗi ghi cache
      }
    } catch {
      // Giữ nguyên cache hiện tại nếu mất mạng tạm thời
    } finally {
      setTablesLoading(false);
      setTablesRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    loadServingTables(false);
  }, [authReady, loadServingTables]);

  const handleOpenServingTable = useCallback((tableId: string) => {
    try {
      localStorage.setItem(POS_ACTIVE_TABLE_STORAGE_KEY, tableId);
    } catch {
      // Bỏ qua lỗi storage
    }
  }, []);

  const handleRefreshAll = useCallback(() => {
    loadServingTables(true);
    refetchOrders();
  }, [loadServingTables, refetchOrders]);

  // Lọc toàn bộ ứng dụng theo feature flags & quyền
  const allDashboardItems = useMemo(() => {
    const dashboardItems: NavigationItem[] = [];
    const isKitchenEnabled = isFeatureEnabled('pos_kitchen_print');

    navigation.forEach((item) => {
      if (!isKitchenEnabled && item.href === '/kitchen') return;
      if (item.dashboard && !item.isGroup && item.href !== '/dashboard' && (isAdmin || userPermissions.includes(item.name))) {
        dashboardItems.push(item);
      }
      if (item.children) {
        item.children.forEach((child) => {
          if (!isKitchenEnabled && child.href === '/kitchen') return;
          if (child.dashboard && child.href !== '/dashboard' && (isAdmin || userPermissions.includes(child.name))) {
            dashboardItems.push(child);
          }
        });
      }
    });

    return dashboardItems;
  }, [isAdmin, userPermissions, isFeatureEnabled]);

  // Tối đa 6 chức năng chính luôn hiển thị ngay
  const primaryApps = useMemo(() => {
    const picked: NavigationItem[] = [];
    const seen = new Set<string>();

    for (const href of PRIMARY_HREFS) {
      if (picked.length >= 6) break;
      const found = allDashboardItems.find((item) => item.href === href);
      if (found && !seen.has(found.name)) {
        seen.add(found.name);
        picked.push(found);
      }
    }

    if (picked.length < 6) {
      for (const item of allDashboardItems) {
        if (picked.length >= 6) break;
        if (!seen.has(item.name) && (item.section === 'core' || favoriteApps.includes(item.name))) {
          seen.add(item.name);
          picked.push(item);
        }
      }
    }

    return picked;
  }, [allDashboardItems, favoriteApps]);

  // Các chức năng phụ ẩn mặc định (chỉ mount khi bấm mở rộng hoặc tìm kiếm)
  const secondaryApps = useMemo(() => {
    const primaryNames = new Set(primaryApps.map((item) => item.name));
    return allDashboardItems.filter((item) => !primaryNames.has(item.name));
  }, [allDashboardItems, primaryApps]);

  // Các chức năng phụ đã được gắn sao → ghim lên khu vực Truy cập nhanh
  const pinnedSecondaryApps = useMemo(
    () => secondaryApps.filter((item) => favoriteApps.includes(item.name)),
    [secondaryApps, favoriteApps]
  );

  const trimmedSearch = searchTerm.trim().toLowerCase();
  const visibleSecondaryApps = useMemo(() => {
    if (!trimmedSearch) return secondaryApps;
    return allDashboardItems.filter(
      (item) =>
        item.name.toLowerCase().includes(trimmedSearch) ||
        (item.description && item.description.toLowerCase().includes(trimmedSearch))
    );
  }, [allDashboardItems, secondaryApps, trimmedSearch]);

  const isExpanded = showAllApps || trimmedSearch.length > 0;

  const totalPendingRevenue = useMemo(
    () => servingTables.reduce((sum, t) => sum + t.estimatedTotal, 0),
    [servingTables]
  );

  const averageOrderValue = useMemo(() => {
    if (!todayOrdersCount || todayOrdersCount <= 0) return 0;
    return Math.round(todayRevenue / todayOrdersCount);
  }, [todayOrdersCount, todayRevenue]);

  const toggleFavorite = useCallback(
    (itemName: string) => {
      setFavoriteApps((prev) => {
        const next = prev.includes(itemName)
          ? prev.filter((name) => name !== itemName)
          : [...prev, itemName];
        if (userData) {
          try {
            localStorage.setItem(`favorites_${userData.id || userData.email}`, JSON.stringify(next));
          } catch {
            // Bỏ qua lỗi ghi storage
          }
        }
        return next;
      });
    },
    [userData]
  );

  const renderAppTile = (item: NavigationItem, compact = false) => {
    const isFav = favoriteApps.includes(item.name);
    return (
      <div key={`${item.name}-${item.href}`} className="relative group">
        <Link
          href={item.href || '#'}
          className={cn(
            'flex items-center gap-3 h-full bg-white dark:bg-slate-900 rounded-theme-card border border-theme-subtle hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors',
            compact ? 'p-3' : 'p-3.5'
          )}
        >
          <div
            className={cn(
              'w-10 h-10 shrink-0 border flex items-center justify-center bg-theme-soft border-theme-subtle text-theme-primary',
              activeTheme.iconContainerClass
            )}
          >
            <ThemeIcon href={item.href} itemName={item.name} className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className={cn('min-w-0 flex-1', !compact && 'pr-6')}>
            <div
              className={cn(
                'text-sm font-semibold text-stone-900 dark:text-slate-100 group-hover:text-theme-primary transition-colors',
                compact ? 'leading-snug line-clamp-2 break-words' : 'truncate'
              )}
            >
              {item.name}
            </div>
            {!compact && item.description && (
              <p className="text-xs text-stone-500 dark:text-slate-400 truncate mt-0.5">
                {item.description}
              </p>
            )}
          </div>
        </Link>

        {!compact && (
          <button
            type="button"
            aria-label={isFav ? `Bỏ yêu thích ${item.name}` : `Thêm ${item.name} vào yêu thích`}
            onClick={() => toggleFavorite(item.name)}
            className={cn(
              'absolute top-2.5 right-2.5 p-1.5 rounded-lg transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary',
              isFav
                ? 'text-amber-500 opacity-100'
                : 'text-stone-400 hover:text-amber-500 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100'
            )}
          >
            <Star className={cn('w-4 h-4', isFav && 'fill-current')} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 mx-auto max-w-7xl">
      {/* Header gọn & hành động chính */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-white tracking-tight">
            Tổng quan ca hôm nay
          </h1>
          <p className="text-sm text-stone-500 dark:text-slate-400 mt-0.5 capitalize">
            {todayLabel || 'Đang tải…'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefreshAll}
            aria-label="Làm mới số liệu hôm nay"
            disabled={tablesRefreshing}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors disabled:opacity-60"
          >
            <RefreshCw className={cn('w-4 h-4', tablesRefreshing && 'animate-spin')} aria-hidden="true" />
            <span className="hidden sm:inline">Làm mới</span>
          </button>

          <Link
            href="/tables"
            className="inline-flex items-center justify-center px-3.5 py-2 text-sm font-medium rounded-lg border border-theme-subtle bg-white dark:bg-slate-900 text-stone-800 dark:text-slate-100 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
          >
            Sơ đồ bàn
          </Link>

          <Link
            href="/pos"
            className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold rounded-lg bg-theme-primary text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-theme-primary transition-opacity"
          >
            Mở POS
          </Link>
        </div>
      </header>

      {/* 3 KPI cốt lõi (không jargon kỹ thuật) */}
      <section aria-label="Tóm tắt doanh thu và phục vụ hôm nay" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          href={canViewRevenue ? '/reports' : '/orders'}
          className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-theme-card border border-theme-subtle hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-stone-600 dark:text-slate-300">
              {canViewRevenue ? 'Doanh thu hôm nay' : 'Tình trạng ca'}
            </span>
            <TrendingUp className="w-4 h-4 text-theme-primary" aria-hidden="true" />
          </div>
          {ordersLoading && todayRevenue === 0 ? (
            <div className="h-8 w-32 rounded bg-stone-200 dark:bg-slate-800 animate-pulse" />
          ) : canViewRevenue ? (
            <>
              <div className="text-2xl font-bold text-stone-900 dark:text-white tabular-nums">
                {currencyFormatter.format(Math.round(todayRevenue))} ₫
              </div>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1 tabular-nums">
                {averageOrderValue > 0
                  ? `Trung bình ${currencyFormatter.format(averageOrderValue)} ₫ / đơn`
                  : 'Chưa phát sinh đơn thanh toán'}
              </p>
            </>
          ) : (
            <>
              <div className="text-2xl font-bold text-stone-900 dark:text-white">Đang mở ca</div>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                Xem chi tiết đơn trong mục Đơn hàng
              </p>
            </>
          )}
        </Link>

        <Link
          href="/orders"
          className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-theme-card border border-theme-subtle hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-stone-600 dark:text-slate-300">
              Đơn hàng hôm nay
            </span>
            <ShoppingBag className="w-4 h-4 text-theme-primary" aria-hidden="true" />
          </div>
          {ordersLoading && todayOrdersCount === 0 ? (
            <div className="h-8 w-20 rounded bg-stone-200 dark:bg-slate-800 animate-pulse" />
          ) : (
            <>
              <div className="text-2xl font-bold text-stone-900 dark:text-white tabular-nums">
                {currencyFormatter.format(todayOrdersCount)} đơn
              </div>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                Bấm để tra cứu lịch sử hóa đơn
              </p>
            </>
          )}
        </Link>

        <Link
          href="/tables"
          className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-theme-card border border-theme-subtle hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-stone-600 dark:text-slate-300">
              Bàn đang phục vụ
            </span>
            <Coffee className="w-4 h-4 text-theme-primary" aria-hidden="true" />
          </div>
          {tablesLoading ? (
            <div className="h-8 w-24 rounded bg-stone-200 dark:bg-slate-800 animate-pulse" />
          ) : (
            <>
              <div className="text-2xl font-bold text-stone-900 dark:text-white tabular-nums">
                {servingTables.length} bàn
              </div>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1 tabular-nums">
                {servingTables.length > 0 && canViewRevenue
                  ? `Tạm tính ${currencyFormatter.format(Math.round(totalPendingRevenue))} ₫`
                  : servingTables.length > 0
                  ? 'Bấm vào bàn bên dưới để mở đơn'
                  : 'Tất cả các bàn đang trống'}
              </p>
            </>
          )}
        </Link>
      </section>

      {/* Trọng tâm: Danh sách bàn đang phục vụ */}
      <section
        aria-label="Các bàn đang phục vụ"
        className="bg-white dark:bg-slate-900 rounded-theme-card border border-theme-subtle p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-stone-900 dark:text-white">
              Bàn đang phục vụ
            </h2>
            {!tablesLoading && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-theme-soft text-theme-primary tabular-nums">
                {servingTables.length}
              </span>
            )}
          </div>
          <Link
            href="/pos"
            className="inline-flex items-center gap-1 text-xs font-medium text-theme-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary rounded"
          >
            Vào quầy POS
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {tablesLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-24 rounded-xl bg-stone-100 dark:bg-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : servingTables.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {servingTables.map((table) => (
              <Link
                key={table.tableId}
                href="/pos"
                onClick={() => handleOpenServingTable(table.tableId)}
                className="p-3.5 rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-bold text-stone-900 dark:text-white truncate">
                    {table.tableName}
                  </span>
                  <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-white/90 dark:bg-slate-900 text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                    {table.itemCount} món
                  </span>
                </div>

                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-stone-800 dark:text-slate-100 tabular-nums">
                    {canViewRevenue
                      ? table.estimatedTotal > 0
                        ? `${currencyFormatter.format(Math.round(table.estimatedTotal))} ₫`
                        : 'Đang gọi món'
                      : 'Đang phục vụ'}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-stone-500 dark:text-slate-400">
                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{formatRelativeMinutes(table.updatedAt)}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-6 px-4 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-dashed border-stone-200 dark:border-slate-700">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <div className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-theme-subtle flex items-center justify-center text-stone-500 shrink-0">
                <UtensilsCrossed className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium text-stone-800 dark:text-slate-100">
                  Hiện chưa có bàn nào đang phục vụ
                </p>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  Khi có khách ngồi tại bàn hoặc đặt QR, bàn sẽ tự hiện ở đây.
                </p>
              </div>
            </div>
            <Link
              href="/pos"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-theme-primary text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-opacity shrink-0"
            >
              Tạo đơn tại quầy
            </Link>
          </div>
        )}
      </section>

      {/* Lối tắt chức năng chính (tối đa 6 mục) */}
      <section aria-label="Chức năng chính" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-900 dark:text-white">
            Truy cập nhanh
          </h2>
          {canViewRevenue && (
            <Link
              href="/reports/sales"
              className="text-xs font-medium text-theme-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary rounded"
            >
              Xem biểu đồ doanh thu
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6 gap-3">
          {primaryApps.map((item) => renderAppTile(item, true))}
        </div>

        {pinnedSecondaryApps.length > 0 && (
          <div className="pt-1 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-slate-400">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-current" aria-hidden="true" />
              <span>Đã ghim yêu thích</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {pinnedSecondaryApps.map((item) => renderAppTile(item, false))}
            </div>
          </div>
        )}
      </section>

      {/* Các chức năng phụ ẩn mặc định để giảm nhiễu & giảm DOM */}
      {secondaryApps.length > 0 && (
        <section aria-label="Các chức năng khác" className="pt-2 border-t border-theme-subtle space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setShowAllApps((prev) => !prev)}
              className="inline-flex items-center gap-2 text-sm font-medium text-stone-700 dark:text-slate-200 hover:text-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary rounded-lg py-1"
            >
              {isExpanded ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isExpanded
                  ? 'Ẩn các chức năng khác'
                  : `Xem tất cả chức năng khác (${secondaryApps.length})`}
              </span>
            </button>

            <div className="relative w-full sm:w-64">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 w-4 h-4"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Tìm kiếm chức năng"
                placeholder="Tìm nhanh chức năng…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                autoComplete="off"
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-theme-subtle bg-white dark:bg-slate-900 text-stone-900 dark:text-slate-100 placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary"
              />
            </div>
          </div>

          {isExpanded &&
            (visibleSecondaryApps.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {visibleSecondaryApps.map((item) => renderAppTile(item, false))}
              </div>
            ) : (
              <div className="text-center py-6 text-sm text-stone-500 dark:text-slate-400">
                Không tìm thấy chức năng khớp với “{searchTerm}”.{' '}
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="text-theme-primary font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary rounded"
                >
                  Xóa tìm kiếm
                </button>
              </div>
            ))}
        </section>
      )}
    </div>
  );
};

export default DashboardPage;
