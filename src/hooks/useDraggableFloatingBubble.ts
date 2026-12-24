'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type React from 'react';

export interface BubblePosition {
  x: number;
  y: number;
}

export interface UseDraggableFloatingBubbleOptions {
  /** Key lưu vị trí vào localStorage */
  storageKey: string;
  /** Khoảng cách tối thiểu từ bong bóng đến mép viewport (px) */
  margin?: number;
  /** Ngưỡng di chuyển (px) để phân biệt kéo thả với bấm mở */
  dragThreshold?: number;
  /** Chiều rộng dự phòng khi chưa đo được kích thước DOM thực tế */
  fallbackWidth?: number;
  /** Chiều cao dự phòng khi chưa đo được kích thước DOM thực tế */
  fallbackHeight?: number;
  /** Khoảng vùng cấm phía dưới (px) — vd chiều cao Bottom Nav / POS Cart Bar */
  bottomInset?: number;
  /** Khoảng vùng cấm phía trên (px) — vd chiều cao Header */
  topInset?: number;
}

/**
 * Giới hạn tọa độ (x, y) của bong bóng nổi luôn nằm gọn trong khung nhìn (viewport).
 */
export function clampBubblePosition(
  x: number,
  y: number,
  bubbleWidth: number,
  bubbleHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 10,
  bottomInset = 0,
  topInset = 0
): BubblePosition {
  const safeW = Math.max(0, Number.isFinite(bubbleWidth) ? bubbleWidth : 0);
  const safeH = Math.max(0, Number.isFinite(bubbleHeight) ? bubbleHeight : 0);
  const safeMargin = Math.max(0, margin);
  const safeTopInset = Math.max(0, Number.isFinite(topInset) ? topInset : 0);
  const safeBottomInset = Math.max(0, Number.isFinite(bottomInset) ? bottomInset : 0);

  const maxX = Math.max(safeMargin, viewportWidth - safeW - safeMargin);
  const minY = Math.max(safeMargin, safeMargin + safeTopInset);
  const maxY = Math.max(minY, viewportHeight - safeH - safeMargin - safeBottomInset);

  const clampedX = Math.round(Math.max(safeMargin, Math.min(maxX, x)));
  const clampedY = Math.round(Math.max(minY, Math.min(maxY, y)));

  return { x: clampedX, y: clampedY };
}

/**
 * Hook kéo thả độc lập cho bong bóng nổi (Floating Bubble) trên cả Desktop & Mobile.
 * - Dùng Pointer Events + setPointerCapture để bám sát con trỏ / ngón tay.
 * - Khóa hoàn toàn cuộn trang / overscroll nền khi kéo trên điện thoại (iOS & Android).
 * - Tự động giới hạn trong viewport, hỗ trợ resize/xoay màn hình và lưu vị trí vào localStorage.
 * - Phân biệt rõ ràng thao tác kéo với thao tác bấm mở.
 */
