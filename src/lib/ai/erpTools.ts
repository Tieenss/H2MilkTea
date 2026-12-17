/**
 * Server-side Live ERP Query Engine cho H2 MilkTea POS
 * Truy vấn trực tiếp dữ liệu thật từ Supabase (0% hallucination) với phân quyền RBAC.
 */

import type { CatalogProduct, TableInfo } from './types';
import { resolveTableFromMessage } from './table';

// ============================================================================
// Types & RBAC Helpers
// ============================================================================

export interface LiveErpQueryParams {
  message: string;
  userRole?: string;
  isAdmin?: boolean;
  supabaseAdmin?: any | null;
  catalog?: CatalogProduct[];
  tables?: TableInfo[];
}

export interface LiveErpToolResult {
  matched: boolean;
  action: 'qa' | 'none';
  message: string;
  toolUsed:
    | 'revenue_analytics'
    | 'top_selling_products'
    | 'live_kds_status'
    | 'inventory_low_stock'
    | 'bom_cogs_analysis'
    | 'customer_debt_summary'
    | 'table_order_lookup'
    | 'shift_summary'
    | 'menu_price_analytics';
  isBlocked?: boolean;
  blockedReason?: string | null;
  data?: Record<string, unknown>;
}

/**
 * Chuẩn hóa chuỗi tiếng Việt về dạng không dấu chữ thường để so khớp ý định & tên
 */
export function normalizeErpText(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Kiểm tra quyền Quản lý / Admin (`Admin`, `Quản lý`, `Quản trị viên`, `Chủ quán`, `Manager`)
 */
export function isManagerRole(role?: string, isAdmin?: boolean): boolean {
  if (isAdmin) return true;
  if (!role) return false;
  const norm = normalizeErpText(role);
  return (
    norm.includes('admin') ||
    norm.includes('quan ly') ||
    norm.includes('quan tri') ||
    norm.includes('manager') ||
    norm.includes('chu quan') ||
    norm.includes('giam doc')
  );
}

function parseNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === '') return 0;
  const cleaned = String(val).replace(/,/g, '').replace(/[^\d.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

/**
 * Phân tích ngày linh hoạt từ các định dạng lưu trong HOADON:
 * - ISO: 2025-06-23T14:37:29Z
 * - MM/DD/YYYY HH:mm:ss (AppSheet legacy)
 * - DD/MM/YYYY HH:mm:ss (VN)
 */
function parseInvoiceDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;

  // ISO format YYYY-MM-DD...
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Slash format: AA/BB/YYYY [HH:mm:ss]
  const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (m) {
    const first = Number(m[1]);
    const second = Number(m[2]);
    const year = Number(m[3]);
    const hh = Number(m[4] || 0);
    const mm = Number(m[5] || 0);
    const ss = Number(m[6] || 0);

    // Nếu số đầu > 12 -> chắc chắn DD/MM/YYYY; ngược lại ưu tiên MM/DD/YYYY nếu số thứ hai > 12, mặc định DD/MM/YYYY cho VN
    let day = first;
    let month = second;
    if (second > 12 && first <= 12) {
      month = first;
      day = second;
    }
    const d = new Date(year, month - 1, day, hh, mm, ss);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const fallback = new Date(str);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function getVietnamDateKey(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return shifted.toISOString().slice(0, 10);
  }
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return getVietnamDateKey(a) === getVietnamDateKey(b);
}

function normalizeMeasureUnit(raw: string): 'g' | 'kg' | 'ml' | 'l' | string {
  const norm = normalizeErpText(raw);
  if (norm === 'g' || norm === 'gr' || norm === 'gram' || norm === 'gam') return 'g';
  if (norm === 'kg' || norm === 'kilogram' || norm === 'ky' || norm === 'ki') return 'kg';
  if (norm === 'ml' || norm === 'cc') return 'ml';
  if (norm === 'l' || norm === 'lit' || norm === 'liter') return 'l';
  return norm;
}

/**
 * Quy đổi hệ số giữa đơn vị định mức BOM và đơn vị nhập kho của nguyên liệu.
 * Trả về `null` nếu hai đơn vị khác bản chất (không thể nhân thẳng).
 */
function convertBomUnitMultiplier(bomUnitRaw: string, stockUnitRaw: string): number | null {
  const bomUnit = normalizeMeasureUnit(bomUnitRaw);
  const stockUnit = normalizeMeasureUnit(stockUnitRaw);
  if (!bomUnit || !stockUnit || bomUnit === stockUnit) return 1;
  if (bomUnit === 'g' && stockUnit === 'kg') return 0.001;
  if (bomUnit === 'kg' && stockUnit === 'g') return 1000;
  if (bomUnit === 'ml' && stockUnit === 'l') return 0.001;
  if (bomUnit === 'l' && stockUnit === 'ml') return 1000;
  return null;
}

function isCancelledInvoice(row: Record<string, any>): boolean {
  const status = normalizeErpText(String(row['Trạng thái'] || row.status || ''));
  return status.includes('huy') || status.includes('cancel') || status.includes('void');
}

// ============================================================================
// Tool 1: Revenue Analytics (Manager/Admin only)
// ============================================================================

export async function getRevenueAnalytics(params: {
  userRole?: string;
  isAdmin?: boolean;
  supabaseAdmin?: any | null;
}): Promise<LiveErpToolResult> {
  if (!isManagerRole(params.userRole, params.isAdmin)) {
    const reason =
      'Bạn không có quyền xem báo cáo doanh thu chi tiết. Chỉ tài khoản Quản lý hoặc Admin mới được phép truy vấn số liệu doanh thu.';
    return {
      matched: true,
      action: 'none',
      message: `🔒 ${reason}`,
      toolUsed: 'revenue_analytics',
      isBlocked: true,
      blockedReason: reason,
    };
  }

  if (!params.supabaseAdmin) {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Hiện chưa kết nối được cơ sở dữ liệu trực tiếp để thống kê doanh thu. Vui lòng xem chi tiết tại trang [Báo cáo doanh thu](/reports).',
      toolUsed: 'revenue_analytics',
    };
  }

  try {
    const queryBuilder = params.supabaseAdmin
      .from('HOADON')
      .select('IDHOADON, "Nhân viên", "Ngày", "Tổng tiền", "Khách trả", "Trạng thái", "Loại thanh toán"');
    const orderedQuery = typeof queryBuilder.order === 'function'
      ? queryBuilder.order('Ngày', { ascending: false })
      : queryBuilder;
    const { data, error } = await orderedQuery.limit(2000);

    if (error || !Array.isArray(data)) {
      return {
        matched: true,
        action: 'qa',
        message:
          '⚠️ Không thể tải dữ liệu hóa đơn từ hệ thống lúc này. Bạn có thể kiểm tra trực tiếp tại [Báo cáo doanh thu](/reports).',
        toolUsed: 'revenue_analytics',
      };
    }

    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    let todayRevenue = 0;
    let todayCount = 0;
    let yesterdayRevenue = 0;
    let yesterdayCount = 0;
    const staffTodayMap = new Map<string, { revenue: number; orders: number }>();
    const staffAllMap = new Map<string, { revenue: number; orders: number }>();

    for (const row of data as Array<Record<string, any>>) {
      if (isCancelledInvoice(row)) continue;
      const amount = parseNumber(row['Tổng tiền']) || parseNumber(row['Khách trả']);
      const staffName = String(row['Nhân viên'] || 'Chưa rõ').trim();
      const invDate = parseInvoiceDate(row['Ngày']);

      const allEntry = staffAllMap.get(staffName) || { revenue: 0, orders: 0 };
      allEntry.revenue += amount;
      allEntry.orders += 1;
      staffAllMap.set(staffName, allEntry);

      if (invDate && isSameCalendarDay(invDate, now)) {
        todayRevenue += amount;
        todayCount += 1;
        const entry = staffTodayMap.get(staffName) || { revenue: 0, orders: 0 };
        entry.revenue += amount;
        entry.orders += 1;
        staffTodayMap.set(staffName, entry);
      } else if (invDate && isSameCalendarDay(invDate, yesterday)) {
        yesterdayRevenue += amount;
        yesterdayCount += 1;
      }
    }

    let deltaText = 'chưa có dữ liệu hôm qua để so sánh';
    if (yesterdayRevenue > 0) {
      const pct = ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100;
      const sign = pct >= 0 ? '+' : '';
      deltaText = `${sign}${pct.toFixed(1)}% so với hôm qua (${formatVnd(yesterdayRevenue)} / ${yesterdayCount} đơn)`;
    } else if (todayRevenue > 0) {
      deltaText = 'hôm qua chưa phát sinh đơn (0đ)';
    }

    const activeStaffMap = staffTodayMap.size > 0 ? staffTodayMap : staffAllMap;
    const staffScopeLabel = staffTodayMap.size > 0 ? 'Doanh thu theo nhân viên hôm nay' : 'Doanh thu lũy kế theo nhân viên';
    const staffLines = Array.from(activeStaffMap.entries())
      .sort((a, b) => b[1].revenue - a[1].revenue)
      .slice(0, 5)
      .map(([name, st], idx) => `${idx + 1}. **${name}**: ${formatVnd(st.revenue)} (${st.orders} đơn)`);

    const lines = [
      '📊 **Báo cáo Doanh thu Trực tiếp (Live DB):**',
      `• **Hôm nay:** ${formatVnd(todayRevenue)} (${todayCount} hóa đơn)`,
      `• **So sánh hôm qua:** ${deltaText}`,
    ];

    if (staffLines.length > 0) {
      lines.push(`\n👤 **${staffScopeLabel}:**`);
      lines.push(...staffLines);
    }

    lines.push('\n👉 Xem biểu đồ chi tiết tại [Báo cáo & Thống kê](/reports).');

    return {
      matched: true,
      action: 'qa',
      message: lines.join('\n'),
      toolUsed: 'revenue_analytics',
      data: { todayRevenue, todayCount, yesterdayRevenue, yesterdayCount },
    };
  } catch {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Có lỗi khi tổng hợp doanh thu trực tiếp. Vui lòng xem số liệu tại [Báo cáo & Thống kê](/reports).',
      toolUsed: 'revenue_analytics',
    };
  }
}

