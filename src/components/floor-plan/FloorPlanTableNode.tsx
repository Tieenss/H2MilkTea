'use client';

import React from 'react';
import { Check, Coffee, Lock, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FloorPlanTableItem, FloorPlanTableStatus, TableShape } from './types';

const currencyFormatter = new Intl.NumberFormat('vi-VN');

export interface FloorPlanTableNodeProps {
  table: FloorPlanTableItem;
  mode?: 'view' | 'edit';
  canViewRevenue?: boolean;
  isDragging?: boolean;
  hasOverlapWarning?: boolean;
  onSelect?: (table: FloorPlanTableItem) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>, table: FloorPlanTableItem) => void;
}

interface SeatDot {
  id: string;
  style: React.CSSProperties;
  isVertical?: boolean;
}

function computeSeatDots(capacity: number, shape: TableShape): SeatDot[] {
  const count = Math.min(8, Math.max(2, Number(capacity) || 4));
  const dots: SeatDot[] = [];

  if (shape === 'circle') {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const rx = 54;
      const ry = 54;
      dots.push({
        id: `c-${i}`,
        style: {
          left: `${50 + Math.cos(angle) * rx}%`,
          top: `${50 + Math.sin(angle) * ry}%`,
          transform: 'translate(-50%, -50%)',
        },
      });
    }
    return dots;
  }

  if (shape === 'bar') {
    for (let i = 0; i < count; i++) {
      const pct = ((i + 0.5) / count) * 84 + 8;
      dots.push({
        id: `b-${i}`,
        style: {
          left: `${pct}%`,
          bottom: '-7px',
          transform: 'translateX(-50%)',
        },
      });
    }
    return dots;
  }

  // square & rect: phân bổ ghế cạnh trên/dưới (và 2 bên nếu >= 6 người)
  const sideSeats = count >= 6 ? 2 : 0;
  const topBottomTotal = count - sideSeats;
  const topCount = Math.ceil(topBottomTotal / 2);
  const bottomCount = topBottomTotal - topCount;

  for (let i = 0; i < topCount; i++) {
    const pct = ((i + 0.5) / topCount) * 76 + 12;
    dots.push({
      id: `t-${i}`,
      style: {
        left: `${pct}%`,
        top: '-6px',
        transform: 'translateX(-50%)',
      },
    });
  }

  for (let i = 0; i < bottomCount; i++) {
    const pct = ((i + 0.5) / bottomCount) * 76 + 12;
    dots.push({
      id: `bt-${i}`,
      style: {
        left: `${pct}%`,
        bottom: '-6px',
        transform: 'translateX(-50%)',
      },
    });
  }

  if (sideSeats === 2) {
    dots.push(
      {
        id: 'l-0',
        isVertical: true,
        style: {
          left: '-6px',
          top: '50%',
          transform: 'translateY(-50%)',
        },
      },
      {
        id: 'r-0',
        isVertical: true,
        style: {
          right: '-6px',
          top: '50%',
          transform: 'translateY(-50%)',
        },
      }
    );
  }

  return dots;
}

function getStatusStyles(status: FloorPlanTableStatus, isSelected?: boolean) {
  if (status === 'maintenance') {
    return {
      container:
        'bg-stone-100/95 dark:bg-slate-800/80 border-stone-300 dark:border-slate-700 text-stone-500 dark:text-slate-400',
      seat: 'bg-stone-300 dark:bg-slate-700',
      badge: 'bg-stone-200 dark:bg-slate-700 text-stone-600 dark:text-slate-300',
    };
  }

  if (status === 'occupied') {
    return {
      container: cn(
        'bg-amber-50/95 dark:bg-amber-950/60 border-amber-400 dark:border-amber-600 text-stone-900 dark:text-amber-50 hover:border-amber-500',
        isSelected && 'ring-2 ring-theme-primary ring-offset-2 dark:ring-offset-slate-900'
      ),
      seat: 'bg-amber-400/90 dark:bg-amber-500/80',
      badge: 'bg-amber-500 text-white',
    };
  }

  if (status === 'selected' || isSelected) {
    return {
      container:
        'bg-theme-soft border-theme-primary ring-2 ring-theme-primary ring-offset-2 dark:ring-offset-slate-900 text-stone-900 dark:text-white',
      seat: 'bg-theme-primary',
      badge: 'bg-theme-primary text-white',
    };
  }

  return {
    container:
      'bg-emerald-50/85 dark:bg-emerald-950/40 border-emerald-300/90 dark:border-emerald-700/80 text-stone-900 dark:text-emerald-50 hover:border-emerald-500',
    seat: 'bg-emerald-400/85 dark:bg-emerald-600/80',
    badge: 'bg-emerald-600 text-white',
  };
}

function getShapeRadiusClass(shape: TableShape): string {
  switch (shape) {
    case 'circle':
      return 'rounded-full';
    case 'bar':
      return 'rounded-lg';
    case 'rect':
      return 'rounded-2xl';
    case 'square':
    default:
      return 'rounded-xl';
  }
}

