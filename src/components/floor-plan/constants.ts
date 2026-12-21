import type { FixtureType, FloorPlanFixture, TableRotation, TableShape } from './types';

export const DEFAULT_CANVAS_WIDTH = 1200;
export const DEFAULT_CANVAS_HEIGHT = 750;
export const DEFAULT_GRID_SIZE = 20;
export const MAGNETIC_SNAP_THRESHOLD = 8;
export const MAX_FIXTURES_PER_AREA = 50;

export const FLOOR_PLAN_CACHE_KEY = 'h2_floor_plan_layouts_v1';
export const POS_TABLE_VIEW_MODE_KEY = 'h2_pos_table_view_mode_v1';

export interface TableShapeOption {
  value: TableShape;
  label: string;
  shortLabel: string;
}

export const TABLE_SHAPE_OPTIONS: TableShapeOption[] = [
  { value: 'square', label: 'Bàn vuông', shortLabel: 'Vuông' },
  { value: 'circle', label: 'Bàn tròn', shortLabel: 'Tròn' },
  { value: 'rect', label: 'Bàn dài / Sofa', shortLabel: 'Chữ nhật' },
  { value: 'bar', label: 'Quầy bar', shortLabel: 'Quầy bar' },
];

export interface FixturePreset {
  type: FixtureType;
  label: string;
  defaultW: number;
  defaultH: number;
}

export const FIXTURE_PRESETS: Record<FixtureType, FixturePreset> = {
  counter: {
    type: 'counter',
    label: 'Quầy pha chế',
    defaultW: 220,
    defaultH: 76,
  },
  door: {
    type: 'door',
    label: 'Cửa vào',
    defaultW: 110,
    defaultH: 44,
  },
  stairs: {
    type: 'stairs',
    label: 'Cầu thang',
    defaultW: 120,
    defaultH: 90,
  },
  wc: {
    type: 'wc',
    label: 'WC',
    defaultW: 96,
    defaultH: 76,
  },
  wall: {
    type: 'wall',
    label: 'Tường ngăn',
    defaultW: 200,
    defaultH: 20,
  },
  plant: {
    type: 'plant',
    label: 'Cây xanh',
    defaultW: 56,
    defaultH: 56,
  },
};

export const FIXTURE_LIST: FixturePreset[] = [
  FIXTURE_PRESETS.counter,
  FIXTURE_PRESETS.door,
  FIXTURE_PRESETS.stairs,
  FIXTURE_PRESETS.wc,
  FIXTURE_PRESETS.wall,
  FIXTURE_PRESETS.plant,
];

export function getDefaultTableShape(capacity: number, areaName?: string): TableShape {
  const normalizedArea = (areaName || '').toLowerCase();
  if (normalizedArea.includes('bar') || normalizedArea.includes('quầy')) {
    return 'bar';
  }
  if (capacity <= 2) return 'circle';
  if (capacity >= 6) return 'rect';
  return 'square';
}

export function getDefaultTableSize(
  capacity: number,
  shape: TableShape
): { width: number; height: number } {
  const safeCap = Math.max(1, Number(capacity) || 4);

  switch (shape) {
    case 'circle':
      if (safeCap <= 2) return { width: 96, height: 96 };
      if (safeCap <= 4) return { width: 112, height: 112 };
      return { width: 128, height: 128 };
    case 'rect':
      if (safeCap <= 4) return { width: 140, height: 92 };
      if (safeCap <= 6) return { width: 168, height: 96 };
      return { width: 196, height: 104 };
    case 'bar':
      if (safeCap <= 2) return { width: 120, height: 68 };
      return { width: 160, height: 68 };
    case 'square':
    default:
      if (safeCap <= 2) return { width: 96, height: 96 };
      if (safeCap <= 4) return { width: 112, height: 112 };
      return { width: 128, height: 128 };
  }
}

export function normalizeRotation(value?: number | null): TableRotation {
  const normalized = ((Number(value) || 0) % 360 + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized;
  }
  return 0;
}

export function rotateClockwise(current: TableRotation): TableRotation {
  const next = (current + 90) % 360;
  return normalizeRotation(next);
}

export function createFixtureFromPreset(
  type: FixtureType,
  x = 60,
  y = 60
): FloorPlanFixture {
  const preset = FIXTURE_PRESETS[type];
  return {
    id: `fix_${type}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    label: preset.label,
    x,
    y,
    w: preset.defaultW,
    h: preset.defaultH,
    rotation: 0,
  };
}