// ============================================================================
// Tool 2: Top Selling Products
// ============================================================================

export async function getTopSellingProducts(params: {
  supabaseAdmin?: any | null;
  limit?: number;
}): Promise<LiveErpToolResult> {
  const topN = params.limit ?? 5;

  if (!params.supabaseAdmin) {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Hiện chưa kết nối được cơ sở dữ liệu trực tiếp để thống kê Top món bán chạy. Bạn có thể xem tại [Báo cáo & Thống kê](/reports).',
      toolUsed: 'top_selling_products',
    };
  }

  try {
    const [detailRes, invRes] = await Promise.all([
      params.supabaseAdmin
        .from('HOADONDETAIL')
        .select('IDHOADON, IDSP, "Tên sản phẩm", "Số lượng", "Đơn giá", "Thành tiền"')
        .limit(3000),
      params.supabaseAdmin
        .from('HOADON')
        .select('IDHOADON, "Trạng thái"')
        .limit(3000),
    ]);

    const cancelledIds = new Set<string>();
    if (!invRes?.error && Array.isArray(invRes?.data)) {
      for (const inv of invRes.data as Array<Record<string, any>>) {
        if (isCancelledInvoice(inv) && inv.IDHOADON) {
          cancelledIds.add(String(inv.IDHOADON).trim());
        }
      }
    }

    const { data, error } = detailRes;

    if (error || !Array.isArray(data) || data.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message:
          '📋 Hiện chưa có dữ liệu chi tiết hóa đơn (`HOADONDETAIL`) để xếp hạng món bán chạy. Xem thêm tại [Báo cáo & Thống kê](/reports).',
        toolUsed: 'top_selling_products',
      };
    }

    const stats = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const row of data as Array<Record<string, any>>) {
      const invId = String(row.IDHOADON || '').trim();
      if (invId && cancelledIds.has(invId)) continue;
      const id = String(row.IDSP || row['Tên sản phẩm'] || '').trim();
      const name = String(row['Tên sản phẩm'] || row.IDSP || 'Món chưa đặt tên').trim();
      if (!id && !name) continue;
      const qty = parseNumber(row['Số lượng']) || 1;
      const rev = parseNumber(row['Thành tiền']) || parseNumber(row['Đơn giá']) * qty;

      const key = id || name.toLowerCase();
      const cur = stats.get(key) || { name, qty: 0, revenue: 0 };
      cur.qty += qty;
      cur.revenue += rev;
      if (name && cur.name === id) cur.name = name;
      stats.set(key, cur);
    }

    const ranked = Array.from(stats.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, topN);

    if (ranked.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message: '📋 Chưa có sản phẩm nào phát sinh lượt bán trong hệ thống.',
        toolUsed: 'top_selling_products',
      };
    }

    const lines = [
      `🏆 **Top ${ranked.length} Món Bán Chạy Nhất (Dữ liệu thực tế từ hệ thống):**`,
      ...ranked.map(
        (item, idx) =>
          `${idx + 1}. **${item.name}** — **${item.qty.toLocaleString('vi-VN')} ly** (Doanh thu: ${formatVnd(item.revenue)})`
      ),
      '\n👉 Xem phân tích chi tiết theo ngày tại [Báo cáo & Thống kê](/reports).',
    ];

    return {
      matched: true,
      action: 'qa',
      message: lines.join('\n'),
      toolUsed: 'top_selling_products',
      data: { topProducts: ranked },
    };
  } catch {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Không thể truy vấn Top món bán chạy lúc này. Vui lòng kiểm tra tại [Báo cáo & Thống kê](/reports).',
      toolUsed: 'top_selling_products',
    };
  }
}

// ============================================================================
// Tool 3: Live KDS / Kitchen & QR Orders Status
// ============================================================================

export async function getLiveKdsStatus(params: {
  supabaseAdmin?: any | null;
}): Promise<LiveErpToolResult> {
  if (!params.supabaseAdmin) {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Chưa kết nối được cơ sở dữ liệu trực tiếp để xem hàng đợi bếp. Vui lòng mở [Màn hình Bếp KDS](/kitchen) để theo dõi.',
      toolUsed: 'live_kds_status',
    };
  }

  try {
    let rows: Array<Record<string, any>> = [];

    // Ưu tiên bảng pos_orders (schema chính thức của H2 MilkTea POS)
    const posRes = await params.supabaseAdmin
      .from('pos_orders')
      .select('id, table_id, table_name, items, order_status, kitchen_status, source, created_at')
      .in('order_status', ['awaiting_confirmation', 'accepted', 'pending', 'preparing'])
      .order('created_at', { ascending: true })
      .limit(50);

    if (!posRes.error && Array.isArray(posRes.data)) {
      rows = (posRes.data as Array<Record<string, any>>).filter((r) => {
        const ks = String(r.kitchen_status || '').toLowerCase();
        return !['ready', 'served', 'completed', 'cancelled'].includes(ks);
      });
    } else {
      // Fallback cho bảng orders nếu môi trường/test dùng bảng orders
      const legacyRes = await params.supabaseAdmin
        .from('orders')
        .select('id, table_id, table_name, items, status, created_at')
        .in('status', ['pending', 'preparing'])
        .order('created_at', { ascending: true })
        .limit(50);

      if (!legacyRes.error && Array.isArray(legacyRes.data)) {
        rows = legacyRes.data as Array<Record<string, any>>;
      }
    }

    if (rows.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message:
          '✅ **Hàng đợi Bếp / QR hiện đang trống!** Không có đơn nào đang chờ pha chế hoặc chờ duyệt.\n\n👉 Mở [Màn hình Bếp KDS](/kitchen) để theo dõi realtime.',
        toolUsed: 'live_kds_status',
        data: { activeCount: 0 },
      };
    }

    const nowMs = Date.now();
    const enriched = rows.map((r) => {
      const createdMs = r.created_at ? new Date(r.created_at).getTime() : nowMs;
      const waitMinutes = Math.max(0, Math.round((nowMs - createdMs) / 60000));
      const itemsArr = Array.isArray(r.items) ? r.items : [];
      const itemSummary =
        itemsArr.length > 0
          ? itemsArr
              .slice(0, 3)
              .map((it: any) => `${it.quantity || 1}x ${it.productName || it.name || 'Món'}`)
              .join(', ') + (itemsArr.length > 3 ? ` (+${itemsArr.length - 3} món)` : '')
          : 'Đang cập nhật món';
      return {
        id: String(r.id || ''),
        tableName: String(r.table_name || r.table_id || 'Chưa rõ bàn'),
        status: String(r.kitchen_status || r.order_status || r.status || 'pending'),
        waitMinutes,
        itemSummary,
      };
    });

    enriched.sort((a, b) => b.waitMinutes - a.waitMinutes);
    const oldest = enriched[0];
    const urgentCount = enriched.filter((o) => o.waitMinutes >= 10).length;

    const lines = [
      `👨‍🍳 **Tình trạng Hàng đợi Bếp / QR (Live):** Hiện có **${enriched.length} đơn** đang chờ xử lý${urgentCount > 0 ? ` (⚠️ **${urgentCount} đơn** chờ ≥ 10 phút)` : ''}.`,
      `⏱️ **Đơn chờ lâu nhất:** **${oldest.tableName}** — đã chờ **${oldest.waitMinutes} phút** (${oldest.itemSummary}) · Trạng thái: \`${oldest.status}\`.`,
    ];

    if (enriched.length > 1) {
      lines.push('\n📋 **Các đơn tiếp theo trong hàng đợi:**');
      for (const ord of enriched.slice(1, 5)) {
        lines.push(`• **${ord.tableName}** (${ord.waitMinutes} phút): ${ord.itemSummary}`);
      }
    }

    lines.push('\n👉 Xử lý nhanh tại [Màn hình Bếp KDS](/kitchen).');

    return {
      matched: true,
      action: 'qa',
      message: lines.join('\n'),
      toolUsed: 'live_kds_status',
      data: { activeCount: enriched.length, oldest },
    };
  } catch {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Không thể đọc hàng đợi bếp lúc này. Vui lòng kiểm tra trực tiếp tại [Màn hình Bếp KDS](/kitchen).',
      toolUsed: 'live_kds_status',
    };
  }
}

