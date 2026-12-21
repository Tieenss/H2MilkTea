'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Monitor,
  ChefHat,
  ReceiptText,
  Menu,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTodayOrdersContext } from '@/context/TodayOrdersContext';
import { createClient } from '@/lib/supabase/client';

interface MobileBottomNavProps {
  onOpenMenu: () => void;
}

const MOBILE_NAV_ITEMS = [
  { key: 'dashboard', label: 'Trang chủ', href: '/dashboard', icon: Home },
  { key: 'pos', label: 'POS', href: '/pos', icon: Monitor },
  { key: 'kitchen', label: 'Bếp', href: '/kitchen', icon: ChefHat },
  { key: 'orders', label: 'Đơn hàng', href: '/orders', icon: ReceiptText },
] as const;

function isDemoKitchenOrder(order: Record<string, unknown>): boolean {
  const id = String(order?.id || '').toUpperCase();
  return (
    Boolean(order?.isSample) ||
    id.startsWith('MO-') ||
    id.startsWith('#MO-') ||
    id.startsWith('KDS-') ||
    id.startsWith('DEMO-')
  );
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ onOpenMenu }) => {
  const pathname = usePathname();
  const { unreadOrdersCount } = useTodayOrdersContext();
  const [posPendingCount, setPosPendingCount] = useState(0);
  const [kitchenPendingCount, setKitchenPendingCount] = useState(0);

  const fetchPendingBadges = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    try {
      const [draftsRes, kitchenRes] = await Promise.all([
        fetch('/api/pos/cart-draft', { cache: 'no-store' }).catch(() => null),
        fetch('/api/kitchen/orders', { cache: 'no-store' }).catch(() => null),
      ]);

      if (draftsRes && draftsRes.ok) {
        const draftsData = await draftsRes.json();
        const drafts = Array.isArray(draftsData?.drafts) ? draftsData.drafts : [];
        const activeTablesCount = drafts.filter(
          (d: Record<string, unknown>) =>
            typeof d?.table_id === 'string' &&
            d.table_id.trim().length > 0 &&
            Array.isArray(d?.cart) &&
            d.cart.length > 0
        ).length;
        setPosPendingCount(activeTablesCount);
      }

      if (kitchenRes && kitchenRes.ok) {
        const kitchenData = await kitchenRes.json();
        const orders = Array.isArray(kitchenData?.orders) ? kitchenData.orders : [];
        const pendingKitchen = orders.filter((o: Record<string, unknown>) => {
          if (isDemoKitchenOrder(o)) return false;
          const st = String(o?.status || 'pending').toLowerCase();
          return st !== 'served' && st !== 'completed' && st !== 'ready' && st !== 'cancelled';
        }).length;
        setKitchenPendingCount(pendingKitchen);
      }
    } catch {
      // Giữ nguyên số hiện tại nếu mất mạng tạm thời
    }
  }, []);

  useEffect(() => {
    fetchPendingBadges();

    const interval = setInterval(fetchPendingBadges, 20000);
    const handleFocus = () => fetchPendingBadges();
    window.addEventListener('focus', handleFocus);

    let cleanupChannel: (() => void) | null = null;
    try {
      const supabase = createClient();
      const channel = supabase
        .channel('h2:global-pos-sync')
        .on('broadcast', { event: 'global_cart_draft_updated' }, () => {
          fetchPendingBadges();
        })
        .subscribe();
      cleanupChannel = () => {
        void supabase.removeChannel(channel);
      };
    } catch {
      // Bỏ qua nếu chưa khởi tạo Supabase realtime
    }

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      cleanupChannel?.();
    };
  }, [fetchPendingBadges, pathname]);

  const getBadgeCount = (key: (typeof MOBILE_NAV_ITEMS)[number]['key']): number => {
    if (key === 'pos') return posPendingCount;
    if (key === 'kitchen') return kitchenPendingCount;
    if (key === 'orders') return unreadOrdersCount;
    return 0;
  };

  return (
    <nav
      aria-label="Điều hướng nhanh trên điện thoại"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-t border-stone-200 dark:border-slate-800 pb-safe shadow-[0_-2px_10px_rgba(0,0,0,0.06)]"
    >
      <div className="grid grid-cols-5 h-14">
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href ||
            (item.href !== '/dashboard' && pathname?.startsWith(`${item.href}/`));
          const badgeCount = getBadgeCount(item.key);
          const hasAlert = badgeCount > 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              aria-label={hasAlert ? `${item.label}, có ${badgeCount} mục chưa xử lý` : item.label}
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-theme-primary',
                isActive
                  ? 'text-theme-primary font-semibold'
                  : 'text-stone-500 dark:text-slate-400 active:text-stone-900 dark:active:text-white'
              )}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                {hasAlert && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white dark:ring-slate-900"
                  >
                    {badgeCount > 9 ? '9+' : badgeCount}
                  </span>
                )}
              </span>
              <span className="leading-none truncate max-w-[68px]">{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Mở thêm chức năng"
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-stone-500 dark:text-slate-400 active:text-stone-900 dark:active:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-theme-primary"
        >
          <Menu className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="leading-none">Thêm</span>
        </button>
      </div>
    </nav>
  );
};
