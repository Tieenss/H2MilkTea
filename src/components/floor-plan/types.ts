export type TableShape = 'square' | 'circle' | 'rect' | 'bar';

export type TableRotation = 0 | 90 | 180 | 270;

export type FixtureType = 'counter' | 'door' | 'stairs' | 'wc' | 'wall' | 'plant';

export type FloorPlanTableStatus = 'empty' | 'occupied' | 'selected' | 'maintenance';

export interface FloorPlanFixture {
  id: string;
  type: FixtureType;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: TableRotation;
}

export interface FloorPlanAreaLayout {
  area_name: string;
  canvas_width: number;
  canvas_height: number;
  grid_size: number;
  fixtures: FloorPlanFixture[];
  updated_at?: string;
}

export interface TablePositionPatch {
  IDBAN: string;
  pos_x: number | null;
  pos_y: number | null;
  width?: number | null;
  height?: number | null;
  shape?: TableShape | null;
  rotation?: TableRotation;
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
}

export interface FloorPlanTableItem {
  id: string;
  name: string;
  area?: string;
  capacity: number;
  status: FloorPlanTableStatus;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: TableShape;
  rotation: TableRotation;
  itemCount?: number;
  estimatedTotal?: number;
  activeStaffName?: string;
  isSelected?: boolean;
  isOtherStaffActive?: boolean;
}
