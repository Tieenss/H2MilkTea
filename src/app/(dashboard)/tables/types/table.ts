export type TableShape = 'square' | 'circle' | 'rect' | 'bar';

export interface Table {
  IDBAN: string;
  'Tên bàn': string;
  'Sức chứa tối đa': number;
  'Trạng thái': string;
  'Khu vực'?: string;
  pos_x?: number | null;
  pos_y?: number | null;
  width?: number | null;
  height?: number | null;
  shape?: TableShape | null;
  rotation?: 0 | 90 | 180 | 270 | null;
  [key: string]: any;
}

export interface TableFormData {
  IDBAN: string;
  'Tên bàn': string;
  'Sức chứa tối đa': number;
  'Trạng thái': string;
  'Khu vực'?: string;
  pos_x?: number | null;
  pos_y?: number | null;
  width?: number | null;
  height?: number | null;
  shape?: TableShape | null;
  rotation?: 0 | 90 | 180 | 270 | null;
}