export function useDraggableFloatingBubble<T extends HTMLElement = HTMLButtonElement>(
  options: UseDraggableFloatingBubbleOptions
) {
  const {
    storageKey,
    margin = 10,
    dragThreshold = 6,
    fallbackWidth = 48,
    fallbackHeight = 48,
    bottomInset = 0,
    topInset = 0,
  } = options;

  const elementRef = useRef<T | null>(null);
  const [position, setPosition] = useState<BubblePosition | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const activePointerIdRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const didDragRef = useRef(false);
  const dragResetTimerRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const scrollLockedRef = useRef(false);

  const dragStartRef = useRef<{
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
    width: number;
    height: number;
    latestX: number;
    latestY: number;
  }>({
    startX: 0,
    startY: 0,
    startLeft: 0,
    startTop: 0,
    width: fallbackWidth,
    height: fallbackHeight,
    latestX: 0,
    latestY: 0,
  });

  // Lớp bảo vệ non-passive touchmove ngăn iOS Safari / Android WebView cuộn nền khi ngón tay đang giữ bong bóng
  const preventTouchScroll = useCallback((e: TouchEvent) => {
    if (e.cancelable) {
      e.preventDefault();
    }
  }, []);

  const lockBackgroundScroll = useCallback(() => {
    if (typeof window === 'undefined' || scrollLockedRef.current) return;
    scrollLockedRef.current = true;
    document.documentElement.classList.add('h2-bubble-dragging');
    document.body.classList.add('h2-bubble-dragging');
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });
  }, [preventTouchScroll]);

  const unlockBackgroundScroll = useCallback(() => {
    if (typeof window === 'undefined' || !scrollLockedRef.current) return;
    scrollLockedRef.current = false;
    document.documentElement.classList.remove('h2-bubble-dragging');
    document.body.classList.remove('h2-bubble-dragging');
    window.removeEventListener('touchmove', preventTouchScroll);
  }, [preventTouchScroll]);

  // Khôi phục vị trí đã lưu từ localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(storageKey);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
        const rect = elementRef.current?.getBoundingClientRect();
        const width = rect && rect.width > 0 ? rect.width : fallbackWidth;
        const height = rect && rect.height > 0 ? rect.height : fallbackHeight;
        const safe = clampBubblePosition(
          parsed.x,
          parsed.y,
          width,
          height,
          window.innerWidth,
          window.innerHeight,
          margin,
          bottomInset,
          topInset
        );
        setPosition(safe);
      }
    } catch {
      // Bỏ qua lỗi đọc localStorage
    }
  }, [storageKey, fallbackWidth, fallbackHeight, margin, bottomInset, topInset]);

  // Tự động kẹp lại vị trí khi vùng cấm (bottomInset/topInset) thay đổi (ví dụ chuyển sang /pos)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setPosition((current) => {
      if (!current) return current;
      const rect = elementRef.current?.getBoundingClientRect();
      const width = rect && rect.width > 0 ? rect.width : fallbackWidth;
      const height = rect && rect.height > 0 ? rect.height : fallbackHeight;
      const clamped = clampBubblePosition(
        current.x,
        current.y,
        width,
        height,
        window.innerWidth,
        window.innerHeight,
        margin,
        bottomInset,
        topInset
      );
      if (clamped.x !== current.x || clamped.y !== current.y) {
        return clamped;
      }
      return current;
    });
  }, [fallbackWidth, fallbackHeight, margin, bottomInset, topInset]);

  // Tự động giữ bong bóng trong viewport khi xoay màn hình hoặc đổi kích thước cửa sổ
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setPosition((current) => {
        if (!current) return current;
        const rect = elementRef.current?.getBoundingClientRect();
        const width = rect && rect.width > 0 ? rect.width : fallbackWidth;
        const height = rect && rect.height > 0 ? rect.height : fallbackHeight;
        const clamped = clampBubblePosition(
          current.x,
          current.y,
          width,
          height,
          window.innerWidth,
          window.innerHeight,
          margin,
          bottomInset,
          topInset
        );
        if (clamped.x !== current.x || clamped.y !== current.y) {
          return clamped;
        }
        return current;
      });
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, [fallbackWidth, fallbackHeight, margin, bottomInset, topInset]);

  // Đảm bảo mở khóa scroll & dọn rAF nếu component unmount giữa chừng
  useEffect(() => {
    return () => {
      unlockBackgroundScroll();
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      if (dragResetTimerRef.current !== null) {
        window.clearTimeout(dragResetTimerRef.current);
      }
    };
  }, [unlockBackgroundScroll]);

  const applyDOMPosition = useCallback((el: HTMLElement, x: number, y: number) => {
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  }, []);

  const finishDrag = useCallback(
    (target: T | null, pointerId?: number) => {
      if (activePointerIdRef.current === null) return;
      const capturedId = pointerId ?? activePointerIdRef.current;
      activePointerIdRef.current = null;

      if (target) {
        try {
          if (target.hasPointerCapture(capturedId)) {
            target.releasePointerCapture(capturedId);
          }
        } catch {
          // ignore
        }
      }

      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
        if (target && isDraggingRef.current) {
          applyDOMPosition(target, dragStartRef.current.latestX, dragStartRef.current.latestY);
        }
      }

      if (target) {
        target.style.transition = '';
        target.style.willChange = '';
      }

      unlockBackgroundScroll();

      const wasDragging = isDraggingRef.current;
      isDraggingRef.current = false;
      setIsDragging(false);

      if (wasDragging) {
        const finalPos = {
          x: dragStartRef.current.latestX,
          y: dragStartRef.current.latestY,
        };
        setPosition(finalPos);
        try {
          localStorage.setItem(storageKey, JSON.stringify(finalPos));
        } catch {
          // ignore
        }

        // Tự động reset cờ didDrag sau 180ms phòng trường hợp browser không phát sự kiện click sau drag
        if (dragResetTimerRef.current !== null) {
          window.clearTimeout(dragResetTimerRef.current);
        }
        dragResetTimerRef.current = window.setTimeout(() => {
          didDragRef.current = false;
          dragResetTimerRef.current = null;
        }, 180);
      }
    },
    [applyDOMPosition, storageKey, unlockBackgroundScroll]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<T>) => {
      // Chỉ xử lý chuột trái hoặc chạm/bút cảm ứng
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const target = e.currentTarget;
      elementRef.current = target;

      if (dragResetTimerRef.current !== null) {
        window.clearTimeout(dragResetTimerRef.current);
        dragResetTimerRef.current = null;
      }

      didDragRef.current = false;
      isDraggingRef.current = false;
      activePointerIdRef.current = e.pointerId;

      const rect = target.getBoundingClientRect();
      const width = rect.width > 0 ? rect.width : fallbackWidth;
      const height = rect.height > 0 ? rect.height : fallbackHeight;

      dragStartRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startLeft: rect.left,
        startTop: rect.top,
        width,
        height,
        latestX: rect.left,
        latestY: rect.top,
      };

      try {
        target.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      // Khóa cuộn nền ngay khi chạm cảm ứng trên bong bóng để tránh trình duyệt bắt đầu cuộn trang
      if (e.pointerType !== 'mouse') {
        lockBackgroundScroll();
      }
    },
    [fallbackWidth, fallbackHeight, lockBackgroundScroll]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<T>) => {
      if (activePointerIdRef.current !== e.pointerId) return;

      const deltaX = e.clientX - dragStartRef.current.startX;
      const deltaY = e.clientY - dragStartRef.current.startY;

      if (!isDraggingRef.current) {
        if (Math.hypot(deltaX, deltaY) < dragThreshold) {
          return;
        }
        isDraggingRef.current = true;
        didDragRef.current = true;
        setIsDragging(true);
        lockBackgroundScroll();

        const target = e.currentTarget;
        target.style.transition = 'none';
        target.style.willChange = 'left, top';
      }

      e.preventDefault();

      const next = clampBubblePosition(
        dragStartRef.current.startLeft + deltaX,
        dragStartRef.current.startTop + deltaY,
        dragStartRef.current.width,
        dragStartRef.current.height,
        window.innerWidth,
        window.innerHeight,
        margin,
        bottomInset,
        topInset
      );

      dragStartRef.current.latestX = next.x;
      dragStartRef.current.latestY = next.y;

      const target = e.currentTarget;
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(() => {
          applyDOMPosition(target, dragStartRef.current.latestX, dragStartRef.current.latestY);
          rafIdRef.current = null;
        });
      }
    },
    [applyDOMPosition, dragThreshold, lockBackgroundScroll, margin, bottomInset, topInset]
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<T>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      finishDrag(e.currentTarget, e.pointerId);
    },
    [finishDrag]
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<T>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      finishDrag(e.currentTarget, e.pointerId);
    },
    [finishDrag]
  );

  const onLostPointerCapture = useCallback(
    (e: React.PointerEvent<T>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      finishDrag(e.currentTarget, e.pointerId);
    },
    [finishDrag]
  );

  /**
   * Kiểm tra trong `onClick`: trả về `true` nếu người dùng vừa thực hiện kéo thả (nên bỏ qua mở modal/popup).
   */
  const consumeDragFlag = useCallback(() => {
    if (didDragRef.current) {
      didDragRef.current = false;
      if (dragResetTimerRef.current !== null) {
        window.clearTimeout(dragResetTimerRef.current);
        dragResetTimerRef.current = null;
      }
      return true;
    }
    return false;
  }, []);

  const resetPosition = useCallback(() => {
    setPosition(null);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }, [storageKey]);

  const positionStyle: React.CSSProperties | undefined = position
    ? {
        left: `${position.x}px`,
        top: `${position.y}px`,
        right: 'auto',
        bottom: 'auto',
      }
    : undefined;

  const dragHandlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
  };

  return {
    elementRef,
    position,
    positionStyle,
    isDragging,
    dragHandlers,
    consumeDragFlag,
    resetPosition,
  };
}
