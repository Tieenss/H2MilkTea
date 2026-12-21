'use client';

import React from 'react';
import {
  Grid3X3,
  LayoutGrid,
  Plus,
  RotateCw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { FIXTURE_LIST, TABLE_SHAPE_OPTIONS } from './constants';
import type {
  FixtureType,
  FloorPlanFixture,
  FloorPlanTableItem,
  TableShape,
} from './types';

export interface FloorPlanEditorToolbarProps {
  snapToGrid: boolean;
  onToggleSnapToGrid: () => void;
  onAutoLayout: () => void;
  onAddFixture: (type: FixtureType) => void;
  onReset?: () => void;
  onSave: () => void;
  isDirty?: boolean;
  isSaving?: boolean;
  canSave?: boolean;
  selectedTable?: FloorPlanTableItem | null;
  selectedFixture?: FloorPlanFixture | null;
  onChangeTableShape?: (tableId: string, shape: TableShape) => void;
  onRotateTable?: (tableId: string) => void;
  onRemoveTableFromMap?: (tableId: string) => void;
  onUpdateFixtureLabel?: (fixtureId: string, label: string) => void;
  onResizeFixture?: (fixtureId: string, deltaW: number, deltaH: number) => void;
  onRotateFixture?: (fixtureId: string) => void;
  onDeleteFixture?: (fixtureId: string) => void;
  onClearSelection?: () => void;
  className?: string;
}

export const FloorPlanEditorToolbar: React.FC<FloorPlanEditorToolbarProps> = ({
  snapToGrid,
  onToggleSnapToGrid,
  onAutoLayout,
  onAddFixture,
  onReset,
  onSave,
  isDirty = false,
  isSaving = false,
  canSave = true,
  selectedTable = null,
  selectedFixture = null,
  onChangeTableShape,
  onRotateTable,
  onRemoveTableFromMap,
  onUpdateFixtureLabel,
  onResizeFixture,
  onRotateFixture,
  onDeleteFixture,
  onClearSelection,
  className,
}) => {
  return (
    <div
      className={cn(
        'rounded-theme-card border border-theme-subtle bg-white dark:bg-slate-900 p-3 space-y-3',
        className
      )}
    >
      {/* Hàng 1: Thêm mốc không gian + Hít lưới / Tự xếp / Lưu */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-500 dark:text-slate-400 mr-1">
            Thêm mốc:
          </span>
          {FIXTURE_LIST.map((preset) => (
            <button
              key={preset.type}
              type="button"
              onClick={() => onAddFixture(preset.type)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-theme-subtle bg-stone-50 dark:bg-slate-800 text-stone-700 dark:text-slate-200 hover:border-theme-primary hover:text-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={snapToGrid}
            onClick={onToggleSnapToGrid}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors',
              snapToGrid
                ? 'border-theme-primary bg-theme-soft text-theme-primary'
                : 'border-theme-subtle bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:border-theme-primary'
            )}
          >
            <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hít lưới</span>
          </button>

          <button
            type="button"
            onClick={onAutoLayout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tự xếp nhanh</span>
          </button>

          {onReset && isDirty && (
            <button
              type="button"
              onClick={onReset}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-theme-subtle bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:border-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors disabled:opacity-50"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hoàn tác</span>
            </button>
          )}

          {canSave && (
            <button
              type="button"
              onClick={onSave}
              disabled={isSaving || !isDirty}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-theme-primary text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-theme-primary transition-opacity disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSaving ? 'Đang lưu…' : 'Lưu sơ đồ'}</span>
              {isDirty && !isSaving && (
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-amber-300"
                />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Hàng 2: Thanh thuộc tính theo đối tượng đang chọn (Bàn hoặc Mốc) */}
      {selectedTable && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-theme-subtle">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-stone-900 dark:text-white">
              Đang chọn: {selectedTable.name}
            </span>
            <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
              ({selectedTable.capacity} khách)
            </span>

            <div className="flex items-center gap-1 ml-1" role="group" aria-label="Chọn dáng bàn">
              {TABLE_SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selectedTable.shape === opt.value}
                  onClick={() => onChangeTableShape?.(selectedTable.id, opt.value)}
                  className={cn(
                    'px-2 py-1 text-xs font-medium rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors',
                    selectedTable.shape === opt.value
                      ? 'border-theme-primary bg-theme-soft text-theme-primary'
                      : 'border-theme-subtle bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:border-theme-primary'
                  )}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onRotateTable?.(selectedTable.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xoay 90°</span>
            </button>

            {onRemoveTableFromMap && (
              <button
                type="button"
                onClick={() => onRemoveTableFromMap(selectedTable.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:border-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Gỡ khỏi sơ đồ</span>
              </button>
            )}

            {onClearSelection && (
              <button
                type="button"
                aria-label="Bỏ chọn bàn"
                onClick={onClearSelection}
                className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {selectedFixture && !selectedTable && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-theme-subtle">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="floor-plan-fixture-label" className="text-xs font-semibold text-stone-700 dark:text-slate-200">
              Tên mốc:
            </label>
            <input
              id="floor-plan-fixture-label"
              type="text"
              autoComplete="off"
              value={selectedFixture.label}
              onChange={(e) => onUpdateFixtureLabel?.(selectedFixture.id, e.target.value)}
              className="px-2.5 py-1 text-xs rounded-md border border-theme-subtle bg-white dark:bg-slate-950 text-stone-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary w-40"
            />

            {onResizeFixture && (
              <div className="flex items-center gap-1" role="group" aria-label="Chỉnh kích thước mốc">
                <button
                  type="button"
                  onClick={() => onResizeFixture(selectedFixture.id, -20, 0)}
                  className="px-2 py-1 text-xs font-medium rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
                >
                  Rộng -
                </button>
                <button
                  type="button"
                  onClick={() => onResizeFixture(selectedFixture.id, 20, 0)}
                  className="px-2 py-1 text-xs font-medium rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
                >
                  Rộng +
                </button>
                <button
                  type="button"
                  onClick={() => onResizeFixture(selectedFixture.id, 0, -20)}
                  className="px-2 py-1 text-xs font-medium rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
                >
                  Cao -
                </button>
                <button
                  type="button"
                  onClick={() => onResizeFixture(selectedFixture.id, 0, 20)}
                  className="px-2 py-1 text-xs font-medium rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
                >
                  Cao +
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onRotateFixture?.(selectedFixture.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-theme-subtle bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xoay 90°</span>
            </button>

            <button
              type="button"
              onClick={() => onDeleteFixture?.(selectedFixture.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:border-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa mốc</span>
            </button>

            {onClearSelection && (
              <button
                type="button"
                aria-label="Bỏ chọn mốc"
                onClick={onClearSelection}
                className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