// ============================================================================
// Tool 4: Inventory & Low Stock
// ============================================================================

export async function getInventoryAndLowStock(params: {
  supabaseAdmin?: any | null;
}): Promise<LiveErpToolResult> {
  if (!params.supabaseAdmin) {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Chưa kết nối được cơ sở dữ liệu trực tiếp để kiểm tra tồn kho. Vui lòng xem tại [Quản lý Kho](/inventory).',
      toolUsed: 'inventory_low_stock',
    };
  }

  try {
    const [nvlRes, txRes] = await Promise.all([
      params.supabaseAdmin.from('NGUYENLIEU').select('*').limit(1000),
      params.supabaseAdmin.from('NHAPXUATKHO').select('*').limit(2000),
    ]);

    if (nvlRes.error || !Array.isArray(nvlRes.data) || nvlRes.data.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message:
          '📦 Hiện chưa có danh mục nguyên liệu trong bảng `NGUYENLIEU`. Bạn có thể thiết lập tại [Quản lý Kho](/inventory).',
        toolUsed: 'inventory_low_stock',
      };
    }

    // Tính tồn kho ròng từ NHAPXUATKHO (hỗ trợ cả dạng có mảng ChiTiet lẫn dạng phẳng)
    const netStockMap = new Map<string, number>();
    const hasTxSet = new Set<string>();

    if (!txRes.error && Array.isArray(txRes.data)) {
      for (const tx of txRes.data as Array<Record<string, any>>) {
        const txType = normalizeErpText(
          String(tx.LoaiGiaoDich || tx['Loại giao dịch'] || tx.loai || '')
        );
        const isImport = txType.includes('nhap') || txType.includes('import') || txType.includes('in');
        const isExport = txType.includes('xuat') || txType.includes('export') || txType.includes('out');
        const sign = isImport ? 1 : isExport ? -1 : 0;
        if (sign === 0) continue;

        let details: any[] = [];
        if (Array.isArray(tx.ChiTiet)) {
          details = tx.ChiTiet;
        } else if (typeof tx.ChiTiet === 'string' && tx.ChiTiet.trim().startsWith('[')) {
          try {
            details = JSON.parse(tx.ChiTiet);
          } catch {
            details = [];
          }
        }

        if (details.length > 0) {
          for (const d of details) {
            const id = String(d.IDNguyenLieu || d.idNguyenLieu || '').trim();
            if (!id) continue;
            const qty = parseNumber(d.SoLuong ?? d['Số lượng']);
            netStockMap.set(id, (netStockMap.get(id) || 0) + sign * qty);
            hasTxSet.add(id);
          }
        } else if (tx.IDNguyenLieu) {
          const id = String(tx.IDNguyenLieu).trim();
          const qty = parseNumber(tx.SoLuong ?? tx['Số lượng']);
          netStockMap.set(id, (netStockMap.get(id) || 0) + sign * qty);
          hasTxSet.add(id);
        }
      }
    }

    const lowStockItems: Array<{
      id: string;
      name: string;
      stock: number;
      threshold: number;
      unit: string;
    }> = [];

    for (const nvl of nvlRes.data as Array<Record<string, any>>) {
      const id = String(nvl.IDNguyenLieu || '').trim();
      const name = String(nvl['Tên nguyên liệu'] || id).trim();
      const unit = String(nvl['Đơn vị tính'] || 'đơn vị').trim();
      const threshold = parseNumber(nvl['Số lượng cảnh báo']);

      const hasRealDbStock =
        (nvl['Số lượng tồn'] !== undefined && nvl['Số lượng tồn'] !== null && nvl['Số lượng tồn'] !== '' && Number.isFinite(Number(nvl['Số lượng tồn']))) ||
        (nvl['Tồn kho'] !== undefined && nvl['Tồn kho'] !== null && nvl['Tồn kho'] !== '' && Number.isFinite(Number(nvl['Tồn kho'])));
      const dbStock =
        nvl['Số lượng tồn'] !== undefined && nvl['Số lượng tồn'] !== null && nvl['Số lượng tồn'] !== ''
          ? parseNumber(nvl['Số lượng tồn'])
          : nvl['Tồn kho'] !== undefined && nvl['Tồn kho'] !== null && nvl['Tồn kho'] !== ''
          ? parseNumber(nvl['Tồn kho'])
          : 0;
      // Ưu tiên cột tồn kho thật trên NGUYENLIEU (đã đồng bộ qua RPC/KHO_LEDGER), tránh tính âm do thiếu tồn đầu kỳ trong NHAPXUATKHO
      const currentStock = hasRealDbStock ? dbStock : (hasTxSet.has(id) ? netStockMap.get(id) || 0 : 0);

      if (threshold > 0 && currentStock <= threshold) {
        lowStockItems.push({
          id,
          name,
          stock: Math.round(currentStock * 100) / 100,
          threshold,
          unit,
        });
      }
    }

    lowStockItems.sort((a, b) => a.stock - b.stock);

    if (lowStockItems.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message: `✅ **Kho nguyên liệu ổn định!** Toàn bộ ${nvlRes.data.length} nguyên liệu đều đang ở trên ngưỡng cảnh báo tồn kho.\n\n👉 Xem chi tiết tại [Quản lý Kho](/inventory).`,
        toolUsed: 'inventory_low_stock',
        data: { lowStockCount: 0, totalMaterials: nvlRes.data.length },
      };
    }

    const lines = [
      `⚠️ **Cảnh báo Nguyên liệu Sắp Hết (Live DB):** Có **${lowStockItems.length}/${nvlRes.data.length}** nguyên liệu dưới hoặc bằng ngưỡng cảnh báo:`,
      ...lowStockItems.slice(0, 8).map(
        (it, idx) =>
          `${idx + 1}. **${it.name}** (${it.id}): còn **${it.stock} ${it.unit}** (ngưỡng cảnh báo: ${it.threshold} ${it.unit})`
      ),
    ];
    if (lowStockItems.length > 8) {
      lines.push(`...và còn **${lowStockItems.length - 8}** nguyên liệu khác.`);
    }
    lines.push('\n👉 Tạo phiếu nhập hàng ngay tại [Quản lý Kho](/inventory).');

    return {
      matched: true,
      action: 'qa',
      message: lines.join('\n'),
      toolUsed: 'inventory_low_stock',
      data: { lowStockCount: lowStockItems.length, lowStockItems: lowStockItems.slice(0, 8) },
    };
  } catch {
    return {
      matched: true,
      action: 'qa',
      message: '⚠️ Không thể kiểm tra tồn kho trực tiếp lúc này. Vui lòng xem tại [Quản lý Kho](/inventory).',
      toolUsed: 'inventory_low_stock',
    };
  }
}

// ============================================================================
// Tool 5: BOM & COGS Analysis
// ============================================================================

