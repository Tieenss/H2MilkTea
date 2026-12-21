'use client';

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Plus, AlertTriangle } from 'lucide-react';
import {
  FloorPlanCanvas,
  FloorPlanEditorToolbar,
  FloorPlanFixtureNode,
  FloorPlanLegend,
  FloorPlanTableNode,
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  DEFAULT_GRID_SIZE,
  MAX_FIXTURES_PER_AREA,
  createFixtureFromPreset,
  getDefaultTableShape,
  getDefaultTableSize,
  normalizeRotation,
  rotateClockwise,
  type FixtureType,
  type FloorPlanAreaLayout,
  type FloorPlanFixture,
  type FloorPlanTableItem,
  type FloorPlanTableStatus,
  type SnapGuide,
  type TablePositionPatch,
  type TableRotation,
  type TableShape,
} from '@/components/floor-plan';
import {
  autoLayoutTables,
  clampToCanvas,
  computeHybridSnap,
  rectsOverlap,
  snapToGridValue,
  type CanvasRect,
} from '@/lib/pos/floorPlanSnap';
import type { Table } from '../types/table';

interface TableDraftState {
  id: string;
  name: string;
  area?: string;
  capacity: number;
  status: FloorPlanTableStatus;
  pos_x: number | null;
  pos_y: number | null;
  width: number;
  height: number;
  shape: TableShape;
  rotation: TableRotation;
}

interface DragSession {
  kind: 'table' | 'fixture';
  id: string;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  moved: boolean;
}

export interface TableFloorPlanEditorProps {
  areaName: string;
  areaTables: Table[];
  layout: FloorPlanAreaLayout | null;
  canEdit: boolean;
  onSaved: (layout: FloorPlanAreaLayout, patches: TablePositionPatch[]) => void;
}

function mapTableStatusForEditor(rawStatus?: string): FloorPlanTableStatus {
  const s = (rawStatus || '').trim();
  if (s === 'Bảo trì' || s === 'Ngưng sử dụng' || s === 'Ngừng hoạt động') {
    return 'maintenance';
  }
  if (s === 'Đang sử dụng' || s === 'Có khách') {
    return 'occupied';
  }
  return 'empty';
}

function buildInitialTableDrafts(areaTables: Table[], areaName: string): TableDraftState[] {
  return areaTables.map((t) => {
    const capacity = Math.max(1, Number(t['Sức chứa tối đa']) || 4);
    const rawShape = t.shape;
    const shape: TableShape =
      rawShape === 'square' || rawShape === 'circle' || rawShape === 'rect' || rawShape === 'bar'
        ? rawShape
        : getDefaultTableShape(capacity, t['Khu vực'] || areaName);
    const defaultSize = getDefaultTableSize(capacity, shape);
    const posX = t.pos_x !== undefined && t.pos_x !== null && Number.isFinite(Number(t.pos_x)) ? Number(t.pos_x) : null;
    const posY = t.pos_y !== undefined && t.pos_y !== null && Number.isFinite(Number(t.pos_y)) ? Number(t.pos_y) : null;
    const width = t.width && Number.isFinite(Number(t.width)) ? Number(t.width) : defaultSize.width;
    const height = t.height && Number.isFinite(Number(t.height)) ? Number(t.height) : defaultSize.height;

    return {
      id: t.IDBAN,
      name: t['Tên bàn'] || t.IDBAN,
      area: t['Khu vực'] || areaName,
      capacity,
      status: mapTableStatusForEditor(t['Trạng thái']),
      pos_x: posX,
      pos_y: posY,
      width,
      height,
      shape,
      rotation: normalizeRotation(t.rotation),
    };
  });
}