export const FloorPlanTableNode: React.FC<FloorPlanTableNodeProps> = ({
  table,
  mode = 'view',
  canViewRevenue = true,
  isDragging = false,
  hasOverlapWarning = false,
  onSelect,
  onPointerDown,
}) => {
  const isDisabledInView = mode === 'view' && table.status === 'maintenance';
  const styles = getStatusStyles(table.status, table.isSelected);
  const seats = computeSeatDots(table.capacity, table.shape);
  const isCompact = table.height <= 76 || table.width <= 96;
  const isTiny = table.height < 64 || table.width < 72;

  const statusText =
    table.status === 'maintenance'
      ? 'Đang bảo trì'
      : table.status === 'occupied'
      ? `Đang có khách, ${table.itemCount || 0} món`
      : table.isSelected
      ? 'Đang chọn'
      : 'Bàn trống';

  const ariaLabel = [
    table.name,
    `sức chứa ${table.capacity} người`,
    statusText,
    canViewRevenue && table.status === 'occupied' && (table.estimatedTotal || 0) > 0
      ? `tạm tính ${currencyFormatter.format(Math.round(table.estimatedTotal || 0))} đồng`
      : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <button
      type="button"
      disabled={isDisabledInView}
      aria-label={ariaLabel}
      aria-pressed={Boolean(table.isSelected)}
      onClick={() => {
        if (!isDisabledInView) {
          onSelect?.(table);
        }
      }}
      onPointerDown={(e) => {
        if (mode === 'edit') {
          onPointerDown?.(e, table);
        }
      }}
      style={{
        width: `${table.width}px`,
        height: `${table.height}px`,
        transform: `translate3d(${table.x}px, ${table.y}px, 0) rotate(${table.rotation}deg)`,
      }}
      className={cn(
        'group absolute top-0 left-0 z-10 border-2 flex flex-col items-center justify-center text-center px-2 py-1.5 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary focus-visible:ring-offset-2 transition-colors',
        getShapeRadiusClass(table.shape),
        styles.container,
        mode === 'edit' ? 'cursor-grab active:cursor-grabbing touch-none' : 'cursor-pointer',
        isDragging && 'z-30 shadow-lg opacity-95',
        hasOverlapWarning && 'border-rose-500 ring-2 ring-rose-400/70',
        isDisabledInView && 'opacity-60 cursor-not-allowed'
      )}
    >
      {/* Ghế mô phỏng xung quanh bàn */}
      {seats.map((seat) => (
        <span
          key={seat.id}
          aria-hidden="true"
          style={seat.style}
          className={cn(
            'pointer-events-none absolute rounded-full',
            table.shape === 'circle'
              ? 'w-2.5 h-2.5'
              : seat.isVertical
              ? 'w-1.5 h-4'
              : 'w-4 h-1.5',
            styles.seat
          )}
        />
      ))}

      {/* Nội dung bên trong (xoay ngược lại để chữ luôn thẳng đứng dễ đọc) */}
      <div
        style={{
          transform: table.rotation ? `rotate(-${table.rotation}deg)` : undefined,
        }}
        className="w-full min-w-0 flex flex-col items-center justify-center gap-0.5 pointer-events-none"
      >
        {/* Tên bàn + icon trạng thái */}
        <div className="flex items-center justify-center gap-1 max-w-full">
          {table.status === 'maintenance' && (
            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
          )}
          {table.status === 'occupied' && (
            <Coffee className="w-3 h-3 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          )}
          {table.isSelected && table.status !== 'maintenance' && (
            <Check className="w-3 h-3 shrink-0 text-theme-primary" aria-hidden="true" />
          )}
          <span
            className={cn(
              'font-bold leading-tight truncate',
              isCompact ? 'text-xs' : 'text-[13px]'
            )}
          >
            {table.name}
          </span>
        </div>

        {/* Trạng thái / Số món / Tạm tính */}
        {table.status === 'occupied' ? (
          <div className="flex flex-col items-center gap-0.5 max-w-full">
            <span
              className={cn(
                'px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums leading-4',
                styles.badge
              )}
            >
              {table.itemCount || 0} món
            </span>
            {canViewRevenue && (table.estimatedTotal || 0) > 0 && !isTiny && (
              <span
                className={cn(
                  'font-semibold tabular-nums text-amber-900 dark:text-amber-200 truncate max-w-full leading-tight',
                  isCompact ? 'text-[10px]' : 'text-[11px]'
                )}
              >
                {currencyFormatter.format(Math.round(table.estimatedTotal || 0))} ₫
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1 text-[11px] text-stone-500 dark:text-slate-400 tabular-nums">
            <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{table.capacity}</span>
          </div>
        )}

        {/* Tag nhân viên khác đang mở bàn */}
        {table.activeStaffName && (
          <span className="mt-0.5 px-1.5 py-0.2 rounded bg-blue-600/90 text-white text-[9px] font-medium truncate max-w-[92%]">
            {table.activeStaffName}
          </span>
        )}
      </div>
    </button>
  );
};