export async function getBomAndCogsAnalysis(params: {
  message: string;
  userRole?: string;
  isAdmin?: boolean;
  supabaseAdmin?: any | null;
  catalog?: CatalogProduct[];
}): Promise<LiveErpToolResult> {
  const normMsg = normalizeErpText(params.message);
  const asksFinancial = /(gia von|cogs|loi nhuan|lai gop|bien loi nhuan|chi phi nguyen lieu)/i.test(normMsg);
  const canViewFinancial = isManagerRole(params.userRole, params.isAdmin);

  if (asksFinancial && !canViewFinancial) {
    const reason =
      'Bạn không có quyền xem giá vốn (COGS) và biên lợi nhuận. Chỉ Quản lý hoặc Admin mới được phép truy vấn số liệu chi phí này.';
    return {
      matched: true,
      action: 'none',
      message: `🔒 ${reason}`,
      toolUsed: 'bom_cogs_analysis',
      isBlocked: true,
      blockedReason: reason,
    };
  }

  if (!params.supabaseAdmin) {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Chưa kết nối được cơ sở dữ liệu trực tiếp để tra cứu BOM & giá vốn. Vui lòng xem tại [Cấu hình nguyên liệu](/menu/cauhinhnguyenlieu).',
      toolUsed: 'bom_cogs_analysis',
    };
  }

  try {
    const [bomRes, nvlRes, dmhhRes, txRes] = await Promise.all([
      params.supabaseAdmin.from('CAUHINH').select('*').limit(1500),
      params.supabaseAdmin.from('NGUYENLIEU').select('*').limit(1000),
      params.supabaseAdmin.from('DMHH').select('IDSP, "Tên sản phẩm", "Đơn giá"').limit(1000),
      params.supabaseAdmin.from('NHAPXUATKHO').select('*').limit(500),
    ]);

    const products: Array<{ id: string; name: string; price: number }> =
      Array.isArray(dmhhRes.data) && dmhhRes.data.length > 0
        ? (dmhhRes.data as Array<Record<string, any>>).map((p) => ({
            id: String(p.IDSP || ''),
            name: String(p['Tên sản phẩm'] || ''),
            price: parseNumber(p['Đơn giá']),
          }))
        : (params.catalog || []).map((p) => ({ id: p.id, name: p.name, price: p.price }));

    // Tìm món được nhắc tới trong câu hỏi
    let targetProduct: { id: string; name: string; price: number } | null = null;
    let bestMatchLen = 0;
    for (const p of products) {
      const normName = normalizeErpText(p.name);
      const normId = normalizeErpText(p.id);
      if (normId && normMsg.includes(normId) && normId.length > bestMatchLen) {
        targetProduct = p;
        bestMatchLen = normId.length;
      } else if (normName && normMsg.includes(normName) && normName.length > bestMatchLen) {
        targetProduct = p;
        bestMatchLen = normName.length;
      }
    }

    if (!targetProduct) {
      // Thử khớp theo token overlap nếu tên món hơi khác
      const queryTokens = normMsg
        .split(' ')
        .filter((t) => t.length >= 2 && !['gia', 'von', 'bom', 'dinh', 'muc', 'mon', 'cua', 'la', 'bao', 'nhieu', 'cogs', 'loi', 'nhuan'].includes(t));
      let bestOverlap = 0;
      for (const p of products) {
        const pNorm = normalizeErpText(p.name);
        const overlap = queryTokens.filter((t) => pNorm.includes(t)).length;
        if (overlap > bestOverlap && overlap >= 2) {
          bestOverlap = overlap;
          targetProduct = p;
        }
      }
    }

    if (!targetProduct) {
      return {
        matched: true,
        action: 'qa',
        message:
          '🔎 Vui lòng nêu rõ tên hoặc mã món (ví dụ: *"Giá vốn Cafe đen đá"* hoặc *"Định mức BOM SP002"*) để tôi tra cứu định mức nguyên liệu và giá vốn chính xác từ hệ thống.',
        toolUsed: 'bom_cogs_analysis',
      };
    }

    const bomRows = (Array.isArray(bomRes.data) ? bomRes.data : []).filter((cfg: Record<string, any>) => {
      if (cfg['Trạng thái'] && cfg['Trạng thái'] !== 'Hoạt động') return false;
      const cfgId = String(cfg.IDSP || '').trim();
      const cfgName = normalizeErpText(String(cfg['Tên sản phẩm'] || ''));
      return cfgId === targetProduct!.id || (cfgName && cfgName === normalizeErpText(targetProduct!.name));
    });

    if (bomRows.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message: `📋 Món **${targetProduct.name}** (${targetProduct.id}) hiện chưa được thiết lập định mức nguyên liệu (BOM) trong bảng \`CAUHINH\`.\n\n👉 Thiết lập ngay tại [Cấu hình nguyên liệu](/menu/cauhinhnguyenlieu).`,
        toolUsed: 'bom_cogs_analysis',
      };
    }

    const nvlMap = new Map<string, Record<string, any>>();
    for (const nvl of (Array.isArray(nvlRes.data) ? nvlRes.data : []) as Array<Record<string, any>>) {
      if (nvl.IDNguyenLieu) nvlMap.set(String(nvl.IDNguyenLieu), nvl);
    }

    // Lấy đơn giá nhập gần nhất từ NHAPXUATKHO cho từng nguyên liệu
    const unitCostMap = new Map<string, number>();
    for (const tx of (Array.isArray(txRes.data) ? txRes.data : []) as Array<Record<string, any>>) {
      const details = Array.isArray(tx.ChiTiet) ? tx.ChiTiet : [];
      for (const d of details) {
        const id = String(d.IDNguyenLieu || '').trim();
        const price = parseNumber(d.DonGia ?? d['Đơn giá']);
        if (id && price > 0) {
          unitCostMap.set(id, price);
        }
      }
    }

    let estimatedCogs = 0;
    let hasAllPrices = true;
    const unitMismatchWarnings: string[] = [];
    const bomLines: string[] = [];

    for (const cfg of bomRows as Array<Record<string, any>>) {
      const nvlId = String(cfg.IDNguyenLieu || '').trim();
      const nvl = nvlMap.get(nvlId);
      const ingName = String(cfg['Tên nguyên liệu'] || nvl?.['Tên nguyên liệu'] || nvlId);
      const qty = parseNumber(cfg['Số lượng cần']);
      const stockUnit = String(nvl?.['Đơn vị tính'] || 'đơn vị');
      const unit = String(cfg['Đơn vị sử dụng'] || stockUnit);
      const unitCost = parseNumber(nvl?.['Đơn giá'] ?? nvl?.['Giá nhập']) || unitCostMap.get(nvlId) || 0;

      if (unitCost > 0) {
        const multiplier = convertBomUnitMultiplier(unit, stockUnit);
        if (multiplier === null) {
          hasAllPrices = false;
          unitMismatchWarnings.push(
            `⚠️ "${ingName}" lệch đơn vị (BOM: \`${unit}\`, kho: \`${stockUnit}\`) nên không tự quy đổi giá vốn.`
          );
          bomLines.push(`• **${ingName}**: ${qty} ${unit} *(cần chuẩn hóa quy đổi ${unit} ↔ ${stockUnit})*`);
        } else {
          const lineCost = qty * multiplier * unitCost;
          estimatedCogs += lineCost;
          bomLines.push(
            canViewFinancial
              ? `• **${ingName}**: ${qty} ${unit} (~${formatVnd(lineCost)})`
              : `• **${ingName}**: ${qty} ${unit}`
          );
        }
      } else {
        hasAllPrices = false;
        bomLines.push(`• **${ingName}**: ${qty} ${unit}`);
      }
    }

    const lines = [
      `🧪 **Định mức Nguyên liệu (BOM): ${targetProduct.name}** (${targetProduct.id})`,
      `• **Giá bán hiện tại:** ${formatVnd(targetProduct.price)}`,
      ...bomLines,
    ];

    if (canViewFinancial && unitMismatchWarnings.length > 0) {
      lines.push('', ...unitMismatchWarnings);
    }

    if (canViewFinancial) {
      if (estimatedCogs > 0) {
        const grossProfit = targetProduct.price - estimatedCogs;
        const marginPct = targetProduct.price > 0 ? (grossProfit / targetProduct.price) * 100 : 0;
        lines.push(
          `\n💰 **Phân tích Giá vốn & Lợi nhuận ước tính${hasAllPrices ? '' : ' (chưa đủ giá nhập cho mọi NVL)'}:**`,
          `• **Giá vốn ước tính (COGS):** ${formatVnd(estimatedCogs)}`,
          `• **Lợi nhuận gộp:** ${formatVnd(grossProfit)} (Biên lợi nhuận: **${marginPct.toFixed(1)}%**)`
        );
      } else {
        lines.push(
          '\n💡 *Chưa có đơn giá nhập kho cho các nguyên liệu trên để tính giá vốn tự động.*'
        );
      }
    }

    lines.push('\n👉 Điều chỉnh định lượng tại [Cấu hình nguyên liệu](/menu/cauhinhnguyenlieu).');

    return {
      matched: true,
      action: 'qa',
      message: lines.join('\n'),
      toolUsed: 'bom_cogs_analysis',
      data: { productId: targetProduct.id, estimatedCogs, sellingPrice: targetProduct.price },
    };
  } catch {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Không thể truy vấn định mức BOM lúc này. Vui lòng xem tại [Cấu hình nguyên liệu](/menu/cauhinhnguyenlieu).',
      toolUsed: 'bom_cogs_analysis',
    };
  }
}

// ============================================================================
// Tool 6: Customer Debt & VIP Points Summary
// ============================================================================

