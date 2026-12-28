'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Toaster, ToastBar, toast, Toast } from 'react-hot-toast';
import { Toaster as SonnerToaster } from 'sonner';
import { X } from 'lucide-react';
import {
  DEFAULT_TOAST_DURATION_MS,
  resolveToastAutoDismissMs,
} from '@/lib/popup-ux';

function SwipeableToastContent({
  t,
  icon,
  message,
}: {
  t: Toast;
  icon: React.ReactNode;
  message: React.ReactNode;
}) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [allowCloseLoading, setAllowCloseLoading] = useState(false);
  const startXRef = useRef(0);
  const isTouchActiveRef = useRef(false);

  // Bộ đếm tự ẩn dự phòng: chống triệt để lỗi treo toast do synthetic mouseenter trên mobile
  useEffect(() => {
    if (!t.visible || isDragging) return;
    const hardTimeoutMs = resolveToastAutoDismissMs(t.type, t.duration);
    const timer = setTimeout(() => {
      toast.dismiss(t.id);
    }, hardTimeoutMs);
    return () => clearTimeout(timer);
  }, [t.id, t.type, t.duration, t.visible, isDragging]);

  // Nếu toast dạng loading chạy quá 3.5s, hiện nút đóng X để người dùng không bao giờ bị kẹt
  useEffect(() => {
    if (t.type !== 'loading') {
      setAllowCloseLoading(false);
      return;
    }
    const timer = setTimeout(() => setAllowCloseLoading(true), 3500);
    return () => clearTimeout(timer);
  }, [t.type, t.id]);

  // Xử lý Touch Mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    isTouchActiveRef.current = true;
    startXRef.current = e.touches[0].clientX;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging) return;
    const deltaX = e.touches[0].clientX - startXRef.current;
    setOffsetX(deltaX);
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    if (Math.abs(offsetX) > 56) {
      toast.dismiss(t.id);
    } else {
      setOffsetX(0);
    }
    setTimeout(() => {
      isTouchActiveRef.current = false;
    }, 300);
  };

  // Xử lý Mouse Drag Desktop (bỏ qua nếu vừa là sự kiện touch để tránh xung đột mobile)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (isTouchActiveRef.current) return;
    startXRef.current = e.clientX;
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || isTouchActiveRef.current) return;
    const deltaX = e.clientX - startXRef.current;
    setOffsetX(deltaX);
  };

  const handleMouseUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (Math.abs(offsetX) > 56) {
      toast.dismiss(t.id);
    } else {
      setOffsetX(0);
    }
  };

  const showCloseBtn = t.type !== 'loading' || allowCloseLoading;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      style={{
        transform: `translateX(${offsetX}px)`,
        opacity: Math.max(0.2, 1 - Math.abs(offsetX) / 120),
        transition: isDragging ? 'none' : 'transform 0.2s ease, opacity 0.2s ease',
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'pan-y',
      }}
      className="flex items-center gap-2.5 w-full select-none text-slate-800 dark:text-slate-100"
      title="Kéo sang trái hoặc phải để tắt nhanh"
    >
      <span className="shrink-0">{icon}</span>
      <div className="flex-1 min-w-0 text-[13px] sm:text-sm font-medium leading-snug">
        {message}
      </div>
      {showCloseBtn && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toast.dismiss(t.id);
          }}
          className="ml-1 inline-flex items-center justify-center w-6 h-6 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary"
          title="Đóng thông báo"
          aria-label="Đóng thông báo"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function ToastProvider() {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  const position = isMobile ? 'top-center' : 'top-right';

  return (
    <>
      <SonnerToaster
        position={position}
        richColors
        closeButton
        visibleToasts={3}
        duration={DEFAULT_TOAST_DURATION_MS}
        toastOptions={{
          classNames: {
            toast:
              'rounded-xl border border-stone-200/90 dark:border-slate-700/80 shadow-lg backdrop-blur-md text-[13px] sm:text-sm',
          },
        }}
      />
      <Toaster
        position={position}
        gutter={8}
        containerStyle={{
          top: isMobile ? 12 : 70,
          right: isMobile ? 12 : 16,
          left: isMobile ? 12 : undefined,
        }}
        toastOptions={{
          duration: DEFAULT_TOAST_DURATION_MS,
          className:
            '!bg-white/95 dark:!bg-slate-900/95 !text-slate-800 dark:!text-slate-100 !border !border-stone-200/90 dark:!border-slate-700/80 !rounded-xl !shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18)] !backdrop-blur-md !px-3.5 !py-2.5 !max-w-[min(92vw,380px)]',
          success: {
            iconTheme: {
              primary: '#10b981',
              secondary: '#ffffff',
            },
          },
          error: {
            iconTheme: {
              primary: '#ef4444',
              secondary: '#ffffff',
            },
          },
        }}
      >
        {(t) => (
          <ToastBar
            toast={t}
            style={{
              ...t.style,
              background: undefined,
              color: undefined,
              padding: undefined,
            }}
          >
            {({ icon, message }) => (
              <SwipeableToastContent t={t} icon={icon} message={message} />
            )}
          </ToastBar>
        )}
      </Toaster>
    </>
  );
}
