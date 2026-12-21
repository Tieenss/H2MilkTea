'use client';

import React from 'react';
import { Check, Coffee, Lock, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FloorPlanLegendCounts {
  empty?: number;
  occupied?: number;
  selected?: number;
  maintenance?: number;
}

interface FloorPlanLegendProps {
  counts?: FloorPlanLegendCounts;
  showMaintenance?: boolean;
  className?: string;
}

export const FloorPlanLegend: React.FC<FloorPlanLegendProps> = ({
  counts,
  showMaintenance = true,
  className,
}) => {
  return (
    <div
      role="region"
      aria-label="Chú thích trạng thái bàn"
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-600 dark:text-slate-300',
        className
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <span className="w-3.5 h-3.5 rounded border border-emerald-400/90 bg-emerald-50 dark:bg-emerald-950/60 dark:border-emerald-700 inline-flex items-center justify-center">
          <Circle className="w-2 h-2 fill-emerald-500 text-emerald-500" aria-hidden="true" />
        </span>
        <span>
          Trống
          {typeof counts?.empty === 'number' && (
            <span className="ml-1 font-semibold tabular-nums text-stone-800 dark:text-slate-100">
              ({counts.empty})
            </span>
          )}
        </span>
      </span>

      <span className="inline-flex items-center gap-1.5">
        <span className="w-3.5 h-3.5 rounded border border-amber-400 bg-amber-100 dark:bg-amber-950/70 dark:border-amber-600 inline-flex items-center justify-center">
          <Coffee className="w-2.5 h-2.5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
        </span>
        <span>
          Đang có khách
          {typeof counts?.occupied === 'number' && (
            <span className="ml-1 font-semibold tabular-nums text-stone-800 dark:text-slate-100">
              ({counts.occupied})
            </span>
          )}
        </span>
      </span>

      <span className="inline-flex items-center gap-1.5">
        <span className="w-3.5 h-3.5 rounded border-2 border-theme-primary bg-theme-soft inline-flex items-center justify-center">
          <Check className="w-2.5 h-2.5 text-theme-primary" aria-hidden="true" />
        </span>
        <span>Đang chọn</span>
      </span>

      {showMaintenance && (
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 inline-flex items-center justify-center">
            <Lock className="w-2.5 h-2.5 text-stone-500 dark:text-slate-400" aria-hidden="true" />
          </span>
          <span>
            Bảo trì
            {typeof counts?.maintenance === 'number' && counts.maintenance > 0 && (
              <span className="ml-1 font-semibold tabular-nums text-stone-800 dark:text-slate-100">
                ({counts.maintenance})
              </span>
            )}
          </span>
        </span>
      )}
    </div>
  );
};