export async function getCustomerAndDebtSummary(params: {
  message: string;
  supabaseAdmin?: any | null;
}): Promise<LiveErpToolResult> {
  if (!params.supabaseAdmin) {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Chưa kết nối được cơ sở dữ liệu trực tiếp để tra cứu khách hàng. Vui lòng xem tại [Khách hàng & Công nợ](/khachhang).',
      toolUsed: 'customer_debt_summary',
    };
  }

  try {
    const { data, error } = await params.supabaseAdmin
      .from('KHACHHANG')
      .select('*')
      .limit(1000);

    if (error || !Array.isArray(data) || data.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message: '👥 Hiện chưa có dữ liệu khách hàng trong hệ thống. Xem thêm tại [Khách hàng & Công nợ](/khachhang).',
        toolUsed: 'customer_debt_summary',
      };
    }

    const normMsg = normalizeErpText(params.message);
    const isDebtQuery = /(cong no|no cao|khach no|ghi no|tien no|du no)/i.test(normMsg);

    const customers = (data as Array<Record<string, any>>).map((c) => ({
      id: String(c.IDKHACHHANG || ''),
      name: String(c['Tên khách hàng'] || 'Khách hàng'),
      phone: String(c['Số điện thoại'] || ''),
      type: String(c['Loại khách hàng'] || 'Khách thường'),
      points: parseNumber(c['Điểm tích lũy']),
      spent: parseNumber(c['Tổng chi tiêu']),
      debt: parseNumber(c['Công nợ']),
    }));

    if (isDebtQuery) {
      const debtors = customers.filter((c) => c.debt > 0).sort((a, b) => b.debt - a.debt);
      if (debtors.length === 0) {
        return {
          matched: true,
          action: 'qa',
          message:
            '✅ **Không có khách hàng nào đang có công nợ!** Tất cả khách hàng đều có công nợ = 0đ.\n\n👉 Xem danh sách tại [Khách hàng & Công nợ](/khachhang).',
          toolUsed: 'customer_debt_summary',
          data: { debtorCount: 0, totalDebt: 0 },
        };
      }

      const totalDebt = debtors.reduce((acc, c) => acc + c.debt, 0);
      const lines = [
        `💳 **Danh sách Khách hàng Công nợ cao nhất (Live DB):** Tổng **${debtors.length} khách** đang nợ **${formatVnd(totalDebt)}**:`,
        ...debtors.slice(0, 5).map(
          (c, idx) =>
            `${idx + 1}. **${c.name}**${c.phone ? ` (${c.phone})` : ''} — Nợ: **${formatVnd(c.debt)}**`
        ),
        '\n👉 Thu hồi công nợ tại [Khách hàng & Công nợ](/khachhang).',
      ];

      return {
        matched: true,
        action: 'qa',
        message: lines.join('\n'),
        toolUsed: 'customer_debt_summary',
        data: { debtorCount: debtors.length, totalDebt },
      };
    }

    // VIP / Điểm tích lũy cao nhất
    const topVip = [...customers]
      .sort((a, b) => b.points - a.points || b.spent - a.spent)
      .slice(0, 5);

    const lines = [
      `⭐ **Top ${topVip.length} Khách hàng Thân thiết / Điểm tích lũy cao nhất (Live DB):**`,
      ...topVip.map(
        (c, idx) =>
          `${idx + 1}. **${c.name}** (${c.type}) — **${c.points.toLocaleString('vi-VN')} điểm** · Tổng chi tiêu: ${formatVnd(c.spent)}`
      ),
      '\n👉 Quản lý thành viên tại [Khách hàng & Công nợ](/khachhang).',
    ];

    return {
      matched: true,
      action: 'qa',
      message: lines.join('\n'),
      toolUsed: 'customer_debt_summary',
      data: { topVipCount: topVip.length },
    };
  } catch {
    return {
      matched: true,
      action: 'qa',
      message: '⚠️ Không thể truy vấn dữ liệu khách hàng lúc này. Vui lòng xem tại [Khách hàng & Công nợ](/khachhang).',
      toolUsed: 'customer_debt_summary',
    };
  }
}

// ============================================================================
// Tool 7: Table Availability by Area & Latest Invoice Lookup
// ============================================================================

