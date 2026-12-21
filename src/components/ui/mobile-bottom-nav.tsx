'use client';

import React from 'react';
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

interface MobileBottomNavProps {
  onOpenMenu: () => void;
}

const MOBILE_NAV_ITEMS = [
  { label: 'Trang chủ', href: '/dashboard', icon: Home },
  { label: 'POS', href: '/pos', icon: Monitor },
  { label: 'Bếp', href: '/kitchen', icon: ChefHat },
  { label: 'Đơn hàng', href: '/orders', icon: ReceiptText },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ onOpenMenu }) => {
  const pathname = usePathname();

  // Trên trang /pos, nhường toàn bộ cạnh đáy cho thanh giỏ hàng / thanh toán POS
  if (pathname === '/pos') {
    return null;
  }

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

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-theme-primary',
                isActive
                  ? 'text-theme-primary font-semibold'
                  : 'text-stone-500 dark:text-slate-400 active:text-stone-900 dark:active:text-white'
              )}
            >
              <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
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
