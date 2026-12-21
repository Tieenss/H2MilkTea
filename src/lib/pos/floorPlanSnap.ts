import {
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  DEFAULT_GRID_SIZE,
  FLOOR_PLAN_CACHE_KEY,
  MAGNETIC_SNAP_THRESHOLD,
} from '@/components/floor-plan/constants';
import type { FloorPlanAreaLayout, SnapGuide } from '@/components/floor-plan/types';

export interface CanvasRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HybridSnapOptions {
  canvasWidth?: number;
  canvasHeight?: number;
  gridSize?: number;
  snapToGrid?: boolean;
  magneticThreshold?: number;
}

export interface HybridSnapResult {
  x: number;
  y: number;
  guides: SnapGuide[];
  snappedX: boolean;
  snappedY: boolean;
  overlappingIds: string[];
}

export function clampToCanvas(
  x: number,
  y: number,
  width: number,
  height: number,
  canvasWidth = DEFAULT_CANVAS_WIDTH,
  canvasHeight = DEFAULT_CANVAS_HEIGHT
): { x: number; y: number } {
  const maxX = Math.max(0, canvasWidth - width);
  const maxY = Math.max(0, canvasHeight - height);
  return {
    x: Math.min(maxX, Math.max(0, Math.round(x * 100) / 100)),
    y: Math.min(maxY, Math.max(0, Math.round(y * 100) / 100)),
  };
}

export function snapToGridValue(value: number, gridSize = DEFAULT_GRID_SIZE): number {
  const safeGrid = Math.max(1, Number(gridSize) || DEFAULT_GRID_SIZE);
  return Math.round(value / safeGrid) * safeGrid;
}

export function rectsOverlap(a: Omit<CanvasRect, 'id'>, b: Omit<CanvasRect, 'id'>, tolerance = 2): boolean {
  return (
    a.x + tolerance < b.x + b.width &&
    a.x + a.width - tolerance > b.x &&
    a.y + tolerance < b.y + b.height &&
    a.y + a.height - tolerance > b.y
  );
}

/**
 * Hybrid Snap Engine:
 * 1) Ưu tiên hít từ tính (Magnetic Guides) theo cạnh/tâm/ghép sát với các đối tượng lân cận trong ngưỡng `magneticThreshold` (mặc định 8px).
 * 2) Nếu trục chưa hít từ tính và `snapToGrid` đang bật -> làm tròn theo `gridSize` (mặc định 20px).
 * 3) Kẹp chặt tọa độ nằm trong biên canvas và trả về danh sách đối tượng bị chồng lấn (nếu có).
 */
