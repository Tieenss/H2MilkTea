'use client';

import { useEffect } from 'react';

/**
 * MobileViewportGuard:
 * Ngăn thao tác pinch-zoom (2 ngón) ngoài ý muốn trên iOS Safari và trình duyệt mobile
 * (vốn bỏ qua meta user-scalable=no), giúp trải nghiệm POS/quản lý trên điện thoại chắc như App.
 */
export function MobileViewportGuard() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isMobileViewport = () => window.matchMedia('(max-width: 1024px)').matches;

    const preventGesture = (e: Event) => {
      if (isMobileViewport()) {
        e.preventDefault();
      }
    };

    const preventMultiTouchZoom = (e: TouchEvent) => {
      if (isMobileViewport() && e.touches.length > 1) {
        e.preventDefault();
      }
    };

    let lastTouchEnd = 0;
    const preventDoubleTapZoom = (e: TouchEvent) => {
      if (!isMobileViewport()) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const now = Date.now();
      if (now - lastTouchEnd <= 280 && e.touches.length === 0) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    };

    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });
    document.addEventListener('touchmove', preventMultiTouchZoom, { passive: false });
    document.addEventListener('touchend', preventDoubleTapZoom, { passive: false });

    return () => {
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('touchmove', preventMultiTouchZoom);
      document.removeEventListener('touchend', preventDoubleTapZoom);
    };
  }, []);

  return null;
}
