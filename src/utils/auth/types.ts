export const ROOT_ADMIN_FALLBACK_KEY = 'h2_root_admin_fallback';

export const LEGACY_DEMO_DATA_KEYS = [
  'demoData',
  'demoData_backup',
  'demoData_timestamp',
  'demoData_import_backup',
  'demoData_excel_import_backup',
  'demoData_restore_backup',
];

export type DataRecord = Record<string, unknown>;

export interface AuthUser extends DataRecord {
  id?: string;
  IDNV?: string;
  _RowNumber?: string;
  username?: string;
  email?: string;
  Email?: string;
  fullName?: string;
  name?: string;
  role?: string;
  Image?: string;
  auth_session_id?: string;
  'Họ và Tên'?: string;
  'Chức vụ'?: string;
  'Phòng'?: string;
  'Phân quyền'?: string;
  'Vai trò'?: string;
  'Quyền View'?: string;
  'Số điện thoại'?: string;
  'Địa chỉ'?: string;
  'Ngày sinh'?: string;
  'Ngày vào làm'?: string;
  'Ghi chú'?: string;
  updatedAt?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Legacy dynamic multi-table API bus shared by 35+ caller modules
export type DynamicTableResponse = any;

export type TableDataMap = Record<string, DataRecord[]>;

export interface DataActivityLogItem {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
  status: 'success' | 'warning' | 'error';
}

export interface SelectiveClearOptions {
  resetTableStatus?: boolean;
  resetMaterialStock?: boolean;
  clearPrintQueue?: boolean;
  confirmPin?: string;
}

export interface ApiActionResult<T = DataRecord> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

export interface SyncCloudResult {
  success: boolean;
  message: string;
  summary?: unknown;
}

export const TABLE_NAME_DISPLAY_MAP: Record<string, string> = {
  DSNV: 'Nhân Viên',
  DSBAN: 'Bàn',
  HOADON: 'Hóa Đơn',
  HOADONDETAIL: 'Chi Tiết Hóa Đơn',
  DMHH: 'Sản Phẩm',
  NGUYENLIEU: 'Nguyên Liệu',
  CAUHINH: 'Cấu Hình',
  KHACHHANG: 'Khách Hàng',
  KIEMKEKHO: 'Kiểm Kê Kho',
  NHAPXUATKHO: 'Nhập Xuất Kho',
  NHACUNGCAP: 'Nhà Cung Cấp',
};

export const TABLE_PRIMARY_KEY_MAP: Record<string, string> = {
  DSNV: 'username',
  DSBAN: 'IDBAN',
  HOADON: 'IDHOADON',
  HOADONDETAIL: 'IDHOADONDETAIL',
  DMHH: 'IDSP',
  NGUYENLIEU: 'IDNguyenLieu',
  CAUHINH: 'IDCauHinh',
  KHACHHANG: 'IDKHACHHANG',
  KIEMKEKHO: 'IDKiemKe',
  NHAPXUATKHO: 'IDGiaoDich',
  NHACUNGCAP: 'IDNhaCungCap',
};

export const REQUIRED_CORE_TABLES = [
  'DSNV',
  'DSBAN',
  'HOADON',
  'HOADONDETAIL',
  'DMHH',
  'NGUYENLIEU',
  'CAUHINH',
  'KHACHHANG',
  'KIEMKEKHO',
  'NHAPXUATKHO',
  'NHACUNGCAP',
];

export function getTableDisplayName(tableName: string): string {
  return TABLE_NAME_DISPLAY_MAP[tableName] || tableName;
}

export function getPrimaryKeyForTable(tableName: string): string {
  return TABLE_PRIMARY_KEY_MAP[tableName] || 'id';
}