export function computeHybridSnap(
  moving: { id?: string; x: number; y: number; width: number; height: number },
  peers: CanvasRect[],
  options: HybridSnapOptions = {}
): HybridSnapResult {
  const canvasWidth = options.canvasWidth ?? DEFAULT_CANVAS_WIDTH;
  const canvasHeight = options.canvasHeight ?? DEFAULT_CANVAS_HEIGHT;
  const gridSize = options.gridSize ?? DEFAULT_GRID_SIZE;
  const snapToGrid = options.snapToGrid ?? true;
  const threshold = options.magneticThreshold ?? MAGNETIC_SNAP_THRESHOLD;

  const activePeers = peers.filter((peer) => peer.id !== moving.id);

  let bestX = moving.x;
  let bestDistX = threshold + 1;
  let guideX: SnapGuide | null = null;

  let bestY = moving.y;
  let bestDistY = threshold + 1;
  let guideY: SnapGuide | null = null;

  for (const peer of activePeers) {
    const peerCenterX = peer.x + peer.width / 2;
    const peerRight = peer.x + peer.width;

    // 5 điểm neo trục X: trái-trái, phải-phải, tâm-tâm, sát cạnh phải peer, sát cạnh trái peer
    const xCandidates: Array<{ targetX: number; guidePos: number }> = [
      { targetX: peer.x, guidePos: peer.x },
      { targetX: peerRight - moving.width, guidePos: peerRight },
      { targetX: peerCenterX - moving.width / 2, guidePos: peerCenterX },
      { targetX: peerRight, guidePos: peerRight },
      { targetX: peer.x - moving.width, guidePos: peer.x },
    ];

    for (const candidate of xCandidates) {
      const dist = Math.abs(moving.x - candidate.targetX);
      if (dist <= threshold && dist < bestDistX) {
        bestDistX = dist;
        bestX = candidate.targetX;
        guideX = {
          orientation: 'vertical',
          position: Math.round(candidate.guidePos * 100) / 100,
          start: Math.min(moving.y, peer.y),
          end: Math.max(moving.y + moving.height, peer.y + peer.height),
        };
      }
    }

    const peerCenterY = peer.y + peer.height / 2;
    const peerBottom = peer.y + peer.height;

    // 5 điểm neo trục Y: trên-trên, dưới-dưới, tâm-tâm, sát cạnh dưới peer, sát cạnh trên peer
    const yCandidates: Array<{ targetY: number; guidePos: number }> = [
      { targetY: peer.y, guidePos: peer.y },
      { targetY: peerBottom - moving.height, guidePos: peerBottom },
      { targetY: peerCenterY - moving.height / 2, guidePos: peerCenterY },
      { targetY: peerBottom, guidePos: peerBottom },
      { targetY: peer.y - moving.height, guidePos: peer.y },
    ];

    for (const candidate of yCandidates) {
      const dist = Math.abs(moving.y - candidate.targetY);
      if (dist <= threshold && dist < bestDistY) {
        bestDistY = dist;
        bestY = candidate.targetY;
        guideY = {
          orientation: 'horizontal',
          position: Math.round(candidate.guidePos * 100) / 100,
          start: Math.min(moving.x, peer.x),
          end: Math.max(moving.x + moving.width, peer.x + peer.width),
        };
      }
    }
  }

  const snappedX = guideX !== null;
  const snappedY = guideY !== null;

  let nextX = snappedX ? bestX : snapToGrid ? snapToGridValue(moving.x, gridSize) : moving.x;
  let nextY = snappedY ? bestY : snapToGrid ? snapToGridValue(moving.y, gridSize) : moving.y;

  const clamped = clampToCanvas(nextX, nextY, moving.width, moving.height, canvasWidth, canvasHeight);
  nextX = clamped.x;
  nextY = clamped.y;

  const guides: SnapGuide[] = [];
  if (guideX) {
    guides.push({
      ...guideX,
      start: Math.max(0, Math.min(nextY, guideX.start)),
      end: Math.min(canvasHeight, Math.max(nextY + moving.height, guideX.end)),
    });
  }
  if (guideY) {
    guides.push({
      ...guideY,
      start: Math.max(0, Math.min(nextX, guideY.start)),
      end: Math.min(canvasWidth, Math.max(nextX + moving.width, guideY.end)),
    });
  }

  const finalRect = { x: nextX, y: nextY, width: moving.width, height: moving.height };
  const overlappingIds = activePeers
    .filter((peer) => rectsOverlap(finalRect, peer, 2))
    .map((peer) => peer.id);

  return {
    x: nextX,
    y: nextY,
    guides,
    snappedX,
    snappedY,
    overlappingIds,
  };
}

export interface AutoLayoutItemInput {
  id: string;
  width: number;
  height: number;
}

export interface AutoLayoutOptions {
  canvasWidth?: number;
  canvasHeight?: number;
  gridSize?: number;
  padding?: number;
  gapX?: number;
  gapY?: number;
  startY?: number;
}

/**
 * Tự động xếp gọn danh sách bàn theo hàng ngang, căn theo lưới, kẹp trong canvas.
 */
export function autoLayoutTables(
  items: AutoLayoutItemInput[],
  options: AutoLayoutOptions = {}
): Record<string, { x: number; y: number }> {
  const canvasWidth = options.canvasWidth ?? DEFAULT_CANVAS_WIDTH;
  const canvasHeight = options.canvasHeight ?? DEFAULT_CANVAS_HEIGHT;
  const gridSize = options.gridSize ?? DEFAULT_GRID_SIZE;
  const padding = options.padding ?? 40;
  const gapX = options.gapX ?? 32;
  const gapY = options.gapY ?? 36;

  let cursorX = padding;
  let cursorY = options.startY ?? padding;
  let rowHeight = 0;

  const result: Record<string, { x: number; y: number }> = {};

  for (const item of items) {
    if (cursorX + item.width > canvasWidth - padding && cursorX > padding) {
      cursorX = padding;
      cursorY = snapToGridValue(cursorY + rowHeight + gapY, gridSize);
      rowHeight = 0;
    }

    const clamped = clampToCanvas(
      snapToGridValue(cursorX, gridSize),
      snapToGridValue(cursorY, gridSize),
      item.width,
      item.height,
      canvasWidth,
      canvasHeight
    );

    result[item.id] = clamped;
    cursorX = snapToGridValue(clamped.x + item.width + gapX, gridSize);
    rowHeight = Math.max(rowHeight, item.height);
  }

  return result;
}

export function readFloorPlanCache(): Record<string, FloorPlanAreaLayout> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(FLOOR_PLAN_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, FloorPlanAreaLayout>;
    }
  } catch {
    // ignore corrupted cache
  }
  return {};
}

export function writeFloorPlanCache(layouts: Record<string, FloorPlanAreaLayout>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FLOOR_PLAN_CACHE_KEY, JSON.stringify(layouts));
  } catch {
    // ignore storage quota errors
  }
}

export function clearFloorPlanCache(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(FLOOR_PLAN_CACHE_KEY);
  } catch {
    // ignore
  }
}