export async function getTableAndOrderLookup(params: {
  message: string;
  supabaseAdmin?: any | null;
  tables?: TableInfo[];
}): Promise<LiveErpToolResult> {
  const normMsg = normalizeErpText(params.message);
  const isInvoiceLookup = /(hoa don|don gan nhat|bill|thanh toan gan nhat)/i.test(normMsg);
  const isSpecificTableCartLookup =
    /(?:kiem\s*tra\s*gio\s*hang|xem\s*don|xem\s*gio\s*hang|dang\s*co\s*mon\s*gi|goi\s*mon\s*gi|co\s*mon\s*gi|co\s*don\s*gi).*(?:ban|sofa|phong\s*vip|quay\s*bar|khach\s*mua\s*ve)|\b(?:ban|sofa|phong\s*vip|quay\s*bar)\s*[a-z0-9\s]*\s*(?:dang\s*co\s*mon\s*gi|goi\s*mon\s*gi|co\s*mon\s*gi|co\s*don\s*gi)/i.test(
      normMsg
    );
  const isOccupiedLookup =
    /(ban nao.*(co don|dang co don|co khach|dang ngoi|dang mo|dang phuc vu|ban)|danh sach ban.*(co don|dang mo|co khach|dang phuc vu)|co don.*ban nao|tinh trang.*ban|trang thai.*ban)/i.test(
      normMsg
    );
  const isSuggestEmptyLookup =
    /(de xuat|goi y|chon|tim).*ban|ban trong|con ban nao|ban nao trong|ban.*(\d+)\s*nguoi/i.test(
      normMsg
    );

  if (!params.supabaseAdmin) {
    const tableNames = (params.tables || []).map((t) => t.name).join(', ');
    return {
      matched: true,
      action: 'qa',
      message: tableNames
        ? `🪑 Danh sách bàn đang cấu hình: ${tableNames}. Vui lòng mở [Quản lý Bàn](/tables) để xem trạng thái trực tiếp.`
        : '⚠️ Chưa kết nối được cơ sở dữ liệu trực tiếp để tra cứu bàn. Xem tại [Quản lý Bàn](/tables).',
      toolUsed: 'table_order_lookup',
    };
  }

  try {
    const [tablesRes, draftsRes, activeOrdersRes, unpaidInvRes] = await Promise.all([
      params.supabaseAdmin.from('DSBAN').select('*').limit(500),
      params.supabaseAdmin
        .from('pos_cart_drafts')
        .select('table_id, cart, updated_at')
        .limit(500),
      params.supabaseAdmin
        .from('pos_orders')
        .select('id, table_id, table_name, items, total_amount, payment_status, order_status, kitchen_status')
        .limit(500),
      params.supabaseAdmin
        .from('HOADON')
        .select('IDHOADON, IDBAN, "Nhân viên", "Ngày", "Tổng tiền", "Trạng thái", "Trạng thái sự dụng bàn"')
        .limit(500),
    ]);

    const rawTables = Array.isArray(tablesRes?.data) ? (tablesRes.data as Array<Record<string, any>>) : [];
    const allTables = rawTables.filter((t) => {
      const st = normalizeErpText(String(t['Trạng thái'] || ''));
      return !st.includes('bao tri') && !st.includes('ngung hoat dong');
    });
    const allDrafts = Array.isArray(draftsRes?.data) ? (draftsRes.data as Array<Record<string, any>>) : [];
    const allPosOrders = Array.isArray(activeOrdersRes?.data)
      ? (activeOrdersRes.data as Array<Record<string, any>>)
      : [];
    const allInvoices = Array.isArray(unpaidInvRes?.data)
      ? (unpaidInvRes.data as Array<Record<string, any>>)
      : [];

    const tableMetaMap = new Map<string, Record<string, any>>();
    for (const t of allTables) {
      const id = String(t.IDBAN || '').trim();
      if (id) tableMetaMap.set(id, t);
    }

    // Chuẩn hóa danh sách bàn hoạt động & bảo trì để dùng resolveTableFromMessage (không bao giờ nhầm Bàn 1 với BAN001)
    const activeTableInfos: TableInfo[] = allTables.map((t) => ({
      id: String(t.IDBAN || '').trim(),
      name: String(t['Tên bàn'] || '').trim(),
      status: String(t['Trạng thái'] || '').trim(),
    }));
    const inactiveTableInfos: TableInfo[] = rawTables
      .filter((t) => {
        const st = normalizeErpText(String(t['Trạng thái'] || ''));
        return st.includes('bao tri') || st.includes('ngung hoat dong');
      })
      .map((t) => ({
        id: String(t.IDBAN || '').trim(),
        name: String(t['Tên bàn'] || '').trim(),
        status: String(t['Trạng thái'] || '').trim(),
      }));

    // Trường hợp A0: Tra cứu các món đang có của 1 bàn cụ thể ("bàn 1 đang có món gì?", "kiểm tra giỏ hàng bàn 3")
    if (isSpecificTableCartLookup && !isInvoiceLookup) {
      const resolvedTbl = resolveTableFromMessage(params.message, activeTableInfos, inactiveTableInfos);
      if (resolvedTbl?.isNotFound) {
        return {
          matched: true,
          action: 'qa',
          message: resolvedTbl.isInactive
            ? `⚠️ **${resolvedTbl.requestedName}** hiện đang ở trạng thái "${resolvedTbl.inactiveStatus}".`
            : `⚠️ Không tìm thấy "${resolvedTbl.requestedName}" trong hệ thống bàn của quán.`,
          toolUsed: 'table_order_lookup',
        };
      }
      if (resolvedTbl?.table) {
        const targetId = resolvedTbl.table.id;
        const targetName = resolvedTbl.table.name;
        const collectedItems: Array<{ name: string; qty: number; price: number; source: string }> = [];

        const matchingDraft = allDrafts.find((d) => String(d.table_id || '').trim() === targetId);
        if (matchingDraft && Array.isArray(matchingDraft.cart)) {
          for (const it of matchingDraft.cart as Array<Record<string, any>>) {
            const qty = Math.max(1, Number(it?.quantity || 1));
            collectedItems.push({
              name: String(it?.name || it?.productName || 'Món'),
              qty,
              price: Number(it?.price || 0),
              source: 'Giỏ POS',
            });
          }
        }

        const matchingOrders = allPosOrders.filter((ord) => {
          const paySt = normalizeErpText(String(ord.payment_status || ''));
          const ordSt = normalizeErpText(String(ord.order_status || ''));
          return (
            String(ord.table_id || '').trim() === targetId &&
            paySt === 'unpaid' &&
            ordSt !== 'cancelled' &&
            ordSt !== 'rejected' &&
            ordSt !== 'completed'
          );
        });

        for (const ord of matchingOrders) {
          const itemsArr = Array.isArray(ord.items) ? ord.items : [];
          for (const it of itemsArr as Array<Record<string, any>>) {
            const qty = Math.max(1, Number(it?.quantity || 1));
            collectedItems.push({
              name: String(it?.productName || it?.name || 'Món'),
              qty,
              price: Number(it?.unitPrice || it?.price || 0),
              source: ord.order_status === 'awaiting_confirmation' ? 'Đơn QR chờ duyệt' : 'Đơn đang phục vụ',
            });
          }
        }

        if (collectedItems.length === 0) {
          return {
            matched: true,
            action: 'qa',
            message: `🍽️ **${targetName}** hiện chưa có món nào trong giỏ POS hoặc đơn đang phục vụ trên hệ thống.`,
            toolUsed: 'table_order_lookup',
            data: { tableId: targetId, tableName: targetName, itemCount: 0 },
          };
        }

        const itemLines = collectedItems.map(
          (c, idx) =>
            `${idx + 1}. **${c.qty}x ${c.name}**${c.price > 0 ? ` (${formatVnd(c.price)})` : ''} _[${c.source}]_`
        );
        return {
          matched: true,
          action: 'qa',
          message: `🧾 **Món hiện tại của ${targetName} (Live DB):**\n\n${itemLines.join('\n')}`,
          toolUsed: 'table_order_lookup',
          data: { tableId: targetId, tableName: targetName, itemCount: collectedItems.length, items: collectedItems },
        };
      }
    }

    // Trường hợp A: Tra cứu hóa đơn gần nhất của một bàn cụ thể
    if (isInvoiceLookup) {
      const resolvedTbl = resolveTableFromMessage(params.message, activeTableInfos, inactiveTableInfos);
      const matchedTable = resolvedTbl?.table
        ? allTables.find((t) => String(t.IDBAN || '').trim() === resolvedTbl.table!.id)
        : undefined;

      if (resolvedTbl?.isNotFound) {
        return {
          matched: true,
          action: 'qa',
          message: `⚠️ Không tìm thấy bàn "${resolvedTbl.requestedName}" trong hệ thống.`,
          toolUsed: 'table_order_lookup',
        };
      }

      if (matchedTable) {
        const tableInvoices = allInvoices
          .filter((inv) => String(inv.IDBAN || '') === String(matchedTable.IDBAN || ''))
          .sort((a, b) => {
            const da = parseInvoiceDate(a['Ngày'])?.getTime() || 0;
            const db = parseInvoiceDate(b['Ngày'])?.getTime() || 0;
            return db - da;
          });

        if (tableInvoices.length === 0) {
          return {
            matched: true,
            action: 'qa',
            message: `🧾 **${matchedTable['Tên bàn']}** hiện chưa có hóa đơn nào trong lịch sử hệ thống.`,
            toolUsed: 'table_order_lookup',
          };
        }

        const latest = tableInvoices[0];
        return {
          matched: true,
          action: 'qa',
          message: [
            `🧾 **Hóa đơn gần nhất của ${matchedTable['Tên bàn']}:**`,
            `• **Mã hóa đơn:** \`${latest.IDHOADON}\``,
            `• **Thời gian:** ${latest['Ngày'] || 'Chưa rõ'}`,
            `• **Tổng tiền:** ${formatVnd(parseNumber(latest['Tổng tiền']))}`,
            `• **Thu ngân:** ${latest['Nhân viên'] || 'Chưa rõ'}`,
            `• **Trạng thái:** ${latest['Trạng thái'] || 'Chưa rõ'} (${latest['Trạng thái sự dụng bàn'] || '—'})`,
            '\n👉 Xem chi tiết tại [Lịch sử Đơn hàng](/orders).',
          ].join('\n'),
          toolUsed: 'table_order_lookup',
          data: { latestInvoice: latest },
        };
      }
    }

    // Hợp nhất trạng thái các bàn đang có đơn / đang phục vụ từ 3 nguồn thật: pos_cart_drafts, pos_orders, DSBAN
    const occupiedMap = new Map<
      string,
      { tableId: string; tableName: string; area: string; itemCount: number; subtotal: number; sourceLabels: string[] }
    >();

    const upsertOccupied = (
      rawId: string,
      fallbackName: string,
      itemCount: number,
      subtotal: number,
      sourceLabel: string
    ) => {
      const id = String(rawId || '').trim();
      if (!id) return;
      const meta = tableMetaMap.get(id);
      const tableName = String(meta?.['Tên bàn'] || fallbackName || id).trim();
      const area = String(meta?.['Khu vực'] || '').trim();
      const existing = occupiedMap.get(id);
      if (existing) {
        existing.itemCount = Math.max(existing.itemCount, itemCount);
        existing.subtotal = Math.max(existing.subtotal, subtotal);
        if (!existing.sourceLabels.includes(sourceLabel)) {
          existing.sourceLabels.push(sourceLabel);
        }
      } else {
        occupiedMap.set(id, {
          tableId: id,
          tableName,
          area,
          itemCount,
          subtotal,
          sourceLabels: [sourceLabel],
        });
      }
    };

    for (const draft of allDrafts) {
      const cartItems = Array.isArray(draft.cart) ? draft.cart : [];
      if (cartItems.length === 0) continue;
      const qty = cartItems.reduce((sum: number, it: any) => sum + Math.max(1, Number(it?.quantity || 1)), 0);
      const amt = cartItems.reduce(
        (sum: number, it: any) => sum + Number(it?.price || 0) * Math.max(1, Number(it?.quantity || 1)),
        0
      );
      upsertOccupied(String(draft.table_id || ''), String(draft.table_id || ''), qty, amt, 'Giỏ POS');
    }

    for (const ord of allPosOrders) {
      const paySt = normalizeErpText(String(ord.payment_status || ''));
      const ordSt = normalizeErpText(String(ord.order_status || ''));
      if (paySt !== 'unpaid') continue;
      if (ordSt === 'cancelled' || ordSt === 'rejected' || ordSt === 'completed') continue;
      const ordItems = Array.isArray(ord.items) ? ord.items : [];
      const qty = ordItems.reduce((sum: number, it: any) => sum + Math.max(1, Number(it?.quantity || 1)), 0);
      const amt = parseNumber(ord.total_amount);
      upsertOccupied(
        String(ord.table_id || ''),
        String(ord.table_name || ord.table_id || ''),
        qty,
        amt,
        ordSt === 'awaiting_confirmation' ? 'Đơn QR chờ duyệt' : 'Đơn đang phục vụ'
      );
    }

    for (const t of allTables) {
      const st = normalizeErpText(String(t['Trạng thái'] || ''));
      const usageSt = normalizeErpText(String(t['Trạng thái sử dụng'] || ''));
      if (st.includes('dang su dung') || st.includes('co khach') || usageSt.includes('dang su dung')) {
        upsertOccupied(String(t.IDBAN || ''), String(t['Tên bàn'] || ''), 0, 0, 'Trạng thái bàn');
      }
    }

    for (const inv of allInvoices) {
      if (isCancelledInvoice(inv)) continue;
      const st = normalizeErpText(String(inv['Trạng thái'] || ''));
      const tblSt = normalizeErpText(String(inv['Trạng thái sự dụng bàn'] || ''));
      if (st.includes('chua thanh toan') || tblSt.includes('dang su dung')) {
        if (inv.IDBAN) {
          upsertOccupied(
            String(inv.IDBAN),
            String(inv.IDBAN),
            0,
            parseNumber(inv['Tổng tiền']),
            'Hóa đơn chưa thanh toán'
          );
        }
      }
    }

    const occupiedList = Array.from(occupiedMap.values());

    // Tách tên khu vực & số người nếu người dùng hỏi (vd: "khu vườn", "cho 6 người")
    let areaFilter = '';
    const areaMatch = normMsg.match(
      /(?:khu vuc|khu|tang)\s+([a-z0-9\s]+?)(?:\s+(?:con|co|khong|nao|trong|bay gio|hien tai|cho)|$)/
    );
    if (areaMatch && areaMatch[1]) {
      areaFilter = areaMatch[1].trim();
    }
    const partySizeMatch = normMsg.match(/(\d+)\s*(?:nguoi|khach|cho)/);
    const requestedCapacity = partySizeMatch ? Math.max(1, Number(partySizeMatch[1])) : 0;

    const emptyTables = allTables
      .filter((t: Record<string, any>) => {
        const id = String(t.IDBAN || '').trim();
        const name = normalizeErpText(String(t['Tên bàn'] || ''));
        if (name.includes('mua ve') || name.includes('mang ve')) return false;
        if (occupiedMap.has(id)) return false;

        if (areaFilter) {
          const area = normalizeErpText(String(t['Khu vực'] || t['Ghi chú'] || t['Tên bàn'] || ''));
          if (!area.includes(areaFilter)) return false;
        }
        if (requestedCapacity > 0) {
          const cap = Number(t['Sức chứa tối đa'] || 4) || 4;
          if (cap < requestedCapacity) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (requestedCapacity > 0) {
          const capA = Number(a['Sức chứa tối đa'] || 4) || 4;
          const capB = Number(b['Sức chứa tối đa'] || 4) || 4;
          return capA - capB;
        }
        return String(a['Tên bàn'] || '').localeCompare(String(b['Tên bàn'] || ''), 'vi');
      });

    // Trường hợp B: Hỏi bàn nào đang có đơn / đang có khách / tình trạng các bàn
    if (isOccupiedLookup) {
      const lines: string[] = [];
      if (occupiedList.length === 0) {
        lines.push('🟢 Hiện tại **chưa có bàn nào đang mở đơn** trên POS.');
      } else {
        lines.push(`🟡 **Có ${occupiedList.length} bàn đang có đơn / đang phục vụ:**`);
        for (const item of occupiedList.slice(0, 12)) {
          const areaTag = item.area ? ` (${item.area})` : '';
          const qtyTag = item.itemCount > 0 ? ` — **${item.itemCount} món**` : '';
          const amtTag = item.subtotal > 0 ? ` · Tạm tính **${formatVnd(item.subtotal)}**` : '';
          lines.push(`• **${item.tableName}**${areaTag}${qtyTag}${amtTag} _[${item.sourceLabels.join(', ')}]_`);
        }
      }

      if (emptyTables.length > 0) {
        const suggested = emptyTables
          .slice(0, 3)
          .map((t) => `**${t['Tên bàn']}**${t['Khu vực'] ? ` (${t['Khu vực']})` : ''}`)
          .join(', ');
        lines.push(`\n🪑 **Bàn đang trống (${emptyTables.length} bàn):** Gợi ý nhanh ${suggested}.`);
      }

      lines.push('\n👉 Xem và thao tác tại [Máy bán hàng POS](/pos) hoặc [Quản lý Bàn](/tables).');
      return {
        matched: true,
        action: 'qa',
        message: lines.join('\n'),
        toolUsed: 'table_order_lookup',
        data: {
          occupiedCount: occupiedList.length,
          occupiedTables: occupiedList,
          emptyCount: emptyTables.length,
        },
      };
    }

    // Trường hợp C: Lọc & đề xuất bàn trống (theo khu vực / sức chứa)
    const areaLabel = areaFilter ? ` tại khu vực "${areaFilter}"` : '';
    const capLabel = requestedCapacity > 0 ? ` cho ${requestedCapacity} người` : '';
    if (emptyTables.length === 0) {
      return {
        matched: true,
        action: 'qa',
        message: `🪑 Hiện không tìm thấy bàn trống nào${areaLabel}${capLabel}. Đang có **${occupiedList.length}** bàn phục vụ.\n\n👉 Kiểm tra sơ đồ tại [Quản lý Bàn](/tables).`,
        toolUsed: 'table_order_lookup',
        data: { emptyCount: 0, occupiedCount: occupiedList.length },
      };
    }

    const topRecommended = emptyTables.slice(0, 3).map((t: Record<string, any>) => {
      const area = t['Khu vực'] ? ` · Khu ${t['Khu vực']}` : '';
      const cap = t['Sức chứa tối đa'] ? ` · ${t['Sức chứa tối đa']} chỗ` : '';
      return `**${t['Tên bàn']}**${area}${cap}`;
    });

    const listed = emptyTables
      .slice(0, 12)
      .map((t: Record<string, any>) => {
        const area = t['Khu vực'] ? ` (${t['Khu vực']})` : '';
        return `**${t['Tên bàn']}**${area}`;
      })
      .join(', ');

    const more = emptyTables.length > 12 ? ` và ${emptyTables.length - 12} bàn khác` : '';
    const lines = [
      `🪑 **Hiện có ${emptyTables.length} bàn đang trống${areaLabel}${capLabel}:** ${listed}${more}.`,
    ];
    if (isSuggestEmptyLookup || emptyTables.length > 0) {
      lines.push(`✨ **Đề xuất chọn ngay:** ${topRecommended.join(' | ')}.`);
    }
    if (occupiedList.length > 0) {
      lines.push(`🟡 Bàn đang có đơn (${occupiedList.length}): ${occupiedList.map((o) => o.tableName).join(', ')}.`);
    }
    lines.push('\n👉 Mở bàn nhanh tại [Máy bán hàng POS](/pos) hoặc [Sơ đồ Bàn](/tables).');

    return {
      matched: true,
      action: 'qa',
      message: lines.join('\n'),
      toolUsed: 'table_order_lookup',
      data: { emptyCount: emptyTables.length, occupiedCount: occupiedList.length },
    };
  } catch {
    return {
      matched: true,
      action: 'qa',
      message: '⚠️ Không thể kiểm tra trạng thái bàn trực tiếp lúc này. Vui lòng xem tại [Sơ đồ Bàn](/tables).',
      toolUsed: 'table_order_lookup',
    };
  }
}

// ============================================================================
// Tool 8: Shift Summary ("Tóm tắt tình hình ca hôm nay")
// ============================================================================

export async function getShiftSummary(params: {
  userRole?: string;
  isAdmin?: boolean;
  supabaseAdmin?: any | null;
  tables?: TableInfo[];
}): Promise<LiveErpToolResult> {
  if (!params.supabaseAdmin) {
    return {
      matched: true,
      action: 'qa',
      message:
        '⚠️ Chưa kết nối được cơ sở dữ liệu trực tiếp để tóm tắt ca làm việc. Vui lòng xem tổng quan tại [Báo cáo & Thống kê](/reports).',
      toolUsed: 'shift_summary',
    };
  }

  const canViewRevenue = isManagerRole(params.userRole, params.isAdmin);

  const [revRes, kdsRes, invRes, tableRes] = await Promise.all([
    canViewRevenue ? getRevenueAnalytics(params) : Promise.resolve(null),
    getLiveKdsStatus({ supabaseAdmin: params.supabaseAdmin }),
    getInventoryAndLowStock({ supabaseAdmin: params.supabaseAdmin }),
    getTableAndOrderLookup({ message: 'ban trong', supabaseAdmin: params.supabaseAdmin, tables: params.tables }),
  ]);

  const todayRevenue = Number(revRes?.data?.todayRevenue || 0);
  const todayCount = Number(revRes?.data?.todayCount || 0);
  const kdsActive = Number(kdsRes.data?.activeCount || 0);
  const lowStockCount = Number(invRes.data?.lowStockCount || 0);
  const emptyTables = Number(tableRes.data?.emptyCount || 0);
  const occupiedTables = Number(tableRes.data?.occupiedCount || 0);

  const lines = ['📋 **Tóm tắt Tình hình Ca Hôm nay (Live DB):**'];
  if (canViewRevenue) {
    lines.push(`• 💰 **Doanh thu hôm nay:** ${formatVnd(todayRevenue)} (${todayCount} hóa đơn)`);
  } else {
    lines.push('• 💰 **Doanh thu:** *Ẩn theo phân quyền Thu ngân (chỉ Quản lý/Admin xem được)*');
  }
  lines.push(`• 🪑 **Tình trạng bàn:** **${occupiedTables}** bàn đang có khách · **${emptyTables}** bàn đang trống`);
  lines.push(`• 👨‍🍳 **Hàng đợi Bếp / QR:** **${kdsActive}** đơn đang chờ pha chế/duyệt`);
  lines.push(
    lowStockCount > 0
      ? `• 📦 **Cảnh báo kho:** ⚠️ Có **${lowStockCount}** nguyên liệu sắp hết (dưới ngưỡng cảnh báo)`
      : '• 📦 **Tình trạng kho:** ✅ Ổn định, chưa có nguyên liệu dưới ngưỡng cảnh báo'
  );
  lines.push('\n👉 Đi nhanh: [POS Bán hàng](/pos) · [Bếp KDS](/kitchen) · [Kho hàng](/inventory)');

  return {
    matched: true,
    action: 'qa',
    message: lines.join('\n'),
    toolUsed: 'shift_summary',
    data: { todayRevenue, todayCount, occupiedTables, emptyTables, kdsActive, lowStockCount },
  };
}

// ============================================================================
// Tool 9: Live Menu Price Analytics ("Món nào giá cao nhất / thấp nhất?")
// ============================================================================

export function getMenuPriceAnalytics(params: {
  message: string;
  catalog?: CatalogProduct[];
}): LiveErpToolResult | null {
  const catalog = params.catalog || [];
  if (catalog.length === 0) return null;

  const normMsg = normalizeErpText(params.message);
  const isLowest = /(thap nhat|re nhat|it tien nhat)/i.test(normMsg);
  const sorted = [...catalog]
    .filter((p) => p.price > 0)
    .sort((a, b) => (isLowest ? a.price - b.price : b.price - a.price));

  if (sorted.length === 0) return null;

  const top5 = sorted.slice(0, 5);
  const heading = isLowest
    ? '🏷️ **Top 5 Món Giá Thấp Nhất (Menu Live):**'
    : '💎 **Top 5 Món Giá Cao Nhất (Menu Live):**';

  const lines = [
    heading,
    ...top5.map(
      (p, idx) =>
        `${idx + 1}. **${p.name}**${p.category ? ` (${p.category})` : ''} — **${formatVnd(p.price)}**`
    ),
    `\n📌 Tổng số món đang phục vụ: **${catalog.length} món**. Quản lý menu tại [Danh mục Sản phẩm](/menu/products).`,
  ];

  return {
    matched: true,
    action: 'qa',
    message: lines.join('\n'),
    toolUsed: 'menu_price_analytics',
    data: { items: top5 },
  };
}

// ============================================================================
// Unified Live ERP Dispatcher
// ============================================================================

/**
 * Tự động nhận diện ý định truy vấn dữ liệu ERP trực tiếp (Live DB) và thực thi công cụ tương ứng.
 * Trả về `null` nếu câu hỏi không phải truy vấn ERP (để chuyển sang Rule Engine / RAG / Gemini).
 */
export async function tryExecuteLiveErpQuery(
  params: LiveErpQueryParams
): Promise<LiveErpToolResult | null> {
  const norm = normalizeErpText(params.message);
  if (!norm) return null;

  // Bỏ qua nếu là câu hỏi hướng dẫn sử dụng ("cách xem...", "làm sao để...", "hướng dẫn...")
  if (/^(cach |lam sao |huong dan |o dau |vao dau |tai sao )/.test(norm)) {
    return null;
  }

  // 1. Tóm tắt tình hình ca hôm nay
  if (
    /(tom tat.*ca|tinh hinh ca|tong quan ca|tinh hinh quan hom nay|bao cao nhanh ca|ca hom nay the nao)/i.test(
      norm
    )
  ) {
    if (!params.supabaseAdmin) return null;
    return getShiftSummary(params);
  }

  // 2. Món nào giá cao nhất / thấp nhất (chạy được ngay bằng live catalog, không cần supabaseAdmin)
  if (
    /(mon nao gia cao nhat|mon dat nhat|gia ban cao nhat|mon nao gia thap nhat|mon re nhat|gia thap nhat)/i.test(
      norm
    )
  ) {
    return getMenuPriceAnalytics({ message: params.message, catalog: params.catalog });
  }

  // 3. Hàng đợi bếp KDS / Đơn nào đang chờ lâu nhất
  if (
    /(don nao.*cho lau nhat|cho lau nhat|bep con may don|hang doi bep|don dang cho pha|don qr.*cho|tinh trang bep|kds.*don)/i.test(
      norm
    )
  ) {
    if (!params.supabaseAdmin) return null;
    return getLiveKdsStatus({ supabaseAdmin: params.supabaseAdmin });
  }

  // 4. Top món bán chạy nhất
  if (
    /(top.*ban chay|mon.*ban chay|ban chay nhat|best seller|bestseller|san pham ban chay)/i.test(
      norm
    )
  ) {
    if (!params.supabaseAdmin) return null;
    return getTopSellingProducts({ supabaseAdmin: params.supabaseAdmin, limit: 5 });
  }

  // 5. Doanh thu hôm nay / theo nhân viên (RBAC Manager/Admin)
  if (
    /(doanh thu hom nay|doanh thu ngay|tong doanh thu|doanh thu theo nhan vien|hom nay ban duoc bao nhieu|so sanh doanh thu)/i.test(
      norm
    )
  ) {
    if (!isManagerRole(params.userRole, params.isAdmin)) {
      return getRevenueAnalytics(params);
    }
    if (!params.supabaseAdmin) return null;
    return getRevenueAnalytics(params);
  }

  // 6. Tồn kho & Nguyên liệu sắp hết
  if (
    /(sap het|canh bao ton kho|nguyen lieu.*het|ton kho thap|kiem tra ton kho|kho con gi|hang sap het)/i.test(
      norm
    )
  ) {
    if (!params.supabaseAdmin) return null;
    return getInventoryAndLowStock({ supabaseAdmin: params.supabaseAdmin });
  }

  // 7. Giá vốn (COGS) & Định mức BOM trực tiếp
  if (
    /(gia von|cogs\b|bien loi nhuan|loi nhuan gop|chi phi nguyen lieu)/i.test(norm)
  ) {
    if (!isManagerRole(params.userRole, params.isAdmin)) {
      return getBomAndCogsAnalysis(params);
    }
    if (!params.supabaseAdmin) return null;
    return getBomAndCogsAnalysis(params);
  }

  // 8. Khách hàng công nợ cao nhất / Khách VIP tích điểm
  if (
    /(cong no cao nhat|khach.*cong no|khach nao.*no|danh sach no|khach vip|diem tich luy cao nhat|khach hang than thiet|chi tieu cao nhat)/i.test(
      norm
    )
  ) {
    if (!params.supabaseAdmin) return null;
    return getCustomerAndDebtSummary({
      message: params.message,
      supabaseAdmin: params.supabaseAdmin,
    });
  }

  // 9. Bàn đang có đơn, bàn trống, giỏ hàng/món của bàn, đề xuất bàn hoặc tra cứu hóa đơn gần nhất của một bàn
  if (
    /(ban trong|con ban nao|ban nao trong|ban nao.*(co don|dang co don|co khach|dang ngoi|dang mo|dang phuc vu|ban)|danh sach ban.*(co don|trong|mo)|co don.*ban nao|tinh trang.*ban|trang thai.*ban|(de xuat|goi y|chon|tim).*ban|ban.*(\d+)\s*nguoi|hoa don.*ban \d+|don gan nhat.*ban \d+|bill.*ban \d+|(?:kiem tra gio hang|xem don|xem gio hang|dang co mon gi|co mon gi).*\b(?:ban|sofa|phong vip|quay bar)\b|\b(?:ban|sofa|phong vip|quay bar)\s*[a-z0-9\s]*\s*(?:dang co mon gi|goi mon gi|co mon gi|co don gi))/i.test(
      norm
    )
  ) {
    if (!params.supabaseAdmin) return null;
    return getTableAndOrderLookup({
      message: params.message,
      supabaseAdmin: params.supabaseAdmin,
      tables: params.tables,
    });
  }

  return null;
}
