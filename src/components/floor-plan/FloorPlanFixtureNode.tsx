'use client';

import React from 'react';
import {
  Coffee,
  DoorOpen,
  Footprints,
  Bath,
  Minus,
  Trees,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FixtureType, FloorPlanFixture } from './types';

export interface FloorPlanFixtureNodeProps {
  fixture: FloorPlanFixture;
  mode?: 'view' | 'edit';
  isSelected?: boolean;
  isDragging?: boolean;
  onSelect?: (fixture: FloorPlanFixture) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>, fixture: FloorPlanFixture) => void;
}

const FIXTURE_STYLE_MAP: Record<
  FixtureType,
  {
    icon: React.ElementType;
    container: string;
    iconClass: string;
  }
> = {
  counter: {
    icon: Coffee,
    container:
      'bg-stone-200/85 dark:bg-slate-800/90 border-stone-400/80 dark:border-slate-600 text-stone-700 dark:text-slate-200',
    iconClass: 'text-stone-600 dark:text-slate-300',
  },
  door: {
    icon: DoorOpen,
    container:
      'bg-sky-50/90 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-200',
    iconClass: 'text-sky-600 dark:text-sky-300',
  },
  stairs: {
    icon: Footprints,
    container:
      'bg-stone-100/95 dark:bg-slate-800/80 border-stone-300 dark:border-slate-700 text-stone-700 dark:text-slate-300',
    iconClass: 'text-stone-500 dark:text-slate-400',
  },
  wc: {
    icon: Bath,
    container:
      'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200',
    iconClass: 'text-indigo-600 dark:text-indigo-300',
  },
  wall: {
    icon: Minus,
    container:
      'bg-stone-400/75 dark:bg-slate-600/85 border-stone-500/80 dark:border-slate-500 text-white',
    iconClass: 'text-white/80',
  },
  plant: {
    icon: Trees,
    container:
      'bg-emerald-100/80 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-full',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
  },
};

export const FloorPlanFixtureNode: React.FC<FloorPlanFixtureNodeProps> = ({
  fixture,
  mode = 'view',
  isSelected = false,
  isDragging = false,
  onSelect,
  onPointerDown,
}) => {
  const styleCfg = FIXTURE_STYLE_MAP[fixture.type] || FIXTURE_STYLE_MAP.counter;
  const Icon = styleCfg.icon;
  const isWall = fixture.type === 'wall';
  const isPlant = fixture.type === 'plant';

  const sharedStyle: React.CSSProperties = {
    width: `${fixture.w}px`,
    height: `${fixture.h}px`,
    transform: `translate3d(${fixture.x}px, ${fixture.y}px, 0) rotate(${fixture.rotation}deg)`,
  };

  const sharedClasses = cn(
    'absolute top-0 left-0 z-0 border flex items-center justify-center gap-1.5 px-2 text-xs font-medium select-none transition-colors',
    isPlant ? 'rounded-full' : isWall ? 'rounded-sm' : 'rounded-lg',
    styleCfg.container,
    isSelected && 'z-20 ring-2 ring-theme-primary ring-offset-2 dark:ring-offset-slate-900',
    isDragging && 'z-30 opacity-90 shadow-md'
  );

  const innerContent = (
    <div
      style={{
        transform: fixture.rotation ? `rotate(-${fixture.rotation}deg)` : undefined,
      }}
      className="flex items-center justify-center gap-1 min-w-0 max-w-full pointer-events-none"
    >
      {!isWall && <Icon className={cn('w-3.5 h-3.5 shrink-0', styleCfg.iconClass)} aria-hidden="true" />}
      {!isWall && !isPlant && (
        <span className="truncate text-[11px] font-semibold">{fixture.label}</span>
      )}
    </div>
  );

  if (mode === 'view') {
    return (
      <div
        aria-hidden="true"
        style={sharedStyle}
        className={cn(sharedClasses, 'pointer-events-none')}
      >
        {innerContent}
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-label={`Mốc ${fixture.label}`}
      aria-pressed={isSelected}
      onClick={() => onSelect?.(fixture)}
      onPointerDown={(e) => onPointerDown?.(e, fixture)}
      style={sharedStyle}
      className={cn(
        sharedClasses,
        'cursor-grab active:cursor-grabbing touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary'
      )}
    >
      {innerContent}
    </button>
  );
};
