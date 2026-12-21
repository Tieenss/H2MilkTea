'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  DEFAULT_GRID_SIZE,
} from './constants';
import type { SnapGuide } from './types';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.4;
const ZOOM_STEP = 0.2;
const MIN_READABLE_VIEW_SCALE = 0.58;

export interface FloorPlanCanvasProps {
  width?: number;
  height?: number;
  gridSize?: number;
  showGrid?: boolean;
  guides?: SnapGuide[];
  mode?: 'view' | 'edit';
  areaLabel?: string;
  canvasRef?: React.RefObject<HTMLDivElement | null>;
  onScaleChange?: (effectiveScale: number) => void;
  onBackgroundClick?: () => void;
  topLeftSlot?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const FloorPlanCanvas: React.FC<FloorPlanCanvasProps> = ({
  width = DEFAULT_CANVAS_WIDTH,
  height = DEFAULT_CANVAS_HEIGHT,
  gridSize = DEFAULT_GRID_SIZE,
  showGrid = true,
  guides = [],
  mode = 'view',
  areaLabel,
  canvasRef,
  onScaleChange,
  onBackgroundClick,
  topLeftSlot,
  children,
  className,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(1);
  const [zoomMultiplier, setZoomMultiplier] = useState(1);
  const hasUserZoomedRef = useRef(false);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateFitScale = () => {
      const availableWidth = Math.max(280, el.clientWidth - 24);
      const nextFit = Math.min(1, availableWidth / width);
      const roundedFit = Number(nextFit.toFixed(4));
      setFitScale(roundedFit);

      // Trên màn hình nhỏ (mobile), nâng tỷ lệ mặc định lên mức dễ đọc thay vì quá bé (~26%)
      if (!hasUserZoomedRef.current) {
        if (mode === 'view' && roundedFit > 0 && roundedFit < MIN_READABLE_VIEW_SCALE) {
          const readableMult = Math.min(
            MAX_ZOOM,
            Number((MIN_READABLE_VIEW_SCALE / roundedFit).toFixed(2))
          );
          setZoomMultiplier(readableMult);
        } else {
          setZoomMultiplier(1);
        }
      }
    };

    updateFitScale();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateFitScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, mode]);

  const effectiveScale = Number((fitScale * zoomMultiplier).toFixed(4));

  useEffect(() => {
    onScaleChange?.(effectiveScale);
  }, [effectiveScale, onScaleChange]);

  const handleZoomIn = useCallback(() => {
    hasUserZoomedRef.current = true;
    setZoomMultiplier((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomOut = useCallback(() => {
    hasUserZoomedRef.current = true;
    setZoomMultiplier((prev) => Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomFit = useCallback(() => {
    hasUserZoomedRef.current = true;
    setZoomMultiplier(1);
  }, []);

  const handleZoomActual = useCallback(() => {
    if (fitScale <= 0) return;
    hasUserZoomedRef.current = true;
    const actualMult = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((1 / fitScale).toFixed(2))));
    setZoomMultiplier(actualMult);
  }, [fitScale]);

  const scaledWidth = Math.round(width * effectiveScale);
  const scaledHeight = Math.round(height * effectiveScale);
  const displayPercent = Math.round(effectiveScale * 100);

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-theme-card border border-theme-subtle bg-stone-50/90 dark:bg-slate-950/80 overflow-hidden',
        className
      )}
    >
      {/* Thanh điều khiển góc trên (Area badge + Zoom) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-theme-subtle bg-white/90 dark:bg-slate-900/90">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {areaLabel && (
            <span className="text-xs font-semibold text-stone-700 dark:text-slate-200 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-slate-800 whitespace-nowrap">
              {areaLabel}
            </span>
          )}
          {topLeftSlot}
        </div>

        <div className="flex items-center gap-1" role="group" aria-label="Thu phóng sơ đồ">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoomMultiplier <= MIN_ZOOM}
            aria-label="Thu nhỏ sơ đồ"
            className="p-1.5 rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors disabled:opacity-40"
          >
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleZoomActual}
            aria-label="Phóng 100%"
            title="Phóng về tỷ lệ 100%"
            className="px-2 py-1 min-w-[52px] text-xs font-medium tabular-nums rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
          >
            {displayPercent}%
          </button>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoomMultiplier >= MAX_ZOOM}
            aria-label="Phóng to sơ đồ"
            className="p-1.5 rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleZoomFit}
            aria-label="Vừa khung màn hình"
            title="Vừa khung màn hình"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Vừa khung</span>
          </button>
        </div>
      </div>

      {/* Vùng cuộn bản đồ */}
      <div
        ref={viewportRef}
        className="relative w-full overflow-auto overscroll-contain p-3 touch-manipulation"
        style={{ maxHeight: mode === 'edit' ? '70vh' : '62vh' }}
      >
        <div
          className="relative mx-auto"
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
          }}
        >
          <div
            ref={canvasRef}
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                onBackgroundClick?.();
              }
            }}
            className={cn(
              'relative origin-top-left rounded-xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-inner select-none',
              mode === 'edit' && 'cursor-default'
            )}
            style={{
              width: `${width}px`,
              height: `${height}px`,
              transform: `scale(${effectiveScale})`,
              backgroundImage: showGrid
                ? 'radial-gradient(circle, rgba(120, 113, 108, 0.24) 1.25px, transparent 1.25px)'
                : undefined,
              backgroundSize: showGrid ? `${gridSize}px ${gridSize}px` : undefined,
            }}
          >
            {children}

            {/* Lớp đường gióng Magnetic Guides */}
            {guides.length > 0 && (
              <svg
                aria-hidden="true"
                width={width}
                height={height}
                viewBox={`0 0 ${width} ${height}`}
                className="pointer-events-none absolute inset-0 z-30"
              >
                {guides.map((guide, index) =>
                  guide.orientation === 'vertical' ? (
                    <line
                      key={`v-${guide.position}-${index}`}
                      x1={guide.position}
                      y1={guide.start}
                      x2={guide.position}
                      y2={guide.end}
                      stroke="#0ea5e9"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                    />
                  ) : (
                    <line
                      key={`h-${guide.position}-${index}`}
                      x1={guide.start}
                      y1={guide.position}
                      x2={guide.end}
                      y2={guide.position}
                      stroke="#0ea5e9"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                    />
                  )
                )}
              </svg>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
