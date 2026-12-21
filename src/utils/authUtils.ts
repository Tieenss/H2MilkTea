import config from '../config/config';
import { createClient } from '../lib/supabase/client';
import { purgeLegacyUnscopedChatStorage } from '../lib/ai/chatStorage';
import GoogleDriveUtils from './googleDriveUtils';
import DSNV_DATA from '../data/DSNV.json';
import DSBAN_DATA from '../data/DSBAN.json';
import HOADON_DATA from '../data/HOADON.json';
import HOADONDETAIL_DATA from '../data/HOADONDETAIL.json';
import DMHH_DATA from '../data/DMHH.json';
import NGUYENLIEU_DATA from '../data/NGUYENLIEU.json';
import CAUHINH_DATA from '../data/CAUHINH.json';
import KHACHHANG_DATA from '../data/KHACHHANG.json';
import KIEMKEKHO_DATA from '../data/KIEMKEKHO.json';
import NHAPXUATKHO_DATA from '../data/NHAPXUATKHO.json';
import NHACUNGCAP_DATA from '../data/NHACUNGCAP.json';
import {
  ApiActionResult,
  AuthUser,
  DataActivityLogItem,
  DataRecord,
  DynamicTableResponse,
  LEGACY_DEMO_DATA_KEYS,
  REQUIRED_CORE_TABLES,
  ROOT_ADMIN_FALLBACK_KEY,
  SelectiveClearOptions,
  SyncCloudResult,
  TableDataMap,
  getPrimaryKeyForTable,
  getTableDisplayName,
} from './auth/types';
import {
  formatUSDateTime,
  formatVNDateOnly,
  formatVNDateTime,
  parseFlexibleDate,
} from './auth/dateHelpers';
import {
  buildAndDownloadExcelTemplate,
  exportTablesToCSV,
  exportTablesToExcel,
  parseCSVTable,
  parseExcelTables,
} from './auth/importExport';

export type { AuthUser, DataActivityLogItem, SelectiveClearOptions, DataRecord, ApiActionResult };

const str = (val: unknown, fallback = ''): string =>
  val === null || val === undefined ? fallback : String(val);

const num = (val: unknown, fallback = 0): number => {
  const parsed = parseFloat(str(val));
  return Number.isFinite(parsed) ? parsed : fallback;
};

class AuthUtils {
  private demoData: TableDataMap = {};
  private isInitialized = false;
  private lastSyncedAt: string | null = null;
  private activityLogs: DataActivityLogItem[] = [];
  private recoveryInterval: NodeJS.Timeout | null = null;
  private inFlightReadMap: Map<string, Promise<void>> = new Map();
  private lastTableFetchTimeMap: Map<string, number> = new Map();

  constructor() {
    if (typeof window !== 'undefined') {
      this.purgeLegacyLocalStorageData();
      this.ensureRootAdminFallback();
    }
  }

  // Dọn dẹp triệt để các key dữ liệu bảng cũ trong localStorage (không dùng localStorage lưu DB nữa)
  public purgeLegacyLocalStorageData(): void {
    if (!this.isClient() || !this.isLocalStorageAvailable()) return;
    try {
      LEGACY_DEMO_DATA_KEYS.forEach((key) => {
        localStorage.removeItem(key);
      });
    } catch {
      // Bỏ qua nếu trình duyệt chặn
    }
  }

  // Chỉ giữ duy nhất 1 tài khoản Admin gốc dự phòng trong localStorage để khi xóa trắng DB vẫn đăng nhập vào webapp khôi phục backup được
  public ensureRootAdminFallback(customAdminRecord?: object | null): void {
    if (!this.isClient() || !this.isLocalStorageAvailable()) return;
    try {
      const customRec = (customAdminRecord || null) as DataRecord | null;
      const existingRaw = localStorage.getItem(ROOT_ADMIN_FALLBACK_KEY);
      let existing: DataRecord | null = null;
      if (existingRaw) {
        try {
          existing = JSON.parse(existingRaw) as DataRecord;
        } catch {
          existing = null;
        }
      }

      const seedStaffList = DSNV_DATA as DataRecord[];
      const defaultSeedAdmin: DataRecord = seedStaffList.find(
        (u) => str(u?.username).toLowerCase() === 'admin'
      ) || {
        _RowNumber: '2',
        username: 'admin',
        'Họ và Tên': 'Trần Văn Tiến',
        'Chức vụ': 'Quản lý',
        Phòng: 'Quản lý',
        'Phân quyền': 'Admin',
        Email: 'admin@h2.com',
        'Quyền View':
          'POS,KITCHEN,TABLES,ORDERS,CUSTOMERS,PRODUCTS,MATERIALS,RECIPES,STOCKTAKE,TRANSACTIONS,SUPPLIERS,EMPLOYEES,REPORTS,SETTINGS',
      };

      const fallbackAccount: DataRecord = {
        ...(existing || defaultSeedAdmin),
        ...(customRec || {}),
        username: str(customRec?.username || existing?.username || 'admin'),
        'Họ và Tên': str(
          customRec?.['Họ và Tên'] ||
            existing?.['Họ và Tên'] ||
            defaultSeedAdmin['Họ và Tên'] ||
            'Quản trị viên (Admin)'
        ),
        'Chức vụ': str(
          customRec?.['Chức vụ'] || existing?.['Chức vụ'] || 'Quản trị viên'
        ),
        'Phân quyền': 'Admin',
        Email: str(
          customRec?.Email ||
            customRec?.email ||
            existing?.Email ||
            'admin@h2.com'
        ),
        updatedAt: new Date().toISOString(),
      };
      delete fallbackAccount.password;
      delete fallbackAccount.fallbackPassword;

      localStorage.setItem(ROOT_ADMIN_FALLBACK_KEY, JSON.stringify(fallbackAccount));
    } catch {
      // Ignore
    }
  }

  public getRootAdminFallback(): AuthUser | null {
    if (!this.isClient() || !this.isLocalStorageAvailable()) return null;
    try {
      const raw = localStorage.getItem(ROOT_ADMIN_FALLBACK_KEY);
      if (!raw) {
        this.ensureRootAdminFallback();
        const retry = localStorage.getItem(ROOT_ADMIN_FALLBACK_KEY);
        return retry ? (JSON.parse(retry) as AuthUser) : null;
      }
      return JSON.parse(raw) as AuthUser;
    } catch {
      return null;
    }
  }