export const TableFloorPlanEditor: React.FC<TableFloorPlanEditorProps> = ({
  areaName,
  areaTables,
  layout,
  canEdit,
  onSaved,
}) => {
  const canvasWidth = layout?.canvas_width || DEFAULT_CANVAS_WIDTH;
  const canvasHeight = layout?.canvas_height || DEFAULT_CANVAS_HEIGHT;
  const gridSize = layout?.grid_size || DEFAULT_GRID_SIZE;

  const [tableDrafts, setTableDrafts] = useState<TableDraftState[]>(() =>
    buildInitialTableDrafts(areaTables, areaName)
  );
  const [fixtures, setFixtures] = useState<FloorPlanFixture[]>(() =>
    Array.isArray(layout?.fixtures) ? layout.fixtures : []
  );

  const [snapToGrid, setSnapToGrid] = useState(true);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isMobileScreen, setIsMobileScreen] = useState(false);
  const [mobileEditUnlocked, setMobileEditUnlocked] = useState(false);

  useEffect(() => {
    const syncViewport = () => {
      setIsMobileScreen(window.innerWidth < 768);
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  const effectiveCanEdit = canEdit && (!isMobileScreen || mobileEditUnlocked);

  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [overlappingIds, setOverlappingIds] = useState<Set<string>>(new Set());

  const effectiveScaleRef = useRef(1);
  const dragSessionRef = useRef<DragSession | null>(null);
  const tableDraftsRef = useRef(tableDrafts);
  const fixturesRef = useRef(fixtures);
  const snapToGridRef = useRef(snapToGrid);

  tableDraftsRef.current = tableDrafts;
  fixturesRef.current = fixtures;
  snapToGridRef.current = snapToGrid;

  // Đồng bộ lại state khi đổi khu vực hoặc dữ liệu bàn/layout thay đổi từ server (khi chưa dirty)
  useEffect(() => {
    setTableDrafts(buildInitialTableDrafts(areaTables, areaName));
    setFixtures(Array.isArray(layout?.fixtures) ? layout.fixtures : []);
    setSelectedTableId(null);
    setSelectedFixtureId(null);
    setGuides([]);
    setOverlappingIds(new Set());
    setIsDirty(false);
  }, [areaName, areaTables, layout]);

  // Cảnh báo rời trang khi có thay đổi chưa lưu
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const placedTables = useMemo(
    () => tableDrafts.filter((t) => t.pos_x !== null && t.pos_y !== null),
    [tableDrafts]
  );

  const unplacedTables = useMemo(
    () => tableDrafts.filter((t) => t.pos_x === null || t.pos_y === null),
    [tableDrafts]
  );

  const legendCounts = useMemo(() => {
    let empty = 0;
    let occupied = 0;
    let maintenance = 0;
    placedTables.forEach((t) => {
      if (t.status === 'maintenance') maintenance++;
      else if (t.status === 'occupied') occupied++;
      else empty++;
    });
    return { empty, occupied, maintenance };
  }, [placedTables]);

  const selectedTableItem: FloorPlanTableItem | null = useMemo(() => {
    const found = placedTables.find((t) => t.id === selectedTableId);
    if (!found || found.pos_x === null || found.pos_y === null) return null;
    return {
      id: found.id,
      name: found.name,
      area: found.area,
      capacity: found.capacity,
      status: found.status,
      x: found.pos_x,
      y: found.pos_y,
      width: found.width,
      height: found.height,
      shape: found.shape,
      rotation: found.rotation,
      isSelected: true,
    };
  }, [placedTables, selectedTableId]);

  const selectedFixture: FloorPlanFixture | null = useMemo(
    () => fixtures.find((f) => f.id === selectedFixtureId) || null,
    [fixtures, selectedFixtureId]
  );

  // Pointer Events Dragging cho cả Bàn và Mốc không gian
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      const scale = effectiveScaleRef.current || 1;
      const dx = (e.clientX - session.startClientX) / scale;
      const dy = (e.clientY - session.startClientY) / scale;

      if (!session.moved && Math.hypot(dx, dy) < 2) return;
      session.moved = true;

      const rawX = session.originX + dx;
      const rawY = session.originY + dy;

      const peers: CanvasRect[] = [
        ...tableDraftsRef.current
          .filter((t) => t.pos_x !== null && t.pos_y !== null)
          .map((t) => ({
            id: `table:${t.id}`,
            x: t.pos_x as number,
            y: t.pos_y as number,
            width: t.width,
            height: t.height,
          })),
        ...fixturesRef.current.map((f) => ({
          id: `fixture:${f.id}`,
          x: f.x,
          y: f.y,
          width: f.w,
          height: f.h,
        })),
      ];

      const movingPeerId = `${session.kind}:${session.id}`;
      const snapped = computeHybridSnap(
        {
          id: movingPeerId,
          x: rawX,
          y: rawY,
          width: session.width,
          height: session.height,
        },
        peers,
        {
          canvasWidth,
          canvasHeight,
          gridSize,
          snapToGrid: snapToGridRef.current,
        }
      );

      setGuides(snapped.guides);
      if (session.kind === 'table') {
        const overlapTableIds = snapped.overlappingIds
          .filter((pid) => pid.startsWith('table:'))
          .map((pid) => pid.slice(6));
        setOverlappingIds(
          overlapTableIds.length > 0 ? new Set([session.id, ...overlapTableIds]) : new Set()
        );
        setTableDrafts((prev) =>
          prev.map((t) =>
            t.id === session.id ? { ...t, pos_x: snapped.x, pos_y: snapped.y } : t
          )
        );
      } else {
        setOverlappingIds(new Set());
        setFixtures((prev) =>
          prev.map((f) => (f.id === session.id ? { ...f, x: snapped.x, y: snapped.y } : f))
        );
      }
      setIsDirty(true);
    };

    const handlePointerUp = () => {
      if (!dragSessionRef.current) return;
      dragSessionRef.current = null;
      setDraggingId(null);
      setGuides([]);
      setOverlappingIds(new Set());
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [canvasWidth, canvasHeight, gridSize]);

  const handleTablePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, table: FloorPlanTableItem) => {
      setSelectedTableId(table.id);
      setSelectedFixtureId(null);
      if (!effectiveCanEdit) return;
      e.preventDefault();
      dragSessionRef.current = {
        kind: 'table',
        id: table.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: table.x,
        originY: table.y,
        width: table.width,
        height: table.height,
        moved: false,
      };
      setDraggingId(`table:${table.id}`);
    },
    [effectiveCanEdit]
  );

  const handleFixturePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, fixture: FloorPlanFixture) => {
      setSelectedFixtureId(fixture.id);
      setSelectedTableId(null);
      if (!effectiveCanEdit) return;
      e.preventDefault();
      dragSessionRef.current = {
        kind: 'fixture',
        id: fixture.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: fixture.x,
        originY: fixture.y,
        width: fixture.w,
        height: fixture.h,
        moved: false,
      };
      setDraggingId(`fixture:${fixture.id}`);
    },
    [effectiveCanEdit]
  );

  const findFreeSpot = useCallback(
    (width: number, height: number, occupiedRects: Array<{ x: number; y: number; width: number; height: number }>) => {
      const padding = 40;
      const stepX = Math.max(gridSize, 40);
      const stepY = Math.max(gridSize, 40);
      const maxX = Math.max(padding, canvasWidth - width - padding);
      const maxY = Math.max(padding, canvasHeight - height - padding);

      for (let y = padding; y <= maxY; y += stepY) {
        for (let x = padding; x <= maxX; x += stepX) {
          const candidate = {
            x: snapToGridValue(x, gridSize),
            y: snapToGridValue(y, gridSize),
            width,
            height,
          };
          const hasCollision = occupiedRects.some((rect) => rectsOverlap(candidate, rect, -8));
          if (!hasCollision) {
            return clampToCanvas(candidate.x, candidate.y, width, height, canvasWidth, canvasHeight);
          }
        }
      }

      const fallbackOffset = (occupiedRects.length % 8) * 24;
      return clampToCanvas(padding + fallbackOffset, padding + fallbackOffset, width, height, canvasWidth, canvasHeight);
    },
    [canvasWidth, canvasHeight, gridSize]
  );

  const handlePlaceSingleTable = useCallback(
    (tableId: string) => {
      if (!canEdit) return;
      setTableDrafts((prev) => {
        const target = prev.find((t) => t.id === tableId);
        if (!target) return prev;
        const occupiedRects = [
          ...prev
            .filter((t) => t.id !== tableId && t.pos_x !== null && t.pos_y !== null)
            .map((t) => ({ x: t.pos_x as number, y: t.pos_y as number, width: t.width, height: t.height })),
          ...fixturesRef.current.map((f) => ({ x: f.x, y: f.y, width: f.w, height: f.h })),
        ];
        const pos = findFreeSpot(target.width, target.height, occupiedRects);
        return prev.map((t) =>
          t.id === tableId ? { ...t, pos_x: pos.x, pos_y: pos.y } : t
        );
      });
      setSelectedTableId(tableId);
      setSelectedFixtureId(null);
      setIsDirty(true);
    },
    [canEdit, findFreeSpot]
  );

  const handleAutoLayout = useCallback(() => {
    if (!canEdit) return;
    setTableDrafts((prev) => {
      const positions = autoLayoutTables(
        prev.map((t) => ({ id: t.id, width: t.width, height: t.height })),
        { canvasWidth, canvasHeight, gridSize, padding: 40, gapX: 32, gapY: 36 }
      );
      return prev.map((t) => {
        const nextPos = positions[t.id];
        return nextPos ? { ...t, pos_x: nextPos.x, pos_y: nextPos.y } : t;
      });
    });
    setIsDirty(true);
    toast.success('Đã tự động xếp gọn các bàn trong khu vực');
  }, [canEdit, canvasWidth, canvasHeight, gridSize]);

  const handleAddFixture = useCallback(
    (type: FixtureType) => {
      if (!canEdit) return;
      if (fixtures.length >= MAX_FIXTURES_PER_AREA) {
        toast.error(`Mỗi khu vực chỉ được tối đa ${MAX_FIXTURES_PER_AREA} mốc không gian.`);
        return;
      }
      const preset = createFixtureFromPreset(type, 60, 60);
      const occupiedRects = [
        ...tableDraftsRef.current
          .filter((t) => t.pos_x !== null && t.pos_y !== null)
          .map((t) => ({ x: t.pos_x as number, y: t.pos_y as number, width: t.width, height: t.height })),
        ...fixturesRef.current.map((f) => ({ x: f.x, y: f.y, width: f.w, height: f.h })),
      ];
      const spot = findFreeSpot(preset.w, preset.h, occupiedRects);
      const newFixture: FloorPlanFixture = { ...preset, x: spot.x, y: spot.y };
      setFixtures((prev) => [...prev, newFixture]);
      setSelectedFixtureId(newFixture.id);
      setSelectedTableId(null);
      setIsDirty(true);
    },
    [canEdit, fixtures.length, findFreeSpot]
  );

  const handleChangeTableShape = useCallback(
    (tableId: string, shape: TableShape) => {
      if (!canEdit) return;
      setTableDrafts((prev) =>
        prev.map((t) => {
          if (t.id !== tableId) return t;
          const nextSize = getDefaultTableSize(t.capacity, shape);
          const clamped =
            t.pos_x !== null && t.pos_y !== null
              ? clampToCanvas(t.pos_x, t.pos_y, nextSize.width, nextSize.height, canvasWidth, canvasHeight)
              : null;
          return {
            ...t,
            shape,
            width: nextSize.width,
            height: nextSize.height,
            pos_x: clamped ? clamped.x : t.pos_x,
            pos_y: clamped ? clamped.y : t.pos_y,
          };
        })
      );
      setIsDirty(true);
    },
    [canEdit, canvasWidth, canvasHeight]
  );

  const handleRotateTable = useCallback(
    (tableId: string) => {
      if (!canEdit) return;
      setTableDrafts((prev) =>
        prev.map((t) => (t.id === tableId ? { ...t, rotation: rotateClockwise(t.rotation) } : t))
      );
      setIsDirty(true);
    },
    [canEdit]
  );

  const handleRemoveTableFromMap = useCallback(
    (tableId: string) => {
      if (!canEdit) return;
      setTableDrafts((prev) =>
        prev.map((t) => (t.id === tableId ? { ...t, pos_x: null, pos_y: null } : t))
      );
      setSelectedTableId(null);
      setIsDirty(true);
    },
    [canEdit]
  );

  const handleUpdateFixtureLabel = useCallback(
    (fixtureId: string, label: string) => {
      if (!canEdit) return;
      setFixtures((prev) =>
        prev.map((f) => (f.id === fixtureId ? { ...f, label: label.slice(0, 80) } : f))
      );
      setIsDirty(true);
    },
    [canEdit]
  );

  const handleResizeFixture = useCallback(
    (fixtureId: string, deltaW: number, deltaH: number) => {
      if (!canEdit) return;
      setFixtures((prev) =>
        prev.map((f) => {
          if (f.id !== fixtureId) return f;
          const nextW = Math.min(canvasWidth, Math.max(20, f.w + deltaW));
          const nextH = Math.min(canvasHeight, Math.max(16, f.h + deltaH));
          const clamped = clampToCanvas(f.x, f.y, nextW, nextH, canvasWidth, canvasHeight);
          return { ...f, w: nextW, h: nextH, x: clamped.x, y: clamped.y };
        })
      );
      setIsDirty(true);
    },
    [canEdit, canvasWidth, canvasHeight]
  );

  const handleRotateFixture = useCallback(
    (fixtureId: string) => {
      if (!canEdit) return;
      setFixtures((prev) =>
        prev.map((f) => (f.id === fixtureId ? { ...f, rotation: rotateClockwise(f.rotation) } : f))
      );
      setIsDirty(true);
    },
    [canEdit]
  );

  const handleDeleteFixture = useCallback(
    (fixtureId: string) => {
      if (!canEdit) return;
      setFixtures((prev) => prev.filter((f) => f.id !== fixtureId));
      setSelectedFixtureId(null);
      setIsDirty(true);
    },
    [canEdit]
  );

  const handleReset = useCallback(() => {
    setTableDrafts(buildInitialTableDrafts(areaTables, areaName));
    setFixtures(Array.isArray(layout?.fixtures) ? layout.fixtures : []);
    setSelectedTableId(null);
    setSelectedFixtureId(null);
    setGuides([]);
    setOverlappingIds(new Set());
    setIsDirty(false);
    toast.info('Đã hoàn tác thay đổi chưa lưu');
  }, [areaTables, areaName, layout]);

  const handleSave = useCallback(async () => {
    if (!canEdit || isSaving) return;
    setIsSaving(true);
    try {
      const tablePatches: TablePositionPatch[] = tableDrafts.map((t) => ({
        IDBAN: t.id,
        pos_x: t.pos_x,
        pos_y: t.pos_y,
        width: t.width,
        height: t.height,
        shape: t.shape,
        rotation: t.rotation,
      }));

      const response = await fetch('/api/tables/floor-plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          area_name: areaName,
          canvas_width: canvasWidth,
          canvas_height: canvasHeight,
          grid_size: gridSize,
          fixtures,
          tables: tablePatches,
        }),
      });

      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Không thể lưu sơ đồ mặt bằng.');
      }

      const savedLayout: FloorPlanAreaLayout = payload.layout || {
        area_name: areaName,
        canvas_width: canvasWidth,
        canvas_height: canvasHeight,
        grid_size: gridSize,
        fixtures,
        updated_at: new Date().toISOString(),
      };

      setIsDirty(false);
      onSaved(savedLayout, tablePatches);
      toast.success(`Đã lưu sơ đồ khu vực "${areaName}" thành công`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Lỗi khi lưu sơ đồ mặt bằng';
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }, [canEdit, isSaving, tableDrafts, areaName, canvasWidth, canvasHeight, gridSize, fixtures, onSaved]);

  return (
    <div className="space-y-4">
      {!canEdit && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Bạn đang ở chế độ xem sơ đồ. Chỉ Admin hoặc Quản lý mới có quyền kéo thả và lưu bố cục.</span>
        </div>
      )}

      {canEdit && isMobileScreen && !mobileEditUnlocked && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/80 dark:bg-indigo-950/30 text-xs text-indigo-900 dark:text-indigo-200">
          <span>
            Thiết kế kéo-thả sơ đồ thuận tiện nhất trên máy tính/tablet. Hiện đang khóa kéo để tránh vuốt nhầm làm lệch bàn.
          </span>
          <button
            type="button"
            onClick={() => setMobileEditUnlocked(true)}
            className="px-2.5 py-1 rounded-md font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shrink-0"
          >
            Mở khóa kéo thả
          </button>
        </div>
      )}

      {effectiveCanEdit && (
        <FloorPlanEditorToolbar
          snapToGrid={snapToGrid}
          onToggleSnapToGrid={() => setSnapToGrid((prev) => !prev)}
          onAutoLayout={handleAutoLayout}
          onAddFixture={handleAddFixture}
          onReset={handleReset}
          onSave={handleSave}
          isDirty={isDirty}
          isSaving={isSaving}
          canSave={canEdit}
          selectedTable={selectedTableItem}
          selectedFixture={selectedFixture}
          onChangeTableShape={handleChangeTableShape}
          onRotateTable={handleRotateTable}
          onRemoveTableFromMap={handleRemoveTableFromMap}
          onUpdateFixtureLabel={handleUpdateFixtureLabel}
          onResizeFixture={handleResizeFixture}
          onRotateFixture={handleRotateFixture}
          onDeleteFixture={handleDeleteFixture}
          onClearSelection={() => {
            setSelectedTableId(null);
            setSelectedFixtureId(null);
          }}
        />
      )}

      {/* Khay bàn chưa xếp lên sơ đồ */}
      {unplacedTables.length > 0 && (
        <div className="rounded-theme-card border border-dashed border-amber-300 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              Bàn chưa xếp lên sơ đồ ({unplacedTables.length}) — bấm vào từng bàn để đặt lên bản đồ hoặc dùng “Tự xếp nhanh”
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {unplacedTables.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={!canEdit}
                onClick={() => handlePlaceSingleTable(t.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-300/90 dark:border-amber-700 bg-white dark:bg-slate-900 text-stone-800 dark:text-slate-100 hover:border-theme-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-primary transition-colors disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5 text-theme-primary" aria-hidden="true" />
                <span>{t.name}</span>
                <span className="text-[11px] text-stone-500 dark:text-slate-400 tabular-nums">
                  ({t.capacity}p)
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Canvas sơ đồ */}
      <FloorPlanCanvas
        width={canvasWidth}
        height={canvasHeight}
        gridSize={gridSize}
        showGrid={snapToGrid && effectiveCanEdit}
        guides={guides}
        mode={effectiveCanEdit ? 'edit' : 'view'}
        areaLabel={`Khu vực ${areaName} • ${placedTables.length}/${areaTables.length} bàn`}
        onScaleChange={(s) => {
          effectiveScaleRef.current = s;
        }}
        onBackgroundClick={() => {
          setSelectedTableId(null);
          setSelectedFixtureId(null);
        }}
        topLeftSlot={<FloorPlanLegend counts={legendCounts} />}
      >
        {fixtures.map((fixture) => (
          <FloorPlanFixtureNode
            key={fixture.id}
            fixture={fixture}
            mode={effectiveCanEdit ? 'edit' : 'view'}
            isSelected={selectedFixtureId === fixture.id}
            isDragging={draggingId === `fixture:${fixture.id}`}
            onSelect={(f) => {
              setSelectedFixtureId(f.id);
              setSelectedTableId(null);
            }}
            onPointerDown={handleFixturePointerDown}
          />
        ))}

        {placedTables.map((t) => {
          const item: FloorPlanTableItem = {
            id: t.id,
            name: t.name,
            area: t.area,
            capacity: t.capacity,
            status: t.status,
            x: t.pos_x as number,
            y: t.pos_y as number,
            width: t.width,
            height: t.height,
            shape: t.shape,
            rotation: t.rotation,
            isSelected: selectedTableId === t.id,
          };
          return (
            <FloorPlanTableNode
              key={t.id}
              table={item}
              mode={effectiveCanEdit ? 'edit' : 'view'}
              isDragging={draggingId === `table:${t.id}`}
              hasOverlapWarning={overlappingIds.has(t.id)}
              onSelect={(selected) => {
                setSelectedTableId(selected.id);
                setSelectedFixtureId(null);
              }}
              onPointerDown={handleTablePointerDown}
            />
          );
        })}
      </FloorPlanCanvas>
    </div>
  );
};
