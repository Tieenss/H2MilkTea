'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  NAVIGATION_START_EVENT,
  computeNextProgress,
  extractNavigationLabel,
  isInternalNavigationTarget,
  shouldInterceptAnchorClick,
} from '@/lib/navigation-progress';

const PILL_DELAY_MS = 140;
const TICK_INTERVAL_MS = 180;
const COMPLETE_HOLD_MS = 220;
const SAFETY_TIMEOUT_MS = 12000;

const RING_SIZE = 28;
const RING_STROKE = 2.75;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function RouteProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname ?? ''}?${searchParams?.toString() ?? ''}`;

  const [isActive, setIsActive] = useState(false);
  const [showPill, setShowPill] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [navLabel, setNavLabel] = useState('');

  const isActiveRef = useRef(false);
  const lastRouteKeyRef = useRef(routeKey);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pillTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAllTimers = useCallback(() => {
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (pillTimerRef.current) {
      clearTimeout(pillTimerRef.current);
      pillTimerRef.current = null;
    }
    if (completeTimerRef.current) {
      clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const resetProgress = useCallback(() => {
    clearAllTimers();
    isActiveRef.current = false;
    setIsActive(false);
    setShowPill(false);
    setIsCompleting(false);
    setProgress(0);
    setNavLabel('');
  }, [clearAllTimers]);

  const startNavigation = useCallback(
    (label?: string) => {
      clearAllTimers();
      isActiveRef.current = true;
      setIsActive(true);
      setIsCompleting(false);
      setNavLabel(label || '');
      setProgress(16);

      // Hiện thẻ nổi vòng tròn % sau ngưỡng nhỏ để tránh nhấp nháy với trang tải tức thì
      pillTimerRef.current = setTimeout(() => {
        if (isActiveRef.current) {
          setShowPill(true);
        }
      }, PILL_DELAY_MS);

      // Tăng % mượt theo đường cong tiệm cận để người dùng luôn thấy hệ thống đang xử lý
      tickTimerRef.current = setInterval(() => {
        setProgress((prev) => computeNextProgress(prev));
      }, TICK_INTERVAL_MS);

      // Cơ chế tự tắt an toàn phòng trường hợp route bị chặn hoặc hủy ngang
      safetyTimerRef.current = setTimeout(() => {
        resetProgress();
      }, SAFETY_TIMEOUT_MS);
    },
    [clearAllTimers, resetProgress]
  );

  const completeNavigation = useCallback(() => {
    if (!isActiveRef.current) return;
    clearAllTimers();
    setProgress(100);
    setIsCompleting(true);

    completeTimerRef.current = setTimeout(() => {
      resetProgress();
    }, COMPLETE_HOLD_MS);
  }, [clearAllTimers, resetProgress]);

  // Hoàn tất thanh tiến trình khi Next.js đã chuyển sang route mới
  useEffect(() => {
    if (lastRouteKeyRef.current !== routeKey) {
      lastRouteKeyRef.current = routeKey;
      completeNavigation();
    }
  }, [routeKey, completeNavigation]);

  // Bắt sự kiện click vào bất kỳ link nội bộ nào + nút Back/Forward + sự kiện tùy chỉnh
  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        !shouldInterceptAnchorClick({
          button: event.button,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          defaultPrevented: event.defaultPrevented,
        })
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;

      if (
        !shouldInterceptAnchorClick({
          button: event.button,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          defaultPrevented: event.defaultPrevented,
          target: anchor.getAttribute('target'),
          hasDownload: anchor.hasAttribute('download'),
        })
      ) {
        return;
      }

      const href = anchor.getAttribute('href');
      if (!isInternalNavigationTarget(href, new URL(window.location.href))) {
        return;
      }

      const label = extractNavigationLabel(anchor);
      startNavigation(label);
    };

    const handlePopState = () => {
      startNavigation('');
    };

    const handleCustomNavigationStart = (event: Event) => {
      const customEvent = event as CustomEvent<{ label?: string }>;
      startNavigation(customEvent.detail?.label || '');
    };

    document.addEventListener('click', handleDocumentClick, false);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener(NAVIGATION_START_EVENT, handleCustomNavigationStart);

    return () => {
      document.removeEventListener('click', handleDocumentClick, false);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener(NAVIGATION_START_EVENT, handleCustomNavigationStart);
      clearAllTimers();
    };
  }, [startNavigation, clearAllTimers]);

  if (!isActive) {
    return null;
  }

  const displayPercent = Math.min(100, Math.round(progress));
  const strokeDashoffset =
    RING_CIRCUMFERENCE - (displayPercent / 100) * RING_CIRCUMFERENCE;

  return (
    <>
      {/* 1. Thanh tiến trình mỏng ở mép trên cùng toàn màn hình */}
      <div
        aria-hidden="true"
        className={`fixed top-0 left-0 right-0 z-[9999] h-[3px] pointer-events-none transition-opacity duration-200 ${
          isCompleting ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div
          className="h-full transition-[width] duration-200 ease-out rounded-r-full"
          style={{
            width: `${progress}%`,
            backgroundColor: 'var(--h2-theme-primary, #9a3412)',
            boxShadow: '0 0 10px var(--h2-theme-primary, #9a3412)',
          }}
        />
      </div>

      {/* 2. Thẻ nổi gọn kèm vòng tròn tiến độ SVG + % + tên chức năng (không che cứng nội dung) */}
      {showPill && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-16 sm:top-[72px] left-1/2 -translate-x-1/2 z-[9998] pointer-events-none transition-all duration-200 ${
            isCompleting
              ? 'opacity-0 -translate-y-1 scale-95'
              : 'opacity-100 translate-y-0 scale-100 h2-nav-pill-in'
          }`}
        >
          <div className="flex items-center gap-2.5 pl-2.5 pr-3.5 py-1.5 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-stone-200/90 dark:border-slate-700/80 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.18)]">
            {/* Vòng tròn tiến độ SVG đồng bộ màu theme */}
            <div className="relative flex items-center justify-center w-7 h-7 shrink-0">
              <svg
                width={RING_SIZE}
                height={RING_SIZE}
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                className="-rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={RING_STROKE}
                  className="text-stone-200 dark:text-slate-700"
                />
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--h2-theme-primary, #9a3412)"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset] duration-200 ease-out"
                />
              </svg>
              <span
                className="absolute inset-0 rounded-full border-2 border-transparent animate-spin opacity-35"
                style={{
                  borderTopColor: 'var(--h2-theme-primary, #9a3412)',
                  animationDuration: '0.9s',
                }}
                aria-hidden="true"
              />
            </div>

            <div className="flex items-center gap-2 text-xs sm:text-[13px] leading-none whitespace-nowrap">
              <span className="font-medium text-stone-700 dark:text-slate-200 max-w-[180px] sm:max-w-[240px] truncate">
                {navLabel ? `Đang mở ${navLabel}…` : 'Đang tải trang…'}
              </span>
              <span
                className="font-bold tabular-nums px-1.5 py-0.5 rounded-full text-[11px] text-white"
                style={{
                  backgroundColor: 'var(--h2-theme-primary, #9a3412)',
                }}
              >
                {displayPercent}%
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function RouteProgress() {
  return (
    <Suspense fallback={null}>
      <RouteProgressInner />
    </Suspense>
  );
}