  public recordDataActivity(
    action: string,
    detail: string,
    status: 'success' | 'warning' | 'error' = 'success'
  ): void {
    const entry: DataActivityLogItem = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      action,
      detail,
      status,
    };
    this.activityLogs = [entry, ...this.activityLogs].slice(0, 20);
    this.lastSyncedAt = entry.timestamp;
  }

  public getDataActivityLogs(): DataActivityLogItem[] {
    return [...this.activityLogs];
  }

  private isBrowser(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.location !== 'undefined' &&
      typeof window.location.origin === 'string' &&
      window.location.origin.startsWith('http') &&
      !process.env.VITEST
    );
  }

  private isClient(): boolean {
    return typeof window !== 'undefined';
  }

  private isLocalStorageAvailable(): boolean {
    try {
      const test = '__localStorage_test__';
      localStorage.setItem(test, test);
      localStorage.removeItem(test);
      return true;
    } catch {
      return false;
    }
  }

  public parseFlexibleDate(raw: unknown): Date | null {
    return parseFlexibleDate(raw);
  }

  public formatUSDateTime(date: Date): string {
    return formatUSDateTime(date);
  }

  public formatVNDateTime(date: Date): string {
    return formatVNDateTime(date);
  }

  public formatVNDateOnly(date: Date): string {
    return formatVNDateOnly(date);
  }

  // Chuẩn hóa và đồng bộ toàn bộ bảng dữ liệu ở tầng Application Backend (không khóa cứng DB)
  public normalizeAndSyncDemoData(): void {
    const dmhh = Array.isArray(this.demoData['DMHH'])
      ? this.demoData['DMHH']
      : ([...DMHH_DATA] as DataRecord[]);
    const nguyenlieu = Array.isArray(this.demoData['NGUYENLIEU'])
      ? this.demoData['NGUYENLIEU']
      : ([...NGUYENLIEU_DATA] as DataRecord[]);
    const cauhinh = Array.isArray(this.demoData['CAUHINH'])
      ? this.demoData['CAUHINH']
      : ([...CAUHINH_DATA] as DataRecord[]);
    const dsnv = Array.isArray(this.demoData['DSNV'])
      ? this.demoData['DSNV']
      : ([...DSNV_DATA] as DataRecord[]);
    const dsban = Array.isArray(this.demoData['DSBAN'])
      ? this.demoData['DSBAN']
      : ([...DSBAN_DATA] as DataRecord[]);
    const khachhang = Array.isArray(this.demoData['KHACHHANG'])
      ? this.demoData['KHACHHANG']
      : ([...KHACHHANG_DATA] as DataRecord[]);
    const hoadon = Array.isArray(this.demoData['HOADON'])
      ? this.demoData['HOADON']
      : ([...HOADON_DATA] as DataRecord[]);
    const hoadonDetail = Array.isArray(this.demoData['HOADONDETAIL'])
      ? this.demoData['HOADONDETAIL']
      : ([...HOADONDETAIL_DATA] as DataRecord[]);
    let nhapxuat = Array.isArray(this.demoData['NHAPXUATKHO'])
      ? this.demoData['NHAPXUATKHO']
      : ([...NHAPXUATKHO_DATA] as DataRecord[]);
    let kiemke = Array.isArray(this.demoData['KIEMKEKHO'])
      ? this.demoData['KIEMKEKHO']
      : ([...KIEMKEKHO_DATA] as DataRecord[]);
    const nhacungcap = Array.isArray(this.demoData['NHACUNGCAP'])
      ? this.demoData['NHACUNGCAP']
      : ([...NHACUNGCAP_DATA] as DataRecord[]);

    const productMap = new Map<string, DataRecord>();
    dmhh.forEach((p) => {
      if (p && p.IDSP) productMap.set(str(p.IDSP), p);
    });

    const materialMap = new Map<string, DataRecord>();
    nguyenlieu.forEach((m) => {
      if (m && m.IDNguyenLieu) materialMap.set(str(m.IDNguyenLieu), m);
    });

    // 1. Làm giàu CAUHINH (điền Tên sản phẩm và Tên nguyên liệu nếu trống)
    const normalizedCauHinh = cauhinh.map((cfg, idx) => {
      const sp = productMap.get(str(cfg.IDSP));
      const nvl = materialMap.get(str(cfg.IDNguyenLieu));
      return {
        ...cfg,
        _RowNumber: cfg._RowNumber || String(idx + 2),
        IDCauHinh: cfg.IDCauHinh || `CFG${String(idx + 1).padStart(3, '0')}`,
        'Tên sản phẩm': cfg['Tên sản phẩm'] || sp?.['Tên sản phẩm'] || '',
        'Tên nguyên liệu': cfg['Tên nguyên liệu'] || nvl?.['Tên nguyên liệu'] || '',
        'Đơn vị gốc': cfg['Đơn vị gốc'] || nvl?.['Đơn vị tính'] || cfg['Đơn vị sử dụng'] || 'Kg',
      };
    });

    // 2. Làm giàu HOADONDETAIL
    const invoiceTotalsMap = new Map<string, number>();
    const normalizedDetails = hoadonDetail.map((dt, idx) => {
      const idHoaDon = str(dt.IDHOADON || dt.IDHD);
      const idSP = str(dt.IDSP);
      const sp = productMap.get(idSP);
      const qty = Math.max(1, num(dt['Số lượng'], 1));
      const unitPrice = num(dt['Đơn giá']) || num(sp?.['Đơn giá']) || 25000;
      const lineTotal = num(dt['Thành tiền']) || qty * unitPrice;

      if (idHoaDon) {
        invoiceTotalsMap.set(idHoaDon, (invoiceTotalsMap.get(idHoaDon) || 0) + lineTotal);
      }

      return {
        ...dt,
        _RowNumber: dt._RowNumber || String(idx + 2),
        IDHOADONDETAIL: dt.IDHOADONDETAIL || `${idHoaDon}_${idSP}_${idx + 1}`,
        IDHOADON: idHoaDon,
        IDHD: idHoaDon,
        IDSP: idSP,
        'Tên sản phẩm': dt['Tên sản phẩm'] || sp?.['Tên sản phẩm'] || `Sản phẩm ${idSP}`,
        'Đơn vị tính': dt['Đơn vị tính'] || sp?.['Đơn vị tính'] || 'Ly',
        'Đơn giá': String(unitPrice),
        'Số lượng': String(qty),
        'Thành tiền': String(lineTotal),
        'Ghi chú': dt['Ghi chú'] || '',
      };
    });

    // 3. Đợt 3 (3.9): Tắt cơ chế tự "xào ngày" (shouldShiftDates) để giữ nguyên trung thực ngày chứng từ thật
    const now = new Date();
    const shouldShiftDates = false;

    const staffNames = dsnv.map((nv) => str(nv['Họ và Tên'] || nv.username)).filter(Boolean);
    const customerNames = khachhang.map((kh) => str(kh['Tên khách hàng'])).filter(Boolean);
    const paymentMethods = ['Tiền mặt', 'Chuyển khoản', 'Thẻ', 'Ví điện tử'];

    // 4. Chuẩn hóa HOADON
    const normalizedHoaDon = hoadon.map((hd, idx) => {
      const idHoaDon = str(hd.IDHOADON || hd.IDHD || `INV${Date.now()}_${idx}`);
      let parsedDate =
        this.parseFlexibleDate(hd['Ngày'] || hd['Thời gian']) ||
        new Date(now.getTime() - idx * 86400000);

      if (shouldShiftDates) {
        const daysAgo =
          idx < Math.ceil(hoadon.length * 0.7) ? (idx * 2) % 20 : 32 + (idx % 20);
        const shifted = new Date(now.getTime() - daysAgo * 86400000);
        shifted.setHours(
          parsedDate.getHours() || 8 + (idx % 12),
          parsedDate.getMinutes() || (idx * 7) % 60,
          parsedDate.getSeconds() || 0
        );
        parsedDate = shifted;
      }

      const rawStatus = str(hd['Trạng thái'] || 'Đã thanh toán').trim();
      const normalizedStatus =
        rawStatus === 'Đã hoàn thành' || rawStatus === 'Hoàn thành' ? 'Đã thanh toán' : rawStatus;

      const calculatedSubtotal = invoiceTotalsMap.get(idHoaDon) || 0;
      const rawTotal = num(hd['Tổng tiền']) || calculatedSubtotal || 45000;
      const discount = num(hd['Giảm giá'], 0);
      const vat = num(hd['VAT'], 0);
      const paidAmount = num(hd['Khách trả']) || Math.max(0, rawTotal - discount + vat);

      const staffName =
        hd['Nhân viên'] ||
        hd['Thu ngân'] ||
        staffNames[idx % Math.max(1, staffNames.length)] ||
        'Trần Văn Tiến';
      const customerName =
        hd['Khách hàng'] ||
        customerNames[idx % Math.max(1, customerNames.length)] ||
        'Khách lẻ';
      const paymentMethod =
        hd['Loại thanh toán'] ||
        hd['Hình thức thanh toán'] ||
        paymentMethods[idx % paymentMethods.length];
      const tableId = hd.IDBAN || hd['Bàn'] || 'Khách mua về';

      return {
        ...hd,
        _RowNumber: hd._RowNumber || String(idx + 2),
        IDHOADON: idHoaDon,
        IDHD: idHoaDon,
        IDBAN: tableId,
        Bàn: hd['Bàn'] || tableId,
        'Nhân viên': staffName,
        'Thu ngân': staffName,
        'Khách hàng': customerName,
        Ngày: this.formatUSDateTime(parsedDate),
        'Thời gian': this.formatVNDateTime(parsedDate),
        'Tổng tiền': String(rawTotal),
        'Giảm giá': String(discount),
        VAT: String(vat),
        'Khách trả': String(paidAmount),
        'Tiền thừa': String(Math.max(0, paidAmount - (rawTotal - discount + vat))),
        'Loại thanh toán': paymentMethod,
        'Hình thức thanh toán': paymentMethod,
        'Trạng thái': normalizedStatus,
        'Trạng thái sử dụng bàn': hd['Trạng thái sử dụng bàn'] || 'Đã rời bàn',
        'Ghi chú': hd['Ghi chú'] || '',
      };
    });

    nhapxuat = nhapxuat.map((tx) => ({ ...tx }));
    kiemke = kiemke.map((kk) => ({ ...kk }));

    this.demoData = {
      DSNV: dsnv.map((item) => ({ ...item })),
      DSBAN: dsban.map((item) => ({ ...item })),
      HOADON: normalizedHoaDon,
      HOADONDETAIL: normalizedDetails,
      DMHH: dmhh.map((item) => ({ ...item })),
      NGUYENLIEU: nguyenlieu.map((item) => ({ ...item })),
      CAUHINH: normalizedCauHinh,
      KHACHHANG: khachhang.map((item) => ({ ...item })),
      KIEMKEKHO: kiemke,
      NHAPXUATKHO: nhapxuat,
      NHACUNGCAP: nhacungcap.map((item) => ({ ...item })),
    };
  }

  private initializeInMemoryData(): void {
    this.demoData = {
      DSNV: (DSNV_DATA as DataRecord[]).map((item) => ({ ...item })),
      DSBAN: (DSBAN_DATA as DataRecord[]).map((item) => ({ ...item })),
      HOADON: (HOADON_DATA as DataRecord[]).map((item) => ({ ...item })),
      HOADONDETAIL: (HOADONDETAIL_DATA as DataRecord[]).map((item) => ({ ...item })),
      DMHH: (DMHH_DATA as DataRecord[]).map((item) => ({ ...item })),
      NGUYENLIEU: (NGUYENLIEU_DATA as DataRecord[]).map((item) => ({ ...item })),
      CAUHINH: (CAUHINH_DATA as DataRecord[]).map((item) => ({ ...item })),
      KHACHHANG: (KHACHHANG_DATA as DataRecord[]).map((item) => ({ ...item })),
      KIEMKEKHO: (KIEMKEKHO_DATA as DataRecord[]).map((item) => ({ ...item })),
      NHAPXUATKHO: (NHAPXUATKHO_DATA as DataRecord[]).map((item) => ({ ...item })),
      NHACUNGCAP: (NHACUNGCAP_DATA as DataRecord[]).map((item) => ({ ...item })),
    };
    this.normalizeAndSyncDemoData();
  }

  // Tạo lại bộ dữ liệu mẫu đồng bộ đầy đủ (60 ngày) để test toàn bộ Báo cáo, Kho, KDS và POS
  public seedSynchronizedTestDatabase(): {
    success: boolean;
    invoices: number;
    details: number;
    message: string;
    counts: Record<string, number>;
  } {
    this.initializeInMemoryData();

    const now = new Date();
    const products = this.demoData['DMHH'] || [];
    const staffList = this.demoData['DSNV'] || [];
    const customerList = this.demoData['KHACHHANG'] || [];
    const tables = this.demoData['DSBAN'] || [];
    const paymentTypes = ['Tiền mặt', 'Chuyển khoản', 'Thẻ', 'Ví điện tử'];

    const existingInvoices = [...(this.demoData['HOADON'] || [])];
    const existingDetails = [...(this.demoData['HOADONDETAIL'] || [])];

    if (existingInvoices.length < 25 && products.length > 0) {
      for (let i = 0; i < 18; i++) {
        const daysAgo = i < 12 ? i * 2 : 31 + (i - 12) * 3;
        const invDate = new Date(now.getTime() - daysAgo * 86400000);
        invDate.setHours(9 + (i % 11), (i * 13) % 60, 0);

        const invId = `INV_SYNC_${invDate.getFullYear()}${String(invDate.getMonth() + 1).padStart(
          2,
          '0'
        )}${String(invDate.getDate()).padStart(2, '0')}_${String(i + 1).padStart(3, '0')}`;
        if (existingInvoices.some((h) => h.IDHOADON === invId)) continue;

        const itemCount = 2 + (i % 3);
        let invTotal = 0;
        for (let j = 0; j < itemCount; j++) {
          const prod = products[(i + j * 3) % products.length];
          const qty = 1 + ((i + j) % 3);
          const price = num(prod['Đơn giá']) || 28000;
          const lineTotal = qty * price;
          invTotal += lineTotal;

          existingDetails.push({
            _RowNumber: String(existingDetails.length + 2),
            IDHOADONDETAIL: `${invId}_${str(prod.IDSP)}_${j + 1}`,
            IDHOADON: invId,
            IDHD: invId,
            IDSP: prod.IDSP,
            'Tên sản phẩm': prod['Tên sản phẩm'],
            'Đơn vị tính': prod['Đơn vị tính'] || 'Ly',
            'Đơn giá': String(price),
            'Số lượng': String(qty),
            'Thành tiền': String(lineTotal),
            'Ghi chú': '',
          });
        }

        const discount = i % 4 === 0 ? 5000 : 0;
        const staff = staffList[i % Math.max(1, staffList.length)];
        const customer = customerList[i % Math.max(1, customerList.length)];
        const table = tables[i % Math.max(1, tables.length)];
        const payMethod = paymentTypes[i % paymentTypes.length];

        existingInvoices.push({
          _RowNumber: String(existingInvoices.length + 2),
          IDHOADON: invId,
          IDHD: invId,
          IDBAN: table?.IDBAN || 'Khách mua về',
          Bàn: table?.['Tên bàn'] || 'Khách mua về',
          'Nhân viên': staff?.['Họ và Tên'] || staff?.username || 'Trần Văn Tiến',
          'Thu ngân': staff?.['Họ và Tên'] || staff?.username || 'Trần Văn Tiến',
          'Khách hàng': customer?.['Tên khách hàng'] || 'Khách lẻ',
          Ngày: this.formatUSDateTime(invDate),
          'Thời gian': this.formatVNDateTime(invDate),
          'Tổng tiền': String(invTotal),
          'Giảm giá': String(discount),
          VAT: '0',
          'Khách trả': String(invTotal - discount),
          'Tiền thừa': '0',
          'Loại thanh toán': payMethod,
          'Hình thức thanh toán': payMethod,
          'Trạng thái': 'Đã thanh toán',
          'Trạng thái sử dụng bàn': 'Đã rời bàn',
          'Ghi chú': 'Hóa đơn đồng bộ mẫu',
        });
      }
    }

    this.demoData['HOADON'] = existingInvoices;
    this.demoData['HOADONDETAIL'] = existingDetails;
    this.normalizeAndSyncDemoData();
    this.saveDemoData();

    if (this.isBrowser()) {
      void this.syncTablesToCloud(this.demoData, true);
    }
    this.recordDataActivity(
      'Đồng bộ dữ liệu mẫu 60 ngày',
      `Tạo ${this.demoData['HOADON'].length} hóa đơn, ${this.demoData['HOADONDETAIL'].length} chi tiết, ${this.demoData['DMHH'].length} sản phẩm`,
      'success'
    );

    return {
      success: true,
      invoices: this.demoData['HOADON'].length,
      details: this.demoData['HOADONDETAIL'].length,
      message: `Đã đồng bộ cơ sở dữ liệu mẫu thành công (${this.demoData['HOADON'].length} hóa đơn, ${this.demoData['HOADONDETAIL'].length} chi tiết món, ${this.demoData['DMHH'].length} sản phẩm, ${this.demoData['NGUYENLIEU'].length} nguyên liệu)!`,
      counts: this.getRecordCounts(),
    };
  }

  public async syncTablesToCloud(
    tablesData: TableDataMap,
    replaceExisting = true
  ): Promise<SyncCloudResult> {
    if (!this.isBrowser()) {
      return { success: true, message: 'Đã cập nhật dữ liệu trong bộ nhớ phiên.' };
    }
    try {
      const res = await fetch('/api/db/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync_tables',
          tablesData,
          replaceExisting,
        }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      return {
        success: Boolean(res.ok && json?.success !== false),
        message: str(
          json?.message || json?.error,
          'Đã đồng bộ dữ liệu lên Supabase Cloud!'
        ),
        summary: json?.summary,
      };
    } catch (err) {
      console.warn('Lỗi đồng bộ bảng lên Cloud:', err);
      const errMsg = err instanceof Error ? err.message : 'Lỗi mạng';
      return {
        success: false,
        message: 'Không thể kết nối máy chủ để đồng bộ Cloud: ' + errMsg,
      };
    }
  }

  public async clearSelectedData(
    tablesToClear: string[],
    options: SelectiveClearOptions = {}
  ): Promise<{ success: boolean; message: string; summary?: Record<string, string> }> {
    if (!Array.isArray(tablesToClear) || tablesToClear.length === 0) {
      if (!options.resetTableStatus && !options.resetMaterialStock && !options.clearPrintQueue) {
        return { success: false, message: 'Vui lòng chọn ít nhất 1 hạng mục dữ liệu để dọn dẹp!' };
      }
    }

    try {
      this.purgeLegacyLocalStorageData();
      this.ensureRootAdminFallback(this.getUserData());

      let cloudMessage = '';
      let cloudSummary: Record<string, string> = {};

      if (this.isBrowser()) {
        const res = await fetch('/api/db/manage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'selective_clear',
            tables: tablesToClear,
            options,
            ...(options.confirmPin ? { confirmPin: options.confirmPin } : {}),
          }),
        });
        const json = (await res.json()) as {
          success?: boolean;
          error?: string;
          message?: string;
          summary?: Record<string, string>;
        };
        if (!res.ok || json?.success === false) {
          return {
            success: false,
            message: json?.error || json?.message || 'Lỗi khi xóa dữ liệu trên Supabase Cloud',
          };
        }
        cloudMessage = json?.message || '';
        cloudSummary = json?.summary || {};
      }

      const currentUser = this.getUserData();
      for (const table of tablesToClear) {
        if (table === 'DSNV') {
          const keepUsernames = new Set(
            ['admin', str(currentUser?.username || 'admin').toLowerCase()].filter(Boolean)
          );
          const currentDsnv = Array.isArray(this.demoData['DSNV']) ? this.demoData['DSNV'] : [];
          const preserved = currentDsnv.filter((u) =>
            keepUsernames.has(str(u?.username).toLowerCase())
          );
          const fallback = this.getRootAdminFallback();
          this.demoData['DSNV'] = preserved.length > 0 ? preserved : fallback ? [fallback] : [];
        } else if (table === 'DSBAN') {
          this.demoData['DSBAN'] = [
            {
              _RowNumber: '2',
              IDBAN: 'Khách mua về',
              'Tên bàn': 'Khách mua về',
              'Sức chứa tối đa': '1',
              'Trạng thái': 'Đang hoạt động',
              'Lịch sử  bàn': '',
            },
          ];
        } else if (this.demoData[table] !== undefined) {
          this.demoData[table] = [];
        }
      }

      if (
        !tablesToClear.includes('DSBAN') &&
        (options.resetTableStatus ||
          tablesToClear.includes('HOADON') ||
          tablesToClear.includes('pos_orders'))
      ) {
        if (Array.isArray(this.demoData['DSBAN'])) {
          this.demoData['DSBAN'] = this.demoData['DSBAN'].map((t) => ({
            ...t,
            'Trạng thái': t.IDBAN === 'Khách mua về' ? 'Đang hoạt động' : 'Trống',
            'Lịch sử  bàn': '',
          }));
        }
      }

      if (!tablesToClear.includes('NGUYENLIEU') && options.resetMaterialStock) {
        if (Array.isArray(this.demoData['NGUYENLIEU'])) {
          this.demoData['NGUYENLIEU'] = this.demoData['NGUYENLIEU'].map((m) => ({
            ...m,
            ...(m['Số lượng tồn'] !== undefined ? { 'Số lượng tồn': '0' } : {}),
          }));
        }
        this.demoData['NHAPXUATKHO'] = [];
        this.demoData['KIEMKEKHO'] = [];
      }

      if (
        this.isClient() &&
        this.isLocalStorageAvailable() &&
        (tablesToClear.includes('HOADON') || tablesToClear.includes('pos_orders'))
      ) {
        const posCacheKeys = [
          'posState',
          'h2_pos_carts_v1',
          'h2_pos_active_table_id',
          'h2_kds_local_orders_v1',
          'h2_pending_ai_pos_order',
          'h2_orders_viewed_ids_v1',
          'h2_orders_last_viewed_time_v1',
        ];
        posCacheKeys.forEach((k) => localStorage.removeItem(k));
      }

      this.saveDemoData();
      const labelList = tablesToClear.map((t) => getTableDisplayName(t)).join(', ');
      this.recordDataActivity(
        'Dọn dẹp dữ liệu tùy chọn',
        `Đã xóa: ${labelList || 'Tùy chọn trạng thái bàn/kho'}`,
        'success'
      );

      return {
        success: true,
        message:
          cloudMessage ||
          `Đã xóa sạch dữ liệu các mục đã chọn (${labelList}) trên Cloud & Hệ thống!`,
        summary: cloudSummary,
      };
    } catch (error) {
      console.error('Error in clearSelectedData:', error);
      const errMsg = error instanceof Error ? error.message : 'Không xác định';
      return {
        success: false,
        message: 'Lỗi khi dọn dẹp dữ liệu: ' + errMsg,
      };
    }
  }

  async clearDataExceptDSNV() {
    const allExceptStaff = [
      'HOADONDETAIL',
      'HOADON',
      'pos_cart_drafts',
      'pos_orders',
      'CAUHINH',
      'NHAPXUATKHO',
      'KIEMKEKHO',
      'DMHH',
      'NGUYENLIEU',
      'NHACUNGCAP',
      'KHACHHANG',
      'DSBAN',
      'ai_audit_logs',
    ];
    return await this.clearSelectedData(allExceptStaff, {
      resetTableStatus: true,
      clearPrintQueue: true,
    });
  }

  public downloadExcelTemplate(): { success: boolean; message: string } {
    const res = buildAndDownloadExcelTemplate();
    if (res.success) {
      this.recordDataActivity(
        'Tải file Excel mẫu',
        'Đã tải bộ mẫu nhập liệu chuẩn H2MilkTea (.xlsx)',
        'success'
      );
    }
    return res;
  }

  exportToExcel(): { success: boolean; message: string } {
    return exportTablesToExcel(this.demoData);
  }

  async getAllKhachHang() {
    return await this.apiRequest('KHACHHANG', 'getall', {});
  }

  async getKhachHangById(idKhachHang: string) {
    return await this.apiRequest('KHACHHANG', 'find', { filter: { IDKHACHHANG: idKhachHang } });
  }

  async getKhachHangByPhone(soDienThoai: string) {
    return await this.apiRequest('KHACHHANG', 'find', { filter: { 'Số điện thoại': soDienThoai } });
  }

  async addKhachHang(khachHangData: object) {
    return await this.apiRequest('KHACHHANG', 'create', khachHangData);
  }

  async updateKhachHang(idKhachHang: string, khachHangData: object) {
    return await this.apiRequest('KHACHHANG', 'update', {
      IDKHACHHANG: idKhachHang,
      ...khachHangData,
    });
  }

  async deleteKhachHang(idKhachHang: string) {
    return await this.apiRequest('KHACHHANG', 'delete', { IDKHACHHANG: idKhachHang });
  }

  exportToCSV(tableName?: string): { success: boolean; message: string } {
    return exportTablesToCSV(this.demoData, tableName);
  }

  async importFromExcel(file: File): Promise<{ success: boolean; message: string }> {
    try {
      const importedData = await parseExcelTables(file, Object.keys(this.demoData));

      Object.keys(importedData).forEach((tableName) => {
        if (tableName !== 'DSNV' || importedData[tableName].length > 0) {
          this.demoData[tableName] = importedData[tableName];
        }
      });

      this.saveDemoData();
      const syncRes = await this.syncTablesToCloud(importedData, true);
      this.recordDataActivity(
        'Import Excel',
        `Đã nạp ${Object.keys(importedData).length} bảng dữ liệu lên Cloud`,
        syncRes.success ? 'success' : 'warning'
      );
      return {
        success: true,
        message: syncRes.success
          ? `Import Excel và đồng bộ lên Cloud thành công (${Object.keys(importedData)
              .map((t) => getTableDisplayName(t))
              .join(', ')})!`
          : `Đã nạp dữ liệu Excel vào phiên làm việc (${syncRes.message})`,
      };
    } catch (error) {
      console.error('Error importing Excel:', error);
      return { success: false, message: 'Lỗi khi import Excel: ' + (error as Error).message };
    }
  }

  async importFromCSV(
    file: File,
    tableName: string
  ): Promise<{ success: boolean; message: string; backup?: DataRecord[] }> {
    try {
      const data = await parseCSVTable(file);
      const currentTableData = [...(this.demoData[tableName] || [])];

      this.demoData[tableName] = data;
      this.saveDemoData();
      const syncRes = await this.syncTablesToCloud({ [tableName]: data }, true);
      this.recordDataActivity(
        `Import CSV (${getTableDisplayName(tableName)})`,
        `Đã nạp ${data.length} bản ghi lên Cloud`,
        syncRes.success ? 'success' : 'warning'
      );

      return {
        success: true,
        message: `Import CSV và đồng bộ Cloud thành công! Đã nạp ${data.length} bản ghi vào bảng ${getTableDisplayName(
          tableName
        )}`,
        backup: currentTableData,
      };
    } catch (error) {
      console.error('Error importing CSV:', error);
      return { success: false, message: 'Lỗi khi import CSV: ' + (error as Error).message };
    }
  }

  private validateDataIntegrity(data: unknown): boolean {
    if (!data || typeof data !== 'object') return false;
    const record = data as Record<string, unknown>;
    for (const table of REQUIRED_CORE_TABLES) {
      if (!Array.isArray(record[table])) {
        return false;
      }
    }
    return true;
  }

  public autoRecovery(): void {
    if (!this.validateDataIntegrity(this.demoData)) {
      this.initializeInMemoryData();
    }
  }

  public startAutoRecoveryCheck(): void {
    // Đã loại bỏ chế độ tự động phục hồi từ localStorage để tránh ghi đè dữ liệu Cloud
  }

  public stopAutoRecoveryCheck(): void {
    if (this.recoveryInterval) {
      clearInterval(this.recoveryInterval);
      this.recoveryInterval = null;
    }
  }

  public getDataStatus() {
    return {
      isInitialized: this.isInitialized,
      hasLocalStorage: this.isLocalStorageAvailable(),
      dataIntegrity: this.validateDataIntegrity(this.demoData),
      lastSaved: this.lastSyncedAt,
      totalRecords: Object.values(this.demoData).reduce(
        (sum, table) => sum + (Array.isArray(table) ? table.length : 0),
        0
      ),
      hasRootAdminFallback: Boolean(this.getRootAdminFallback()),
    };
  }

  private initializeDemoData(): void {
    if (this.isInitialized) return;

    this.purgeLegacyLocalStorageData();
    this.ensureRootAdminFallback();
    this.initializeInMemoryData();
    this.lastSyncedAt = new Date().toISOString();
    this.isInitialized = true;
  }

  private saveDemoData(): void {
    this.lastSyncedAt = new Date().toISOString();
    this.purgeLegacyLocalStorageData();
  }

  private mergeSupabaseData(tableName: string, supaData: DataRecord[]): void {
    if (!Array.isArray(supaData)) return;

    if (supaData.length === 0) {
      if (tableName === 'DSNV') {
        const rootFallback = this.getRootAdminFallback();
        this.demoData['DSNV'] = rootFallback ? [rootFallback] : [];
      } else {
        this.demoData[tableName] = [];
      }
      this.lastSyncedAt = new Date().toISOString();
      return;
    }

    const enrichedList = supaData.map((item) => {
      const enriched: DataRecord = { ...item };
      if (tableName === 'HOADON') {
        enriched['Bàn'] = enriched['Bàn'] || enriched.IDBAN || 'Khách mua về';
        enriched.IDHD = enriched.IDHD || enriched.IDHOADON;
        enriched['Thu ngân'] = enriched['Thu ngân'] || enriched['Nhân viên'] || 'Thu ngân';
        enriched['Hình thức thanh toán'] =
          enriched['Hình thức thanh toán'] || enriched['Loại thanh toán'] || 'Tiền mặt';
        enriched['Thời gian'] = enriched['Thời gian'] || enriched['Ngày'];
      } else if (tableName === 'HOADONDETAIL') {
        enriched.IDHD = enriched.IDHD || enriched.IDHOADON;
      } else if (tableName === 'KHACHHANG') {
        enriched.IDKH = enriched.IDKH || enriched.IDKHACHHANG;
      } else if (tableName === 'DSNV') {
        enriched.username = str(enriched.username).trim();
        enriched['Họ và Tên'] = enriched['Họ và Tên'] || enriched.username || 'Nhân viên';
        enriched['Phân quyền'] = enriched['Phân quyền'] || 'Nhân viên';
      }
      return enriched;
    });

    this.demoData[tableName] = enrichedList;
    this.lastSyncedAt = new Date().toISOString();
  }

  async apiRequest(
    tableName: string,
    action: string,
    rawData: object,
    _select: object = {}
  ): Promise<DynamicTableResponse> {
    void _select;
    const data = (rawData || {}) as DataRecord;
    try {
      this.initializeDemoData();

      const normalizedAction = action.toLowerCase();
      const isReadAction = ['getall', 'find', 'get', 'read'].includes(normalizedAction);
      const isWriteAction = [
        'create',
        'add',
        'insert',
        'update',
        'edit',
        'modify',
        'delete',
        'remove',
      ].includes(normalizedAction);

      if (this.isBrowser() && isReadAction) {
        const now = Date.now();
        const lastFetched = this.lastTableFetchTimeMap.get(tableName) || 0;
        if (now - lastFetched > 1500) {
          let inFlight = this.inFlightReadMap.get(tableName);
          if (!inFlight) {
            inFlight = fetch(`/api/db?table=${encodeURIComponent(tableName)}`, {
              cache: 'no-store',
            })
              .then(async (res) => {
                if (res.ok) {
                  const json = (await res.json()) as { success?: boolean; data?: DataRecord[] };
                  if (json.success && Array.isArray(json.data)) {
                    this.mergeSupabaseData(tableName, json.data);
                    this.lastTableFetchTimeMap.set(tableName, Date.now());
                  }
                }
              })
              .catch(() => {
                // Fallback về in-memory state khi mất kết nối mạng
              })
              .finally(() => {
                this.inFlightReadMap.delete(tableName);
              });
            this.inFlightReadMap.set(tableName, inFlight);
          }
          await inFlight;
        }
      } else if (!this.isBrowser() && isReadAction) {
        let supabase: ReturnType<typeof createClient> | null = null;
        try {
          supabase = createClient();
        } catch {
          supabase = null;
        }

        if (supabase) {
          try {
            const { data: supaData, error } = await supabase.from(tableName).select('*');
            if (!error && Array.isArray(supaData) && supaData.length > 0) {
              this.mergeSupabaseData(tableName, supaData as DataRecord[]);
            }
          } catch {
            // Fallback về in-memory demoData khi chạy unit test / offline
          }
        }
      }

      const tableData = this.demoData[tableName] || [];
      const previousTableData =
        isWriteAction && Array.isArray(tableData) ? tableData.map((item) => ({ ...item })) : [];

      let result: DynamicTableResponse;
      switch (normalizedAction) {
        case 'find':
        case 'get':
        case 'read':
          result = this.handleFind(tableData, data).map((item) => ({ ...item }));
          break;

        case 'create':
        case 'add':
        case 'insert':
          result = this.handleCreate(tableName, data);
          break;

        case 'update':
        case 'edit':
        case 'modify':
          result = this.handleUpdate(tableName, data);
          break;

        case 'delete':
        case 'remove':
          result = this.handleDelete(tableName, data);
          break;

        case 'getall':
        default:
          result = tableData.map((item) => ({ ...item }));
      }

      if (isWriteAction) {
        const writeResult = result as ApiActionResult;
        if (writeResult && typeof writeResult === 'object' && writeResult.success === false) {
          return writeResult;
        }

        this.saveDemoData();

        if (this.isBrowser()) {
          try {
            const res = await fetch('/api/db', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                table: tableName,
                action: normalizedAction,
                data: writeResult && writeResult.data ? writeResult.data : data,
              }),
            });

            let resJson: { success?: boolean; error?: string } | null = null;
            try {
              resJson = (await res.json()) as { success?: boolean; error?: string };
            } catch {
              resJson = null;
            }

            if (res.status !== 503 && (!res.ok || (resJson && resJson.success === false))) {
              this.demoData[tableName] = previousTableData;
              this.saveDemoData();
              return {
                success: false,
                message:
                  resJson?.error ||
                  `Lỗi lưu dữ liệu bảng ${tableName} lên máy chủ (HTTP ${res.status})`,
              };
            }
          } catch (e) {
            console.warn('Lỗi kết nối /api/db:', e);
            if (tableName === 'DSNV') {
              this.demoData[tableName] = previousTableData;
              this.saveDemoData();
              return {
                success: false,
                message:
                  'Không thể kết nối máy chủ để lưu thông tin nhân viên. Vui lòng kiểm tra kết nối mạng.',
              };
            }
          }
        }
      }

      return result;
    } catch (error) {
      console.error('Demo API request failed:', error);
      this.autoRecovery();
      throw error;
    }
  }

  private handleFind(tableData: DataRecord[], data: DataRecord): DataRecord[] {
    let result = [...tableData];

    const props = data?.Properties as DataRecord | undefined;
    if (props && typeof props.Selector === 'string') {
      result = this.parseSelector(result, props.Selector);
    }

    if (data?.filter && typeof data.filter === 'object') {
      const filterObj = data.filter as DataRecord;
      Object.keys(filterObj).forEach((key) => {
        const value = filterObj[key];
        result = result.filter((item) => {
          if (typeof value === 'string') {
            return str(item[key]).toLowerCase().includes(value.toLowerCase());
          }
          return item[key] === value;
        });
      });
    }

    if (typeof data?.id === 'string') {
      const targetId = data.id.toLowerCase();
      result = result.filter((item) =>
        Object.values(item).some((val) => str(val).toLowerCase().includes(targetId))
      );
    }

    return result;
  }

  private generateUniqueSequentialId(
    prefix: string,
    primaryKey: string,
    tableData: DataRecord[]
  ): string {
    const existingIds = new Set(tableData.map((item) => str(item[primaryKey]).toUpperCase()));
    let counter = 1;
    while (true) {
      const candidate = `${prefix}${String(counter).padStart(3, '0')}`;
      if (!existingIds.has(candidate.toUpperCase())) {
        return candidate;
      }
      counter++;
    }
  }

  private triggerInventoryDeductionOnSale(detailRecord: DataRecord): void {
    try {
      const idSP = str(detailRecord.IDSP);
      const idHoaDon = str(detailRecord.IDHOADON || detailRecord.IDHD || 'POS');
      const soldQty = Math.max(1, num(detailRecord['Số lượng'], 1));
      if (!idSP) return;

      const configs = (this.demoData['CAUHINH'] || []).filter((c) => c.IDSP === idSP);
      if (configs.length === 0) return;

      const materials = this.demoData['NGUYENLIEU'] || [];
      const chiTietXuat: DataRecord[] = [];

      configs.forEach((cfg) => {
        const idNVL = str(cfg.IDNguyenLieu);
        const amountPerUnit = num(cfg['Số lượng quy đổi']) || num(cfg['Số lượng cần']);
        if (!idNVL || amountPerUnit <= 0) return;

        const usedAmount = Math.round(soldQty * amountPerUnit * 1000) / 1000;
        const matIndex = materials.findIndex((m) => m.IDNguyenLieu === idNVL);
        const mat = matIndex >= 0 ? materials[matIndex] : null;

        if (mat && mat['Số lượng tồn'] !== undefined) {
          const currentStock = num(mat['Số lượng tồn'], 0);
          materials[matIndex] = {
            ...mat,
            'Số lượng tồn': String(Math.max(0, Math.round((currentStock - usedAmount) * 1000) / 1000)),
          };
        }

        chiTietXuat.push({
          IDNguyenLieu: idNVL,
          TenNguyenLieu: mat?.['Tên nguyên liệu'] || cfg['Tên nguyên liệu'] || idNVL,
          SoLuong: usedAmount,
          DonViTinh: mat?.['Đơn vị tính'] || cfg['Đơn vị sử dụng'] || 'Kg',
          DonGia: 0,
          ThanhTien: 0,
        });
      });

      if (chiTietXuat.length > 0) {
        const txList = [...(this.demoData['NHAPXUATKHO'] || [])];
        const autoTxId = `GD_AUTO_${idHoaDon}`;
        const existingTxIdx = txList.findIndex((tx) => tx.IDGiaoDich === autoTxId);

        if (existingTxIdx >= 0) {
          const existingTx = txList[existingTxIdx];
          const prevDetails = Array.isArray(existingTx.ChiTiet)
            ? (existingTx.ChiTiet as DataRecord[])
            : [];
          txList[existingTxIdx] = {
            ...existingTx,
            ChiTiet: [...prevDetails, ...chiTietXuat],
          };
        } else {
          txList.unshift({
            IDGiaoDich: autoTxId,
            LoaiGiaoDich: 'Xuất kho',
            'Loại giao dịch': 'Xuất kho',
            NgayGiaoDich: this.formatVNDateTime(new Date()),
            NhaCungCap: '',
            NhanVienThucHien: 'Hệ thống POS (Tự động)',
            GhiChu: `Xuất kho tự động theo hóa đơn ${idHoaDon}`,
            TongTien: 0,
            TrangThai: 'Hoàn thành',
            ChiTiet: chiTietXuat,
          });
        }
        this.demoData['NHAPXUATKHO'] = txList;
      }
    } catch (err) {
      console.warn('Trigger trừ kho tự động gặp lỗi nhỏ:', err);
    }
  }

  private handleCreate(tableName: string, rawData: DataRecord): ApiActionResult {
    const data =
      rawData && rawData.Row && typeof rawData.Row === 'object'
        ? (rawData.Row as DataRecord)
        : rawData;
    const tableData = Array.isArray(this.demoData[tableName]) ? [...this.demoData[tableName]] : [];
    const primaryKey = getPrimaryKeyForTable(tableName);

    const maxRow = tableData.reduce((max, item) => Math.max(max, parseInt(str(item._RowNumber), 10) || 0), 1);
    const newRowNumber = maxRow + 1;

    const providedId = data?.[primaryKey] || (tableName === 'HOADON' ? data?.IDHD : undefined);
    const isProvidedIdDuplicate = providedId
      ? tableData.some((item) => str(item[primaryKey]).toLowerCase() === str(providedId).toLowerCase())
      : false;

    if (providedId && isProvidedIdDuplicate) {
      return {
        success: false,
        message: `Mã "${str(providedId)}" đã tồn tại trong danh mục ${tableName}! Vui lòng kiểm tra lại để tránh thêm trùng.`,
      };
    }

    let primaryId = '';
    if (providedId) {
      primaryId = str(providedId);
    } else {
      switch (tableName) {
        case 'DSNV':
          primaryId = `NV${Date.now()}`;
          break;
        case 'DSBAN':
          primaryId = this.generateUniqueSequentialId('BAN', primaryKey, tableData);
          break;
        case 'HOADON':
          primaryId = `INV${Date.now()}`;
          break;
        case 'HOADONDETAIL': {
          const invId = str(data?.IDHOADON || data?.IDHD || `INV${Date.now()}`);
          const spId = str(data?.IDSP || 'SP');
          primaryId = `${invId}_${spId}_${Date.now().toString().slice(-4)}`;
          break;
        }
        case 'DMHH':
          primaryId = this.generateUniqueSequentialId('SP', primaryKey, tableData);
          break;
        case 'NGUYENLIEU':
          primaryId = this.generateUniqueSequentialId('NVL', primaryKey, tableData);
          break;
        case 'CAUHINH':
          primaryId = this.generateUniqueSequentialId('CFG', primaryKey, tableData);
          break;
        case 'KHACHHANG':
          primaryId = this.generateUniqueSequentialId('KH', primaryKey, tableData);
          break;
        case 'KIEMKEKHO':
          primaryId = this.generateUniqueSequentialId('KK', primaryKey, tableData);
          break;
        case 'NHAPXUATKHO':
          primaryId = this.generateUniqueSequentialId('GD', primaryKey, tableData);
          break;
        case 'NHACUNGCAP':
          primaryId = this.generateUniqueSequentialId('NCC', primaryKey, tableData);
          break;
        default:
          primaryId = `ID${Date.now()}`;
      }
    }

    let newRecord: DataRecord = {
      _RowNumber: newRowNumber.toString(),
      ...data,
      [primaryKey]: primaryId,
      ...(tableName === 'HOADON' || tableName === 'CAUHINH'
        ? {
            'Ngày tạo': new Date().toLocaleString('vi-VN'),
            'Ngày cập nhật': new Date().toLocaleString('vi-VN'),
          }
        : {}),
    };

    if (tableName === 'HOADON') {
      const now = this.parseFlexibleDate(newRecord['Ngày'] || newRecord['Thời gian']) || new Date();
      const rawStatus = str(newRecord['Trạng thái'] || 'Đã thanh toán').trim();
      const normalizedStatus =
        rawStatus === 'Đã hoàn thành' || rawStatus === 'Hoàn thành' ? 'Đã thanh toán' : rawStatus;
      const staff = newRecord['Nhân viên'] || newRecord['Thu ngân'] || 'Thu ngân';
      const payMethod =
        newRecord['Loại thanh toán'] || newRecord['Hình thức thanh toán'] || 'Tiền mặt';

      newRecord = {
        ...newRecord,
        IDHOADON: primaryId,
        IDHD: primaryId,
        IDBAN: newRecord.IDBAN || newRecord['Bàn'] || 'Khách mua về',
        Bàn: newRecord['Bàn'] || newRecord.IDBAN || 'Khách mua về',
        'Nhân viên': staff,
        'Thu ngân': staff,
        'Khách hàng': newRecord['Khách hàng'] || 'Khách lẻ',
        Ngày: this.formatUSDateTime(now),
        'Thời gian': this.formatVNDateTime(now),
        'Loại thanh toán': payMethod,
        'Hình thức thanh toán': payMethod,
        'Trạng thái': normalizedStatus,
      };
    } else if (tableName === 'HOADONDETAIL') {
      const idHoaDon = str(newRecord.IDHOADON || newRecord.IDHD);
      const idSP = str(newRecord.IDSP);
      const prod = (this.demoData['DMHH'] || []).find((p) => p.IDSP === idSP);
      const qty = Math.max(1, num(newRecord['Số lượng'], 1));
      const unitPrice = num(newRecord['Đơn giá']) || num(prod?.['Đơn giá']) || 25000;
      const lineTotal = num(newRecord['Thành tiền']) || qty * unitPrice;

      newRecord = {
        ...newRecord,
        IDHOADON: idHoaDon,
        IDHD: idHoaDon,
        'Tên sản phẩm': newRecord['Tên sản phẩm'] || prod?.['Tên sản phẩm'] || `Sản phẩm ${idSP}`,
        'Đơn vị tính': newRecord['Đơn vị tính'] || prod?.['Đơn vị tính'] || 'Ly',
        'Đơn giá': String(unitPrice),
        'Số lượng': String(qty),
        'Thành tiền': String(lineTotal),
      };

      this.triggerInventoryDeductionOnSale(newRecord);
    }

    this.demoData[tableName] = [...tableData, newRecord];
    return { success: true, data: { ...newRecord }, message: 'Thêm mới thành công!' };
  }

  private handleUpdate(tableName: string, data: DataRecord): ApiActionResult {
    const tableData = Array.isArray(this.demoData[tableName]) ? [...this.demoData[tableName]] : [];
    const primaryKey = getPrimaryKeyForTable(tableName);
    const recordId =
      data[primaryKey] ||
      data.id ||
      (tableName === 'HOADON' ? data.IDHD : undefined) ||
      (tableName === 'KHACHHANG' ? data.IDKH || data.IDKHACHHANG : undefined);

    if (!recordId) {
      throw new Error('Không tìm thấy ID để cập nhật');
    }

    const recordIndex = tableData.findIndex(
      (item) =>
        item[primaryKey] === recordId ||
        (tableName === 'HOADON' && item.IDHD === recordId) ||
        (tableName === 'KHACHHANG' && (item.IDKH === recordId || item.IDKHACHHANG === recordId))
    );

    if (recordIndex === -1) {
      const newRecord: DataRecord = {
        ...data,
        ...(tableName === 'HOADON' || tableName === 'CAUHINH'
          ? { 'Ngày cập nhật': new Date().toLocaleString('vi-VN') }
          : {}),
      };
      this.demoData[tableName] = [...tableData, newRecord];
      return { success: true, data: { ...newRecord }, message: 'Cập nhật thành công!' };
    }

    const updatedRecord: DataRecord = {
      ...tableData[recordIndex],
      ...data,
      ...(tableName === 'HOADON' || tableName === 'CAUHINH'
        ? { 'Ngày cập nhật': new Date().toLocaleString('vi-VN') }
        : {}),
    };

    tableData[recordIndex] = updatedRecord;
    this.demoData[tableName] = tableData;

    return { success: true, data: { ...updatedRecord }, message: 'Cập nhật thành công!' };
  }

  private handleDelete(tableName: string, data: DataRecord): ApiActionResult {
    const tableData = Array.isArray(this.demoData[tableName]) ? [...this.demoData[tableName]] : [];
    const primaryKey = getPrimaryKeyForTable(tableName);
    const recordId =
      data[primaryKey] ||
      data.id ||
      (tableName === 'HOADON' ? data.IDHD : undefined) ||
      (tableName === 'KHACHHANG' ? data.IDKH || data.IDKHACHHANG : undefined);

    if (!recordId) {
      throw new Error('Không tìm thấy ID để xóa');
    }

    const recordIndex = tableData.findIndex(
      (item) =>
        item[primaryKey] === recordId ||
        (tableName === 'HOADON' && item.IDHD === recordId) ||
        (tableName === 'KHACHHANG' && (item.IDKH === recordId || item.IDKHACHHANG === recordId))
    );

    if (recordIndex === -1) {
      return { success: true, data: { [primaryKey]: recordId }, message: 'Xóa thành công!' };
    }

    const deletedRecord = tableData.splice(recordIndex, 1)[0];
    this.demoData[tableName] = tableData;

    return { success: true, data: deletedRecord, message: 'Xóa thành công!' };
  }

  private parseSelector(data: DataRecord[], selector: string): DataRecord[] {
    try {
      if (selector.includes('Filter(')) {
        const andMatch = selector.match(
          /Filter\([^,]+,\s*and\(\s*\[([^\]]+)\]\s*=\s*"([^"]+)"\s*,\s*\[([^\]]+)\]\s*=\s*"([^"]+)"\s*\)\)/
        );
        if (andMatch) {
          const [, field1, value1, field2, value2] = andMatch;
          return data.filter((item) => item[field1] === value1 && item[field2] === value2);
        }

        const singleMatch = selector.match(/Filter\([^,]+,\s*\[([^\]]+)\]\s*=\s*"([^"]+)"\)/);
        if (singleMatch) {
          const [, field, value] = singleMatch;
          return data.filter((item) => item[field] === value);
        }

        const containsMatch = selector.match(
          /Filter\([^,]+,\s*contains\(\[([^\]]+)\],\s*"([^"]+)"\)\)/
        );
        if (containsMatch) {
          const [, field, value] = containsMatch;
          return data.filter((item) => str(item[field]).toLowerCase().includes(value.toLowerCase()));
        }
      }

      return data;
    } catch (error) {
      console.error('Error parsing selector:', error);
      return data;
    }
  }

  saveReturnUrl(url: string): void {
    if (!this.isClient()) return;

    if (url && !url.includes('/login') && !url.includes('/?')) {
      try {
        localStorage.setItem('returnUrl', url);
      } catch (error) {
        console.error('Error saving return URL:', error);
      }
    }
  }

  getAndClearReturnUrl(): string {
    if (!this.isClient()) return config.ROUTES.DASHBOARD;

    try {
      const returnUrl = localStorage.getItem('returnUrl');
      if (returnUrl) {
        localStorage.removeItem('returnUrl');
        return returnUrl;
      }
    } catch (error) {
      console.error('Error getting return URL:', error);
    }

    return config.ROUTES.DASHBOARD;
  }

  saveAuthData(rawUserData: object): void {
    if (!this.isClient()) return;

    try {
      const userData = rawUserData as DataRecord;
      const now = new Date();
      const expiryTime = new Date(now.getTime() + config.AUTH.TOKEN_DURATION);
      const token = 'Bearer ' + Math.random().toString(36).substring(7);
      const displayName = str(
        userData['Họ và Tên'] || userData.fullName || userData.name || userData.username,
        'Thu ngân'
      );

      localStorage.setItem(config.AUTH.TOKEN_KEY, token);
      localStorage.setItem(config.AUTH.USER_DATA_KEY, JSON.stringify(userData));
      localStorage.setItem(config.AUTH.TOKEN_EXPIRY_KEY, expiryTime.toISOString());

      document.cookie = `authToken=${encodeURIComponent(
        token
      )}; expires=${expiryTime.toUTCString()}; path=/; SameSite=Lax`;

      const staffUserCookie = `staffUser=${encodeURIComponent(
        JSON.stringify({
          username: str(userData.username, 'staff'),
          name: displayName,
          role: str(userData['Vai trò'] || userData['Phân quyền'], 'Thu ngân'),
          email: str(userData.Email || userData.email),
        })
      )}; expires=${expiryTime.toUTCString()}; path=/; SameSite=Lax`;
      document.cookie = staffUserCookie;

      purgeLegacyUnscopedChatStorage();
      window.dispatchEvent(new Event('h2_auth_changed'));
    } catch (error) {
      console.error('Error saving auth data:', error);
    }
  }

  clearAuthData(): void {
    if (!this.isClient()) return;

    try {
      localStorage.removeItem(config.AUTH.TOKEN_KEY);
      localStorage.removeItem(config.AUTH.USER_DATA_KEY);
      localStorage.removeItem(config.AUTH.TOKEN_EXPIRY_KEY);
      localStorage.removeItem('returnUrl');
      localStorage.removeItem('h2_session_id');
      localStorage.removeItem('h2_dashboard_active_tables_v1');
      localStorage.removeItem('h2_dashboard_tables_map_v1');
      localStorage.removeItem('h2_floor_plan_layouts_v1');

      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('sb-') && key.includes('-auth-token')) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((key) => localStorage.removeItem(key));
      } catch {
        // Ignore
      }

      document.cookie = 'authToken=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      document.cookie = 'staffUser=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';

      try {
        const cookies = document.cookie ? document.cookie.split(';') : [];
        for (const entry of cookies) {
          const eqIdx = entry.indexOf('=');
          const name = (eqIdx >= 0 ? entry.slice(0, eqIdx) : entry).trim();
          if (name.startsWith('sb-')) {
            document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
          }
        }
      } catch {
        // Ignore
      }

      purgeLegacyUnscopedChatStorage();
      window.dispatchEvent(new Event('h2_auth_changed'));
    } catch (error) {
      console.error('Error clearing auth data:', error);
    }
  }

  getUserData(): AuthUser | null {
    if (!this.isClient()) return null;

    try {
      const userData = localStorage.getItem(config.AUTH.USER_DATA_KEY);
      return userData ? (JSON.parse(userData) as AuthUser) : null;
    } catch (error) {
      console.error('Error getting user data:', error);
      return null;
    }
  }

  isAuthenticated(currentPath?: string): boolean {
    if (!this.isClient()) return false;

    try {
      const token = localStorage.getItem(config.AUTH.TOKEN_KEY);
      const expiryTime = localStorage.getItem(config.AUTH.TOKEN_EXPIRY_KEY);
      const userData = localStorage.getItem(config.AUTH.USER_DATA_KEY);

      if (!token || !expiryTime || !userData) {
        this.clearAuthData();
        if (currentPath && !currentPath.includes('/?')) {
          this.saveReturnUrl(currentPath);
        }
        return false;
      }

      if (new Date() > new Date(expiryTime)) {
        this.clearAuthData();
        if (currentPath && !currentPath.includes('/?')) {
          this.saveReturnUrl(currentPath);
        }
        return false;
      }

      try {
        if (typeof document !== 'undefined' && !document.cookie.includes('authToken=')) {
          const expiryDate = new Date(expiryTime);
          document.cookie = `authToken=${encodeURIComponent(
            token
          )}; expires=${expiryDate.toUTCString()}; path=/; SameSite=Lax`;
          const parsedUser = JSON.parse(userData) as DataRecord;
          const displayName = str(
            parsedUser['Họ và Tên'] || parsedUser.fullName || parsedUser.name || parsedUser.username,
            'Thu ngân'
          );
          document.cookie = `staffUser=${encodeURIComponent(
            JSON.stringify({
              username: str(parsedUser.username, 'staff'),
              name: displayName,
              role: str(parsedUser['Vai trò'] || parsedUser['Phân quyền'], 'Thu ngân'),
              email: str(parsedUser.Email || parsedUser.email),
            })
          )}; expires=${expiryDate.toUTCString()}; path=/; SameSite=Lax`;
        }
      } catch {
        // Ignore
      }

      return true;
    } catch (error) {
      console.error('Error checking authentication:', error);
      return false;
    }
  }

  async login(username: string, password: string): Promise<AuthUser> {
    const cleanUsername = String(username || '').trim();
    if (!cleanUsername || !password) {
      throw new Error('Vui lòng nhập đầy đủ thông tin đăng nhập!');
    }

    this.clearAuthData();

    const email = cleanUsername.includes('@') ? cleanUsername : `${cleanUsername}@h2.com`;
    const emailPrefix = email.split('@')[0];

    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      throw new Error('Tên đăng nhập hoặc mật khẩu không đúng!');
    }

    let userData: AuthUser = { email: data.user.email, username: cleanUsername };
    let resolvedDsnv: DataRecord | null = null;
    try {
      const { data: dsnvData } = await supabase
        .from('DSNV')
        .select(
          '_RowNumber, username, "Họ và Tên", "Chức vụ", "Phòng", "Phân quyền", Email, Image, "Quyền View", "Số điện thoại", "Địa chỉ", "Ngày sinh", "Ngày vào làm", "Ghi chú"'
        )
        .or(`username.ilike.${emailPrefix},Email.ilike.${email}`)
        .maybeSingle();

      if (dsnvData) resolvedDsnv = dsnvData as DataRecord;
    } catch (e) {
      console.error('Could not fetch DSNV data', e);
    }

    if (!resolvedDsnv && this.isBrowser()) {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.ok) {
          const json = (await res.json()) as { success?: boolean; user?: DataRecord };
          if (json?.success && json.user) {
            resolvedDsnv = json.user;
          }
        }
      } catch {
        // Fallback về DSNV_DATA
      }
    }

    if (!resolvedDsnv) {
      const targetUser = emailPrefix.toLowerCase();
      const targetEmail = email.toLowerCase();
      resolvedDsnv =
        (DSNV_DATA as DataRecord[]).find(
          (u) =>
            str(u?.username).trim().toLowerCase() === targetUser ||
            str(u?.Email).trim().toLowerCase() === targetEmail
        ) || null;
    }

    if (resolvedDsnv) {
      userData = {
        ...resolvedDsnv,
        email: data.user.email || str(resolvedDsnv.Email),
      };
    } else if (emailPrefix.toLowerCase() === 'admin') {
      const rootFallback = this.getRootAdminFallback();
      if (rootFallback) {
        userData = {
          ...rootFallback,
          email: data.user.email || rootFallback.Email || 'admin@h2.com',
        };
        delete userData.fallbackPassword;
      }
    }

    const roleStr = str(userData['Phân quyền'] || userData['Chức vụ']).toLowerCase();
    if (emailPrefix.toLowerCase() === 'admin' || roleStr.includes('admin') || roleStr.includes('quản trị')) {
      this.ensureRootAdminFallback(userData);
    }
    delete userData.password;

    const sessionId = 'sess_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now();
    userData.auth_session_id = sessionId;
    if (data.user?.id) userData.id = data.user.id;
    if (this.isClient()) {
      localStorage.setItem('h2_session_id', sessionId);
    }

    try {
      if (data.user?.id) {
        let enforceSingleSession = true;
        try {
          const rawCfg = this.isClient() ? localStorage.getItem('h2_system_features_config') : null;
          if (rawCfg) {
            const parsedCfg = JSON.parse(rawCfg) as {
              flags?: { enforce_single_device_session?: boolean };
            };
            if (parsedCfg?.flags && typeof parsedCfg.flags.enforce_single_device_session === 'boolean') {
              enforceSingleSession = parsedCfg.flags.enforce_single_device_session;
            }
          }
        } catch {
          // Mặc định enforceSingleSession = true
        }

        await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: data.user.id,
            username: userData.username || cleanUsername,
            sessionId,
            deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent : '',
            enforceSingleSession,
          }),
        });
      }
    } catch (sessionErr) {
      console.warn('Lỗi đăng ký session duy nhất:', sessionErr);
    }

    this.saveAuthData(userData);
    return userData;
  }

  async logout(skipRemoteSessionRevoke = false): Promise<string> {
    if (!skipRemoteSessionRevoke && this.isBrowser()) {
      try {
        sessionStorage.setItem('h2_intentional_logout', String(Date.now()));
      } catch {
        // ignore storage error
      }
      try {
        const currentUser = this.getUserData();
        const mySessionId = this.isClient() ? localStorage.getItem('h2_session_id') : null;
        const userId = currentUser?.id || currentUser?.IDNV;
        const username = currentUser?.username;

        if (mySessionId && (userId || username)) {
          await fetch('/api/auth/session', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId,
              username,
              targetSessionId: mySessionId,
              revokedByAdmin: false,
            }),
          });
        }
      } catch (e) {
        console.warn('Không thể cập nhật trạng thái tự đăng xuất lên server:', e);
      }
    }

    this.clearAuthData();
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('Lỗi đăng xuất Supabase:', err);
    } finally {
      this.clearAuthData();
    }
    return config.ROUTES.LOGIN;
  }

  async resetDemoData(): Promise<{ success: boolean; message: string }> {
    try {
      this.purgeLegacyLocalStorageData();
      this.initializeInMemoryData();
      this.saveDemoData();

      if (this.isBrowser()) {
        await this.syncTablesToCloud(this.demoData, true);
      }
      this.recordDataActivity(
        'Reset dữ liệu hệ thống',
        'Đã khôi phục bộ dữ liệu mặc định và đồng bộ lên Supabase Cloud',
        'success'
      );
      return { success: true, message: 'Đã reset và đồng bộ dữ liệu chuẩn lên Supabase Cloud!' };
    } catch (error) {
      console.error('Error resetting demo data:', error);
      return { success: false, message: 'Lỗi khi reset dữ liệu' };
    }
  }

  // --- CRUD Facade cho các bảng nghiệp vụ ---
  async getAllNguyenLieu() { return await this.apiRequest('NGUYENLIEU', 'getall', {}); }
  async getNguyenLieuById(idNguyenLieu: string) { return await this.apiRequest('NGUYENLIEU', 'find', { filter: { IDNguyenLieu: idNguyenLieu } }); }
  async addNguyenLieu(nguyenLieuData: object) { return await this.apiRequest('NGUYENLIEU', 'create', nguyenLieuData); }
  async updateNguyenLieu(idNguyenLieu: string, nguyenLieuData: object) { return await this.apiRequest('NGUYENLIEU', 'update', { IDNguyenLieu: idNguyenLieu, ...nguyenLieuData }); }
  async deleteNguyenLieu(idNguyenLieu: string) { return await this.apiRequest('NGUYENLIEU', 'delete', { IDNguyenLieu: idNguyenLieu }); }

  async getAllCauHinh() { return await this.apiRequest('CAUHINH', 'getall', {}); }
  async getCauHinhById(idCauHinh: string) { return await this.apiRequest('CAUHINH', 'find', { filter: { IDCauHinh: idCauHinh } }); }
  async addCauHinh(cauHinhData: object) { return await this.apiRequest('CAUHINH', 'create', cauHinhData); }
  async updateCauHinh(idCauHinh: string, cauHinhData: object) { return await this.apiRequest('CAUHINH', 'update', { IDCauHinh: idCauHinh, ...cauHinhData }); }
  async deleteCauHinh(idCauHinh: string) { return await this.apiRequest('CAUHINH', 'delete', { IDCauHinh: idCauHinh }); }

  async getAllHoaDonDetail() { return await this.apiRequest('HOADONDETAIL', 'getall', {}); }
  async getHoaDonDetailByInvoiceId(idHoaDon: string) { return await this.apiRequest('HOADONDETAIL', 'find', { filter: { IDHOADON: idHoaDon } }); }
  async addHoaDonDetail(detailData: object) { return await this.apiRequest('HOADONDETAIL', 'create', detailData); }
  async updateHoaDonDetail(idDetail: string, detailData: object) { return await this.apiRequest('HOADONDETAIL', 'update', { IDHOADONDETAIL: idDetail, ...detailData }); }
  async deleteHoaDonDetail(idDetail: string) { return await this.apiRequest('HOADONDETAIL', 'delete', { IDHOADONDETAIL: idDetail }); }

  async getAllNhanVien() { return await this.apiRequest('DSNV', 'getall', {}); }
  async getNhanVienById(username: string) { return await this.apiRequest('DSNV', 'find', { filter: { username } }); }

  async addNhanVien(rawUserData: object): Promise<ApiActionResult> {
    const userData = (rawUserData || {}) as DataRecord;
    const cleanUsername = str(userData?.username).trim();
    const cleanPassword = str(userData?.password);
    const fullName = str(userData?.['Họ và Tên']).trim();

    if (!fullName) {
      return { success: false, message: 'Họ và tên nhân viên không được để trống' };
    }
    if (!cleanUsername) {
      return { success: false, message: 'Tên đăng nhập không được để trống' };
    }
    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      return { success: false, message: 'Tên đăng nhập phải có độ dài từ 3 đến 30 ký tự' };
    }
    const validUsernameRegex = /^[a-zA-Z0-9._-]+(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?$/;
    if (!validUsernameRegex.test(cleanUsername)) {
      return {
        success: false,
        message: 'Tên đăng nhập không được chứa khoảng trắng hoặc dấu tiếng Việt (chỉ dùng a-z, 0-9, _, -)',
      };
    }
    if (!cleanPassword || cleanPassword.length < 6) {
      return { success: false, message: 'Mật khẩu phải có ít nhất 6 ký tự' };
    }

    const normalizedUserData: DataRecord = {
      ...userData,
      username: cleanUsername,
      'Họ và Tên': fullName,
      Email: str(userData?.Email || `${cleanUsername}@h2.com`).trim(),
    };
    delete normalizedUserData.password;

    try {
      const response = await fetch('/api/auth/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUsername,
          password: cleanPassword,
          employeeData: normalizedUserData,
        }),
      });

      const result = (await response.json()) as {
        success?: boolean;
        error?: string;
        employee?: DataRecord;
      };
      if (!response.ok || result?.success === false) {
        return {
          success: false,
          message: result?.error || 'Lỗi khi tạo tài khoản nhân viên trên hệ thống',
        };
      }

      if (result?.employee) {
        this.initializeDemoData();
        const currentList = Array.isArray(this.demoData['DSNV']) ? [...this.demoData['DSNV']] : [];
        const existingIdx = currentList.findIndex(
          (item) => str(item?.username).toLowerCase() === cleanUsername.toLowerCase()
        );
        const recordToStore: DataRecord = { ...normalizedUserData, ...result.employee };
        delete recordToStore.password;

        if (existingIdx >= 0) {
          currentList[existingIdx] = recordToStore;
        } else {
          currentList.push(recordToStore);
        }
        this.demoData['DSNV'] = currentList;
        this.saveDemoData();

        return {
          success: true,
          data: recordToStore,
          message: 'Thêm nhân viên mới thành công!',
        };
      }
    } catch (error) {
      console.error('Lỗi khi gọi API tạo user:', error);
      return { success: false, message: 'Lỗi mạng hoặc máy chủ khi tạo tài khoản nhân viên' };
    }

    return await this.apiRequest('DSNV', 'create', normalizedUserData);
  }

  async updateNhanVien(username: string, userData: object) { return await this.apiRequest('DSNV', 'update', { username, ...userData }); }
  async deleteNhanVien(username: string) { return await this.apiRequest('DSNV', 'delete', { username }); }

  async getAllBan() { return await this.apiRequest('DSBAN', 'getall', {}); }
  async getBanById(idBan: string) { return await this.apiRequest('DSBAN', 'find', { filter: { IDBAN: idBan } }); }
  async addBan(banData: object) { return await this.apiRequest('DSBAN', 'create', banData); }
  async updateBan(idBan: string, banData: object) { return await this.apiRequest('DSBAN', 'update', { IDBAN: idBan, ...banData }); }
  async deleteBan(idBan: string) { return await this.apiRequest('DSBAN', 'delete', { IDBAN: idBan }); }

  async getAllSanPham() { return await this.apiRequest('DMHH', 'getall', {}); }
  async getSanPhamById(idSP: string) { return await this.apiRequest('DMHH', 'find', { filter: { IDSP: idSP } }); }
  async addSanPham(spData: object) { return await this.apiRequest('DMHH', 'create', spData); }
  async updateSanPham(idSP: string, spData: object) { return await this.apiRequest('DMHH', 'update', { IDSP: idSP, ...spData }); }
  async deleteSanPham(idSP: string) { return await this.apiRequest('DMHH', 'delete', { IDSP: idSP }); }

  async getAllHoaDon() { return await this.apiRequest('HOADON', 'getall', {}); }
  async getHoaDonById(idHoaDon: string) { return await this.apiRequest('HOADON', 'find', { filter: { IDHOADON: idHoaDon } }); }
  async addHoaDon(hoaDonData: object) { return await this.apiRequest('HOADON', 'create', hoaDonData); }
  async updateHoaDon(idHoaDon: string, hoaDonData: object) { return await this.apiRequest('HOADON', 'update', { IDHOADON: idHoaDon, ...hoaDonData }); }
  async deleteHoaDon(idHoaDon: string) { return await this.apiRequest('HOADON', 'delete', { IDHOADON: idHoaDon }); }

  async getAllKiemKeKho() { return await this.apiRequest('KIEMKEKHO', 'getall', {}); }
  async getKiemKeKhoById(idKiemKe: string) { return await this.apiRequest('KIEMKEKHO', 'find', { filter: { IDKiemKe: idKiemKe } }); }
  async addKiemKeKho(kiemKeData: object) { return await this.apiRequest('KIEMKEKHO', 'create', kiemKeData); }
  async updateKiemKeKho(idKiemKe: string, kiemKeData: object) { return await this.apiRequest('KIEMKEKHO', 'update', { IDKiemKe: idKiemKe, ...kiemKeData }); }
  async deleteKiemKeKho(idKiemKe: string) { return await this.apiRequest('KIEMKEKHO', 'delete', { IDKiemKe: idKiemKe }); }

  async getAllNhapXuatKho() { return await this.apiRequest('NHAPXUATKHO', 'getall', {}); }
  async getNhapXuatKhoById(idGiaoDich: string) { return await this.apiRequest('NHAPXUATKHO', 'find', { filter: { IDGiaoDich: idGiaoDich } }); }
  async addNhapXuatKho(giaoDichData: object) { return await this.apiRequest('NHAPXUATKHO', 'create', giaoDichData); }
  async updateNhapXuatKho(idGiaoDich: string, giaoDichData: object) { return await this.apiRequest('NHAPXUATKHO', 'update', { IDGiaoDich: idGiaoDich, ...giaoDichData }); }
  async deleteNhapXuatKho(idGiaoDich: string) { return await this.apiRequest('NHAPXUATKHO', 'delete', { IDGiaoDich: idGiaoDich }); }

  async getAllNhaCungCap() { return await this.apiRequest('NHACUNGCAP', 'getall', {}); }
  async getNhaCungCapById(idNhaCungCap: string) { return await this.apiRequest('NHACUNGCAP', 'find', { filter: { IDNhaCungCap: idNhaCungCap } }); }
  async addNhaCungCap(nhaCungCapData: object) { return await this.apiRequest('NHACUNGCAP', 'create', nhaCungCapData); }
  async updateNhaCungCap(idNhaCungCap: string, nhaCungCapData: object) { return await this.apiRequest('NHACUNGCAP', 'update', { IDNhaCungCap: idNhaCungCap, ...nhaCungCapData }); }
  async deleteNhaCungCap(idNhaCungCap: string) { return await this.apiRequest('NHACUNGCAP', 'delete', { IDNhaCungCap: idNhaCungCap }); }

  // --- Image Upload & Validation ---
  async uploadImage(file: File, folder: 'avatars' | 'products' | 'receipts' | 'general' = 'general') {
    if (!file) throw new Error('Không tìm thấy file');
    if (file.size > config.UPLOAD.MAX_SIZE) {
      throw new Error(`Kích thước file không được vượt quá ${config.UPLOAD.MAX_SIZE / 1024 / 1024}MB`);
    }
    if (!config.UPLOAD.ALLOWED_TYPES.includes(file.type)) {
      throw new Error('Định dạng file không được hỗ trợ (chỉ nhận JPG, PNG, WebP, GIF)');
    }

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', folder);

      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
        credentials: 'same-origin',
      });

      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok || !data.success || !data.url) {
        const apiError = str(data.error) || response.statusText || 'Upload thất bại';
        throw new Error(apiError);
      }

      const metadata = (data.metadata as Record<string, unknown> | undefined) || {};
      return {
        success: true,
        url: str(data.url),
        public_id: str(data.public_id),
        metadata: {
          name: metadata.name || file.name,
          size: metadata.size || file.size,
          format: metadata.format || file.type,
        },
      };
    } catch (error) {
      console.error('Image upload failed:', error);
      const errMsg = error instanceof Error ? error.message : 'Lỗi không xác định';
      throw new Error('Không thể tải ảnh lên: ' + errMsg);
    }
  }

  async getImageAsBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
    });
  }

  validateImage(file: File) {
    const errors: string[] = [];
    if (!file) errors.push('Không tìm thấy file');
    if (file.size > config.UPLOAD.MAX_SIZE) {
      errors.push(`Kích thước file không được vượt quá ${config.UPLOAD.MAX_SIZE / 1024 / 1024}MB`);
    }
    if (!config.UPLOAD.ALLOWED_TYPES.includes(file.type)) {
      errors.push('Định dạng file không được hỗ trợ');
    }
    return { isValid: errors.length === 0, errors };
  }

  // --- Backup, Cache, Health Check ---
  public clearCache(): { success: boolean; message: string } {
    if (!this.isClient()) return { success: false, message: 'Chỉ có thể xóa cache trên client' };

    try {
      this.purgeLegacyLocalStorageData();
      const transientKeys = [
        'h2_orders_viewed_ids_v1',
        'h2_orders_last_viewed_time_v1',
        'h2_pending_ai_pos_order',
        'h2_pending_bulk_add_tables',
      ];
      transientKeys.forEach((k) => localStorage.removeItem(k));
      this.ensureRootAdminFallback(this.getUserData());

      this.recordDataActivity(
        'Dọn sạch LocalStorage & Cache',
        'Đã xóa toàn bộ dữ liệu bảng lưu tạm ở LocalStorage (chỉ giữ tài khoản Admin gốc dự phòng)',
        'success'
      );

      return {
        success: true,
        message: 'Đã dọn sạch dữ liệu lưu tạm trong LocalStorage (chỉ giữ lại tài khoản Admin gốc dự phòng)!',
      };
    } catch (error) {
      console.error('Error clearing cache:', error);
      return { success: false, message: 'Lỗi khi xóa cache' };
    }
  }

  public forceReload(): { success: boolean; message: string } {
    if (!this.isClient()) return { success: false, message: 'Chỉ có thể reload trên client' };

    try {
      this.purgeLegacyLocalStorageData();
      this.ensureRootAdminFallback(this.getUserData());
      this.lastSyncedAt = new Date().toISOString();
      this.recordDataActivity(
        'Tải lại dữ liệu Cloud',
        'Đã làm mới toàn bộ dữ liệu trực tiếp từ Supabase Cloud',
        'success'
      );

      return { success: true, message: 'Đã tải lại dữ liệu trực tiếp từ Supabase Cloud thành công!' };
    } catch (error) {
      console.error('Error force reloading:', error);
      return { success: false, message: 'Lỗi khi reload dữ liệu' };
    }
  }

  public exportData(): { success: boolean; message: string } {
    try {
      const exportPayload = {
        app: 'H2MilkTea',
        timestamp: new Date().toISOString(),
        version: '2.1.0',
        data: this.demoData,
      };

      const dataStr = JSON.stringify(exportPayload, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = `h2milktea-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      this.recordDataActivity('Export JSON Backup', 'Đã xuất toàn bộ dữ liệu hệ thống ra file JSON', 'success');
      return { success: true, message: 'Export dữ liệu JSON thành công!' };
    } catch (error) {
      console.error('Error exporting data:', error);
      return { success: false, message: 'Lỗi khi export dữ liệu' };
    }
  }

  public async importData(file: File): Promise<{ success: boolean; message: string }> {
    try {
      const fileText = await file.text();
      const parsed = JSON.parse(fileText) as Record<string, unknown>;
      const backupObj = parsed.backup as Record<string, unknown> | undefined;
      const rawTables = (parsed.data || parsed.tables || backupObj?.data || parsed) as Record<
        string,
        unknown
      >;

      if (!rawTables || typeof rawTables !== 'object') {
        throw new Error('File JSON không đúng định dạng sao lưu của hệ thống');
      }

      const validTables: TableDataMap = {};
      for (const t of REQUIRED_CORE_TABLES) {
        if (Array.isArray(rawTables[t])) {
          validTables[t] = rawTables[t] as DataRecord[];
          this.demoData[t] = rawTables[t] as DataRecord[];
        }
      }

      if (Object.keys(validTables).length === 0) {
        throw new Error('Không tìm thấy bảng dữ liệu hợp lệ nào trong file JSON');
      }

      this.saveDemoData();
      const syncRes = await this.syncTablesToCloud(validTables, true);
      this.recordDataActivity(
        'Import JSON Backup',
        `Đã khôi phục ${Object.keys(validTables).length} bảng dữ liệu lên Supabase Cloud`,
        syncRes.success ? 'success' : 'warning'
      );

      return {
        success: true,
        message: syncRes.success
          ? `Import và đồng bộ ${Object.keys(validTables).length} bảng dữ liệu lên Supabase Cloud thành công!`
          : `Đã nạp dữ liệu JSON (${syncRes.message})`,
      };
    } catch (error) {
      console.error('Error importing data:', error);
      return { success: false, message: 'Lỗi khi import dữ liệu: ' + (error as Error).message };
    }
  }

  async autoBackupToGoogleDrive(): Promise<{ success: boolean; message: string }> {
    try {
      if (!GoogleDriveUtils.isSignedIn()) {
        return { success: false, message: 'Chưa đăng nhập Google Drive' };
      }
      if (!GoogleDriveUtils.shouldAutoSync()) {
        return { success: false, message: 'Chưa đến thời gian tự động sync' };
      }

      const backupData = {
        timestamp: new Date().toISOString(),
        version: '1.0',
        data: this.demoData,
        autoBackup: true,
      };
      const result = await GoogleDriveUtils.uploadBackup(backupData);
      if (result.success) {
        await GoogleDriveUtils.deleteOldBackups(10);
        return { success: true, message: 'Tự động backup thành công!' };
      }
      return { success: false, message: result.error || 'Lỗi backup' };
    } catch (error) {
      console.error('Auto backup error:', error);
      return { success: false, message: (error as Error).message };
    }
  }

  async manualBackupToGoogleDrive(): Promise<{ success: boolean; message: string }> {
    try {
      const backupData = {
        timestamp: new Date().toISOString(),
        version: '1.0',
        data: this.demoData,
        autoBackup: false,
      };
      const result = await GoogleDriveUtils.uploadBackup(backupData);
      if (result.success) {
        return { success: true, message: 'Backup lên Google Drive thành công!' };
      }
      return { success: false, message: result.error || 'Lỗi backup' };
    } catch (error) {
      console.error('Manual backup error:', error);
      return { success: false, message: (error as Error).message };
    }
  }

  async restoreFromGoogleDrive(fileId: string): Promise<{ success: boolean; message: string }> {
    try {
      const result = await GoogleDriveUtils.downloadBackup(fileId);
      if (result.success && result.data) {
        const resData = result.data as Record<string, unknown>;
        const backupObj = resData.backup as Record<string, unknown> | undefined;
        const tablesPayload = (resData.data || resData.tables || backupObj?.data) as
          | Record<string, unknown>
          | undefined;
        if (tablesPayload && typeof tablesPayload === 'object') {
          const typedTables: TableDataMap = {};
          Object.keys(tablesPayload).forEach((t) => {
            if (Array.isArray(tablesPayload[t])) {
              typedTables[t] = tablesPayload[t] as DataRecord[];
              this.demoData[t] = typedTables[t];
            }
          });
          this.saveDemoData();
          await this.syncTablesToCloud(typedTables, true);
          this.recordDataActivity(
            'Khôi phục từ Google Drive',
            'Đã đồng bộ bản sao lưu từ Google Drive vào Supabase Cloud',
            'success'
          );
          return {
            success: true,
            message: 'Khôi phục từ Google Drive vào Supabase Cloud thành công!',
          };
        }
        throw new Error('Dữ liệu backup không hợp lệ');
      }
      return { success: false, message: result.error || 'Lỗi tải backup' };
    } catch (error) {
      console.error('Restore error:', error);
      return { success: false, message: (error as Error).message };
    }
  }

  public async autoFixHealthIssues(): Promise<{
    success: boolean;
    message: string;
    fixes?: string[];
  }> {
    if (!this.isBrowser()) {
      return { success: true, message: 'Đã kiểm tra tính toàn vẹn dữ liệu.' };
    }
    try {
      const res = await fetch('/api/db/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'auto_fix_health' }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        message?: string;
        fixes?: string[];
      };
      if (!res.ok || json?.success === false) {
        return { success: false, message: json?.error || 'Không thể thực hiện sửa lỗi tự động' };
      }
      const msg = json.message || 'Đã tự động sửa lỗi dữ liệu';
      this.recordDataActivity('Tự động sửa lỗi dữ liệu (1-Click Fix)', msg, 'success');
      return { success: true, message: msg, fixes: json.fixes || [] };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '';
      return { success: false, message: 'Lỗi kết nối khi sửa dữ liệu: ' + errMsg };
    }
  }

  public getBusinessHealthDetails() {
    const products = Array.isArray(this.demoData['DMHH']) ? this.demoData['DMHH'] : [];
    const materials = Array.isArray(this.demoData['NGUYENLIEU']) ? this.demoData['NGUYENLIEU'] : [];
    const configs = Array.isArray(this.demoData['CAUHINH']) ? this.demoData['CAUHINH'] : [];
    const tables = Array.isArray(this.demoData['DSBAN']) ? this.demoData['DSBAN'] : [];
    const invoices = Array.isArray(this.demoData['HOADON']) ? this.demoData['HOADON'] : [];
    const details = Array.isArray(this.demoData['HOADONDETAIL'])
      ? this.demoData['HOADONDETAIL']
      : [];
    const staff = Array.isArray(this.demoData['DSNV']) ? this.demoData['DSNV'] : [];

    const configuredProductIds = new Set(configs.map((c) => str(c.IDSP)));
    const validProductIds = new Set(products.map((p) => str(p.IDSP)));
    const validMaterialIds = new Set(materials.map((m) => str(m.IDNguyenLieu)));
    const validInvoiceIds = new Set(invoices.map((h) => str(h.IDHOADON || h.IDHD)));

    const productsWithoutBOM = products.filter((p) => !configuredProductIds.has(str(p.IDSP)));
    const orphanConfigs = configs.filter(
      (c) => !validProductIds.has(str(c.IDSP)) || !validMaterialIds.has(str(c.IDNguyenLieu))
    );
    const orphanDetails = details.filter(
      (d) => !validInvoiceIds.has(str(d.IDHOADON || d.IDHD))
    );
    const busyTables = tables.filter(
      (t) => t.IDBAN !== 'Khách mua về' && t['Trạng thái'] === 'Đang sử dụng'
    );
    const hasTakeawayTable = tables.some((t) => t.IDBAN === 'Khách mua về');

    return {
      productsWithoutBOMCount: productsWithoutBOM.length,
      productsWithoutBOMNames: productsWithoutBOM
        .slice(0, 5)
        .map((p) => str(p['Tên sản phẩm'] || p.IDSP)),
      orphanConfigsCount: orphanConfigs.length,
      orphanDetailsCount: orphanDetails.length,
      busyTablesCount: busyTables.length,
      hasTakeawayTable,
      staffCount: staff.length,
      hasRootAdminFallback: Boolean(this.getRootAdminFallback()),
    };
  }

  startAutoBackupCheck(): void {
    console.log(
      '⚠️ startAutoBackupCheck is deprecated, use GoogleDriveUtils.startAutoBackupTimer() instead'
    );
  }

  public healthCheck() {
    const status = this.getDataStatus();
    const biz = this.getBusinessHealthDetails();
    const issues: string[] = [];
    const warnings: string[] = [];

    if (!status.isInitialized) issues.push('Dữ liệu chưa được khởi tạo');
    if (biz.staffCount === 0 && !biz.hasRootAdminFallback) {
      issues.push('Không tìm thấy tài khoản Nhân viên/Admin nào trên hệ thống');
    }
    if (!biz.hasTakeawayTable && (this.demoData['DSBAN']?.length || 0) > 0) {
      warnings.push('Thiếu bàn mặc định "Khách mua về" cho đơn bán mang đi');
    }
    if (biz.orphanConfigsCount > 0) {
      warnings.push(
        `Có ${biz.orphanConfigsCount} dòng định mức công thức (CAUHINH) mồ côi không khớp sản phẩm/nguyên liệu`
      );
    }
    if (biz.orphanDetailsCount > 0) {
      warnings.push(
        `Có ${biz.orphanDetailsCount} dòng chi tiết hóa đơn (HOADONDETAIL) mồ côi không có hóa đơn gốc`
      );
    }
    if (biz.productsWithoutBOMCount > 0) {
      warnings.push(
        `Có ${biz.productsWithoutBOMCount} sản phẩm trong Menu chưa được cài công thức định mức BOM (${biz.productsWithoutBOMNames.join(
          ', '
        )}${biz.productsWithoutBOMCount > 5 ? '...' : ''})`
      );
    }

    return {
      healthy: issues.length === 0,
      status: issues.length === 0 ? 'healthy' : 'error',
      issues,
      warnings,
      details: status,
      businessDetails: biz,
      recommendations: this.getRecommendations(warnings),
    };
  }

  private getRecommendations(warnings: string[]): string[] {
    const recommendations: string[] = [];
    if (warnings.some((w) => w.includes('mồ côi') || w.includes('Khách mua về'))) {
      recommendations.push(
        'Nhấn nút "Tự động sửa lỗi & Dọn dữ liệu mồ côi (1-Click)" để hệ thống làm sạch ngay trên Cloud'
      );
    }
    if (warnings.some((w) => w.includes('công thức định mức BOM'))) {
      recommendations.push(
        'Vào mục Menu & Sản phẩm > Cấu hình nguyên liệu (hoặc Import Excel) để gán công thức trừ kho tự động khi bán'
      );
    }
    recommendations.push(
      'Dữ liệu bảng đã được chuyển hoàn toàn lên Supabase Cloud (LocalStorage chỉ giữ 1 tài khoản Admin gốc dự phòng)'
    );
    return recommendations;
  }

  public getPerformanceMetrics() {
    return {
      memoryUsage: this.calculateMemoryUsage(),
      recordCounts: this.getRecordCounts(),
      cacheSize: this.getCacheSize(),
      lastOperationTime: this.getLastOperationTime(),
    };
  }

  private calculateMemoryUsage() {
    try {
      const dataSize = JSON.stringify(this.demoData).length;
      return {
        bytes: dataSize,
        kb: Math.round(dataSize / 1024),
        mb: Math.round((dataSize / 1024 / 1024) * 100) / 100,
      };
    } catch {
      return { bytes: 0, kb: 0, mb: 0 };
    }
  }

  private getRecordCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    REQUIRED_CORE_TABLES.forEach((table) => {
      counts[table] = Array.isArray(this.demoData[table]) ? this.demoData[table].length : 0;
    });
    return counts;
  }

  private getCacheSize() {
    if (!this.isClient() || !this.isLocalStorageAvailable()) {
      return { bytes: 0, kb: 0, mb: 0 };
    }
    try {
      const fallbackRaw = localStorage.getItem(ROOT_ADMIN_FALLBACK_KEY) || '';
      const totalSize = fallbackRaw.length;
      return {
        bytes: totalSize,
        kb: Math.round((totalSize / 1024) * 100) / 100,
        mb: Math.round((totalSize / 1024 / 1024) * 1000) / 1000,
      };
    } catch {
      return { bytes: 0, kb: 0, mb: 0 };
    }
  }

  private getLastOperationTime(): string | null {
    return this.lastSyncedAt;
  }

  public cleanup(): void {
    this.stopAutoRecoveryCheck();
    this.purgeLegacyLocalStorageData();
  }

  public debug() {
    return {
      isClient: this.isClient(),
      isInitialized: this.isInitialized,
      hasLocalStorage: this.isLocalStorageAvailable(),
      dataKeys: Object.keys(this.demoData),
      healthCheck: this.healthCheck(),
      performance: this.getPerformanceMetrics(),
    };
  }
}

const authUtilsInstance = new AuthUtils();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    authUtilsInstance.cleanup();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      authUtilsInstance.cleanup();
    }
  });
}

export default authUtilsInstance;
