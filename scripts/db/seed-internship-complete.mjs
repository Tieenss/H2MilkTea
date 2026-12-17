import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(rootDir, '.env.local'), quiet: true });

// ============================================================================
// 1. SAFETY GATE — CHỈ CHO PHÉP CHẠY TRÊN DB THÍ NGHIỆM / BÁO CÁO
// ============================================================================
const FORBIDDEN_REFS = ['yeblrlzyellcawfleeox', 'uhnrkyzicqhozwlimvew'];
const DEFAULT_ALLOWED_REF = 'qhvgvoisewsssoouuinq';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const refMatch = supabaseUrl.match(/https:\/\/([a-z0-9-]+)\.supabase\.co/i);
const currentRef = refMatch ? refMatch[1] : null;

const allowArg = process.argv.find((a) => a.startsWith('--allow-ref='));
const allowedRef = allowArg ? allowArg.split('=')[1].trim() : DEFAULT_ALLOWED_REF;

if (!currentRef || FORBIDDEN_REFS.includes(currentRef)) {
  console.error(`🚨 BẢO VỆ AN TOÀN: CẤM TUYỆT ĐỐI chạy seed trên DB Production [${currentRef}]!`);
  process.exit(1);
}
if (currentRef !== allowedRef) {
  console.error(`🚨 BẢO VỆ AN TOÀN: Ref hiện tại [${currentRef}] khác ref cho phép [${allowedRef}]. Dùng --allow-ref=<ref> nếu thực sự chạy trên DB thí nghiệm mới.`);
  process.exit(1);
}
if (!serviceRoleKey) {
  console.error('❌ Thiếu SUPABASE_SERVICE_ROLE_KEY trong .env.local');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const ALL_TABLES = [
  'DSNV',
  'DSBAN',
  'DMHH',
  'KHACHHANG',
  'NHACUNGCAP',
  'NGUYENLIEU',
  'CAUHINH',
  'HOADON',
  'HOADONDETAIL',
  'NHAPXUATKHO',
  'KIEMKEKHO',
  'KHO_LEDGER',
  'pos_orders',
  'pos_cart_drafts',
  'app_settings',
  'ai_audit_logs',
  'support_feedbacks',
  'auth_otp_codes',
  'sepay_processed_transactions',
];

// ============================================================================
// 2. SEEDED PRNG & VN TIME HELPERS (UTC+7)
// ============================================================================
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261217);
const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const pad2 = (n) => String(n).padStart(2, '0');

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function getVnComponents(utcMs) {
  const d = new Date(utcMs + VN_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    dow: d.getUTCDay(), // 0 = CN, 6 = T7
    hours: d.getUTCHours(),
    minutes: d.getUTCMinutes(),
    seconds: d.getUTCSeconds(),
  };
}

function makeVnEpochMs(daysAgo, hours, minutes, seconds = 0, nowMs = Date.now()) {
  const nowVn = getVnComponents(nowMs);
  const midnightVnAsUtc = Date.UTC(nowVn.year, nowVn.month - 1, nowVn.day, 0, 0, 0);
  const targetVnAsUtc = midnightVnAsUtc - daysAgo * 86400000 + ((hours * 60 + minutes) * 60 + seconds) * 1000;
  return targetVnAsUtc - VN_OFFSET_MS;
}

function formatVnIso(utcMs) {
  const c = getVnComponents(utcMs);
  return `${c.year}-${pad2(c.month)}-${pad2(c.day)}T${pad2(c.hours)}:${pad2(c.minutes)}:${pad2(c.seconds)}+07:00`;
}

function formatVnDateOnly(utcMs) {
  const c = getVnComponents(utcMs);
  return `${pad2(c.day)}/${pad2(c.month)}/${c.year}`;
}

function makeUuidLike(prefixHex, n) {
  const hex = String(n.toString(16)).padStart(12, '0');
  return `${prefixHex.slice(0, 8)}-0000-4000-8000-${hex}`;
}

// ============================================================================
// 3. SUPABASE BATCH HELPERS
// ============================================================================
async function fetchAllRows(table) {
  const rows = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase.from(table).select('*').range(from, from + pageSize - 1);
    if (error) throw new Error(`Lỗi đọc bảng ${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function clearTable(table, pkCol) {
  const { error } = await supabase.from(table).delete().not(pkCol, 'is', null);
  if (error) throw new Error(`Lỗi xóa bảng ${table}: ${error.message}`);
}

async function insertInBatches(table, rows, batchSize = 150) {
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const { error } = await supabase.from(table).insert(chunk);
    if (error) {
      throw new Error(`Lỗi insert batch ${table} (offset ${i}): ${error.message}`);
    }
  }
}

async function upsertInBatches(table, rows, onConflict, batchSize = 100) {
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict });
    if (error) {
      throw new Error(`Lỗi upsert batch ${table} (offset ${i}): ${error.message}`);
    }
  }
}

// ============================================================================
// 4. BACKUP AUTOMATICALLY BEFORE WRITE
// ============================================================================
async function createPreSeedBackup() {
  const backupDir = path.join(rootDir, 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const now = new Date();
  const c = getVnComponents(now.getTime());
  const stamp = `${c.year}${pad2(c.month)}${pad2(c.day)}-${pad2(c.hours)}${pad2(c.minutes)}${pad2(c.seconds)}`;
  const backupPath = path.join(backupDir, `pre-seed-internship-${stamp}.json`);

  const tablesData = {};
  const counts = {};
  for (const t of ALL_TABLES) {
    const rows = await fetchAllRows(t);
    tablesData[t] = rows;
    counts[t] = rows.length;
  }

  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        meta: {
          projectRef: currentRef,
          createdAt: now.toISOString(),
          purpose: 'Pre-seed automatic backup before 90-day internship complete seed',
          counts,
        },
        tables: tablesData,
      },
      null,
      2
    ),
    'utf8'
  );

  return { backupPath, tablesData, counts };
}

// ============================================================================
// 5. MAIN SEED LOGIC
// ============================================================================
async function main() {
  console.log(`\n======================================================================`);
  console.log(` H2 MILKTEA — SEED DATABASE BÁO CÁO THỰC TẬP & ĐỒ ÁN (90 NGÀY)`);
  console.log(` Target Supabase Ref: [${currentRef}]`);
  console.log(`======================================================================\n`);

  console.log('1/7 💾 Đang backup toàn bộ 19 bảng trước khi thay đổi dữ liệu...');
  const { backupPath, tablesData, counts: beforeCounts } = await createPreSeedBackup();
  console.log(`   ✅ Đã lưu backup tại: ${path.relative(rootDir, backupPath)}`);
  console.log(`   📊 Trước khi seed: HOADON=${beforeCounts.HOADON}, KHACHHANG=${beforeCounts.KHACHHANG}, NHAPXUATKHO=${beforeCounts.NHAPXUATKHO}, KHO_LEDGER=${beforeCounts.KHO_LEDGER}`);

  const nowMs = Date.now();
  const dmhh = tablesData.DMHH || [];
  const dsban = tablesData.DSBAN || [];
  const dsnvExisting = tablesData.DSNV || [];
  const nguyenlieu = tablesData.NGUYENLIEU || [];
  const cauhinhExisting = tablesData.CAUHINH || [];

  if (dmhh.length === 0 || dsban.length === 0 || nguyenlieu.length === 0) {
    throw new Error('Master data (DMHH/DSBAN/NGUYENLIEU) đang trống — không thể seed giao dịch.');
  }

  // --------------------------------------------------------------------------
  // 2/7. Chuẩn hóa Master Data: DSNV, DSBAN, NHACUNGCAP, CAUHINH
  // --------------------------------------------------------------------------
  console.log('\n2/7 🧩 Đang chuẩn hóa Master Data (DSNV, DSBAN, NHACUNGCAP, CAUHINH)...');

  const extraStaff = [
    {
      _RowNumber: String(dsnvExisting.length + 10),
      username: 'quanly1',
      password: null,
      'Họ và Tên': 'Lê Minh Quân',
      'Chức vụ': 'Quản lý cửa hàng',
      Phòng: 'Quản lý',
      'Phân quyền': 'Quản lý',
      Email: 'quanly1@h2milktea.vn',
      Image: '',
      'Quyền View': 'Trang chủ, POS & Bán hàng, Màn hình Bếp / Pha chế, Báo cáo, Kho hàng, Nhân viên, Khách hàng',
      'Số điện thoại': '0912345678',
      'Địa chỉ': 'Quận 1, TP.HCM',
      'Ngày sinh': '14/05/1996',
      'Ngày vào làm': '10/03/2025',
      'Ghi chú': 'Quản lý vận hành ca — phụ trách đối soát hủy đơn & kiểm kho',
    },
    {
      _RowNumber: String(dsnvExisting.length + 11),
      username: 'thungan2',
      password: null,
      'Họ và Tên': 'Nguyễn Thảo Vy',
      'Chức vụ': 'Thu ngân ca chiều',
      Phòng: 'Vận hành',
      'Phân quyền': 'Thu ngân',
      Email: 'thungan2@h2milktea.vn',
      Image: '',
      'Quyền View': 'Trang chủ, POS & Bán hàng, Đơn hàng, Khách hàng',
      'Số điện thoại': '0938765432',
      'Địa chỉ': 'Quận 3, TP.HCM',
      'Ngày sinh': '22/08/2001',
      'Ngày vào làm': '01/06/2025',
      'Ghi chú': 'Nhân viên thu ngân ca chiều & tối',
    },
    {
      _RowNumber: String(dsnvExisting.length + 12),
      username: 'phache2',
      password: null,
      'Họ và Tên': 'Phạm Hoàng Nam',
      'Chức vụ': 'Pha chế trưởng',
      Phòng: 'Vận hành',
      'Phân quyền': 'Pha chế',
      Email: 'phache2@h2milktea.vn',
      Image: '',
      'Quyền View': 'Trang chủ, POS & Bán hàng, Màn hình Bếp / Pha chế, Kho hàng',
      'Số điện thoại': '0977112233',
      'Địa chỉ': 'Quận Bình Thạnh, TP.HCM',
      'Ngày sinh': '03/11/1999',
      'Ngày vào làm': '15/04/2025',
      'Ghi chú': 'Phụ trách quầy pha chế & định mức BOM',
    },
  ];
  await upsertInBatches('DSNV', extraStaff, 'username');

  // Chuẩn hóa ảnh cho DMHH nếu đang dùng URL placeholder.com (BUG-15)
  const fallbackImgByCategory = {
    'Sinh tố':
      dmhh.find((p) => String(p['Loại sản phẩm'] || '').includes('Trà trái cây') && String(p['Hình ảnh'] || '').startsWith('https://res.cloudinary.com'))?.['Hình ảnh'] ||
      'https://images.unsplash.com/photo-1553530666-ba11a7da3888?w=400&h=400&fit=crop&crop=center',
    'Ăn vặt': 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=400&h=400&fit=crop&crop=center',
    'Bánh ngọt': 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=400&h=400&fit=crop&crop=center',
  };
  const fallbackDefaultDrinkImg =
    dmhh.find((p) => String(p['Hình ảnh'] || '').startsWith('https://res.cloudinary.com'))?.['Hình ảnh'] ||
    'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop&crop=center';
  const dmhhImgUpdates = [];
  for (const prod of dmhh) {
    const img = String(prod['Hình ảnh'] || '').trim();
    if (!img || img.includes('placeholder.com')) {
      const cat = String(prod['Loại sản phẩm'] || '').trim();
      const nextImg = fallbackImgByCategory[cat] || fallbackDefaultDrinkImg;
      prod['Hình ảnh'] = nextImg;
      dmhhImgUpdates.push({ ...prod, 'Hình ảnh': nextImg });
    }
  }
  if (dmhhImgUpdates.length > 0) {
    await upsertInBatches('DMHH', dmhhImgUpdates, 'IDSP');
  }

  // Cập nhật Khu vực chuẩn cho toàn bộ DSBAN (ưu tiên hậu tố khu vực trước số bàn)
  const dsbanUpdates = dsban.map((b) => {
    const name = String(b['Tên bàn'] || '');
    const lower = name.toLowerCase();
    let area = 'Tầng 1';
    if (lower.includes('tầng 2') || lower.includes('tang 2')) area = 'Tầng 2';
    else if (lower.includes('ngoài trời') || lower.includes('sân') || lower.includes('vườn')) area = 'Ngoài trời';
    else if (lower.includes('phòng') || lower.includes('vip')) area = 'Phòng VIP';
    else if (lower.includes('quầy') || lower.includes('bar')) area = 'Quầy bar';
    else if (lower.includes('mang về') || lower.includes('mua về') || lower.includes('takeaway')) area = 'Mang về';
    else {
      const m = name.match(/(\d+)/);
      if (m && Number(m[1]) >= 11) area = 'Tầng 2';
    }
    b['Khu vực'] = area;
    return { ...b, 'Khu vực': area };
  });
  await upsertInBatches('DSBAN', dsbanUpdates, 'IDBAN');

  // 6 Nhà cung cấp F&B thực tế
  const suppliers = [
    {
      IDNhaCungCap: 'NCC001',
      TenNhaCungCap: 'Công ty TNHH Trà Đài Loan Hưng Phát',
      MaSoThue: '0314567890',
      DiaChi: '45 Nguyễn Công Trứ, Quận 1, TP.HCM',
      SoDienThoai: '028-3821-4567',
      Email: 'sales@hungphat-tea.vn',
      NguoiDaiDien: 'Trần Quốc Hưng',
      SoDienThoaiLienHe: '0903-456-789',
      EmailLienHe: 'hung.tran@hungphat-tea.vn',
      NgayHopTac: '15/01/2025',
      TrangThai: 'Đang hợp tác',
      GhiChu: 'Nhà cung cấp chính trà Oolong, hồng trà, trà xanh lài & bột kem béo',
      DanhGia: 4.8,
      ThoiGianGiaoHang: '1-2 ngày',
      PhuongThucThanhToan: 'Chuyển khoản 15 ngày',
      LichSuDatHang: [],
    },
    {
      IDNhaCungCap: 'NCC002',
      TenNhaCungCap: 'Công ty CP Sữa & Nguyên liệu Vinamilk Pro',
      MaSoThue: '0300588569',
      DiaChi: '10 Tân Trào, Phú Mỹ Hưng, Quận 7, TP.HCM',
      SoDienThoai: '028-5415-5555',
      Email: 'b2b@vinamilkpro.vn',
      NguoiDaiDien: 'Lê Thị Minh Ngọc',
      SoDienThoaiLienHe: '0918-222-333',
      EmailLienHe: 'ngoc.le@vinamilkpro.vn',
      NgayHopTac: '01/02/2025',
      TrangThai: 'Đang hợp tác',
      GhiChu: 'Cung cấp sữa tươi tiệt trùng, sữa đặc, kem béo thực vật & whipping cream',
      DanhGia: 4.9,
      ThoiGianGiaoHang: 'Giao trong ngày',
      PhuongThucThanhToan: 'Chuyển khoản 30 ngày',
      LichSuDatHang: [],
    },
    {
      IDNhaCungCap: 'NCC003',
      TenNhaCungCap: 'Công ty TNHH Trân châu & Topping Đại Phát',
      MaSoThue: '0312987654',
      DiaChi: 'KCN Tân Bình, Quận Tân Phú, TP.HCM',
      SoDienThoai: '028-3815-9988',
      Email: 'donhang@daiphattopping.vn',
      NguoiDaiDien: 'Nguyễn Hoàng Đại',
      SoDienThoaiLienHe: '0909-888-777',
      EmailLienHe: 'dai.nguyen@daiphattopping.vn',
      NgayHopTac: '10/02/2025',
      TrangThai: 'Đang hợp tác',
      GhiChu: 'Chuyên trân châu đen, trân châu trắng, thạch củ năng, pudding trứng',
      DanhGia: 4.6,
      ThoiGianGiaoHang: '2 ngày',
      PhuongThucThanhToan: 'Tiền mặt / Chuyển khoản',
      LichSuDatHang: [],
    },
    {
      IDNhaCungCap: 'NCC004',
      TenNhaCungCap: 'HTX Cà phê Robusta Cầu Đất',
      MaSoThue: '5800981234',
      DiaChi: 'Xuân Trường, Đà Lạt, Lâm Đồng (Kho Q. Bình Thạnh)',
      SoDienThoai: '0263-388-1122',
      Email: 'caphe@caudatfarm.vn',
      NguoiDaiDien: 'Vũ Đức Trọng',
      SoDienThoaiLienHe: '0987-654-321',
      EmailLienHe: 'trong.vu@caudatfarm.vn',
      NgayHopTac: '20/03/2025',
      TrangThai: 'Đang hợp tác',
      GhiChu: 'Cà phê hạt Robusta & Arabica rang mộc cho dòng Cafe truyền thống & máy pha',
      DanhGia: 4.9,
      ThoiGianGiaoHang: '2-3 ngày',
      PhuongThucThanhToan: 'Chuyển khoản khi nhận hàng',
      LichSuDatHang: [],
    },
    {
      IDNhaCungCap: 'NCC005',
      TenNhaCungCap: 'Công ty TNHH Siro & Trái cây Nhiệt đới VN',
      MaSoThue: '0315667788',
      DiaChi: '88 Lũy Bán Bích, Quận Tân Phú, TP.HCM',
      SoDienThoai: '028-3961-2345',
      Email: 'sales@tropicalsyrup.vn',
      NguoiDaiDien: 'Phạm Bảo Trâm',
      SoDienThoaiLienHe: '0933-444-555',
      EmailLienHe: 'tram.pham@tropicalsyrup.vn',
      NgayHopTac: '05/04/2025',
      TrangThai: 'Đang hợp tác',
      GhiChu: 'Siro Monin/Torani, đào ngâm, vải ngâm, mứt dâu & trái cây tươi theo mùa',
      DanhGia: 4.5,
      ThoiGianGiaoHang: '1-2 ngày',
      PhuongThucThanhToan: 'Chuyển khoản 15 ngày',
      LichSuDatHang: [],
    },
    {
      IDNhaCungCap: 'NCC006',
      TenNhaCungCap: 'Công ty TNHH Bao bì Xanh F&B',
      MaSoThue: '0316112299',
      DiaChi: 'KCN Sóng Thần 2, Dĩ An, Bình Dương',
      SoDienThoai: '0274-379-8899',
      Email: 'cskh@baobixanhfb.vn',
      NguoiDaiDien: 'Đỗ Văn Minh',
      SoDienThoaiLienHe: '0911-223-344',
      EmailLienHe: 'minh.do@baobixanhfb.vn',
      NgayHopTac: '01/05/2025',
      TrangThai: 'Đang hợp tác',
      GhiChu: 'Ly nhựa PP/PET in logo, màng ép ly, ống hút giấy, túi mang về',
      DanhGia: 4.7,
      ThoiGianGiaoHang: '2-3 ngày',
      PhuongThucThanhToan: 'Chuyển khoản 30 ngày',
      LichSuDatHang: [],
    },
  ];

  // Chuẩn hóa CAUHINH để lấp đầy tên SP, tên NVL, đơn vị gốc & hệ số quy đổi bị null
  const dmhhById = new Map(dmhh.map((p) => [p.IDSP, p]));
  const nvlById = new Map(nguyenlieu.map((n) => [n.IDNguyenLieu, n]));
  const cauhinhUpdated = cauhinhExisting.map((c) => {
    const sp = dmhhById.get(c.IDSP);
    const nvl = nvlById.get(c.IDNguyenLieu);
    const qty = Number(c['Số lượng cần'] || 0);
    const factor = Number(c['Hệ số quy đổi'] || nvl?.['Hệ số quy đổi'] || 1) || 1;
    const baseUnit = c['Đơn vị gốc'] || nvl?.['Đơn vị tính'] || 'Kg';
    const usedUnit = c['Đơn vị sử dụng'] || nvl?.['Đơn vị cơ sở'] || baseUnit;
    let converted = Number(c['Số lượng quy đổi'] || 0);
    if (!converted && qty > 0) {
      converted = usedUnit === baseUnit ? qty : Number((qty / factor).toFixed(4));
    }
    return {
      ...c,
      'Tên sản phẩm': c['Tên sản phẩm'] || sp?.['Tên sản phẩm'] || c.IDSP,
      'Tên nguyên liệu': c['Tên nguyên liệu'] || nvl?.['Tên nguyên liệu'] || c.IDNguyenLieu,
      'Đơn vị sử dụng': usedUnit,
      'Đơn vị gốc': baseUnit,
      'Hệ số quy đổi': factor,
      'Số lượng quy đổi': converted,
      'Trạng thái': c['Trạng thái'] || 'Hoạt động',
      'Loại cấu hình': c['Loại cấu hình'] || 'Cơ bản',
      'Ngày tạo': c['Ngày tạo'] || formatVnIso(makeVnEpochMs(95, 9, 0, 0, nowMs)),
      'Ngày cập nhật': formatVnIso(makeVnEpochMs(1, 9, 0, 0, nowMs)),
    };
  });
  await upsertInBatches('CAUHINH', cauhinhUpdated, 'IDCauHinh');

  // --------------------------------------------------------------------------
  // 3/7. Dọn sạch dữ liệu giao dịch cũ (đúng thứ tự FK)
  // --------------------------------------------------------------------------
  console.log('\n3/7 🧹 Đang làm sạch dữ liệu giao dịch cũ (giữ nguyên DMHH, DSBAN, DSNV, app_settings)...');
  await clearTable('HOADONDETAIL', 'IDHOADONDETAIL');
  await clearTable('pos_orders', 'id');
  await clearTable('pos_cart_drafts', 'table_id');
  await clearTable('sepay_processed_transactions', 'tx_id');
  await clearTable('HOADON', 'IDHOADON');
  await clearTable('KHACHHANG', 'IDKHACHHANG');
  await clearTable('KHO_LEDGER', 'id');
  await clearTable('NHAPXUATKHO', 'IDGiaoDich');
  await clearTable('KIEMKEKHO', 'IDKiemKe');
  await clearTable('ai_audit_logs', 'id');
  await clearTable('support_feedbacks', 'id');
  await clearTable('NHACUNGCAP', 'IDNhaCungCap');

  // --------------------------------------------------------------------------
  // 4/7. Tạo 18 Khách hàng sạch + ~360 Hóa đơn + ~900 Chi tiết trong 90 ngày
  // --------------------------------------------------------------------------
  console.log('\n4/7 🧾 Đang sinh dữ liệu Bán hàng 90 ngày (HOADON, HOADONDETAIL, KHACHHANG, Sepay)...');

  const customerTemplates = [
    { id: 'KH001', name: 'Nguyễn Văn An', phone: '0901234567', email: 'nguyenvanan@gmail.com', gender: 'Nam', dob: '15/03/1995', addr: '123 Nguyễn Huệ, Q.1, TP.HCM', daysSinceCreated: 180, weight: 9, note: 'Khách quen buổi sáng, thích Cafe sữa đá' },
    { id: 'KH002', name: 'Trần Thị Bảo Ngọc', phone: '0912345670', email: 'baongoc.tran@gmail.com', gender: 'Nữ', dob: '22/07/1998', addr: '45 Lê Lợi, Q.1, TP.HCM', daysSinceCreated: 165, weight: 8, note: 'Ưa thích Trà sữa trân châu đường đen ít ngọt' },
    { id: 'KH003', name: 'Lê Minh Công', phone: '0938112233', email: 'minhcong.le@gmail.com', gender: 'Nam', dob: '09/11/1993', addr: '78 Pasteur, Q.3, TP.HCM', daysSinceCreated: 150, weight: 8, note: 'Thường đặt nhóm cho văn phòng' },
    { id: 'KH004', name: 'Phạm Thị Diệu Hiền', phone: '0987654123', email: 'dieuhien.pham@gmail.com', gender: 'Nữ', dob: '12/01/2000', addr: '210 Cách Mạng Tháng 8, Q.3, TP.HCM', daysSinceCreated: 135, weight: 6, note: 'Hay gọi Trà đào cam sả size L' },
    { id: 'KH005', name: 'Hoàng Văn Em', phone: '0909334455', email: 'hoangem@gmail.com', gender: 'Nam', dob: '04/05/1997', addr: '18 Võ Thị Sáu, Q.1, TP.HCM', daysSinceCreated: 120, weight: 7, note: 'Khách thân thiết cuối tuần' },
    { id: 'KH006', name: 'Vũ Thị Thu Giang', phone: '0944556677', email: 'thugiang.vu@gmail.com', gender: 'Nữ', dob: '29/09/2002', addr: '56 Nguyễn Đình Chiểu, Q.3, TP.HCM', daysSinceCreated: 110, weight: 5, note: 'Sinh viên quanh khu vực' },
    { id: 'KH007', name: 'Đặng Minh Hiếu', phone: '0977889900', email: 'minhhieu.dang@gmail.com', gender: 'Nam', dob: '17/12/1994', addr: '33 Hai Bà Trưng, Q.1, TP.HCM', daysSinceCreated: 84, weight: 5, note: 'Hay thanh toán chuyển khoản VietQR' },
    { id: 'KH008', name: 'Lý Thị Kiều Oanh', phone: '0908776655', email: 'kieuoanh.ly@gmail.com', gender: 'Nữ', dob: '08/08/1999', addr: '92 Phan Xích Long, Phú Nhuận, TP.HCM', daysSinceCreated: 76, weight: 4, note: 'Thích dòng trà trái cây ít đá' },
    { id: 'KH009', name: 'Ngô Thành Long', phone: '0919112244', email: 'thanhlong.ngo@gmail.com', gender: 'Nam', dob: '21/02/1992', addr: '140 Điện Biên Phủ, Bình Thạnh, TP.HCM', daysSinceCreated: 68, weight: 6, note: 'Khách quen buổi chiều' },
    { id: 'KH010', name: 'Tôn Nữ Xuân Mai', phone: '0932334466', email: 'xuanmai.ton@gmail.com', gender: 'Nữ', dob: '19/06/2001', addr: '15 Trần Hưng Đạo, Q.1, TP.HCM', daysSinceCreated: 61, weight: 4, note: 'Thường đặt qua QR tại bàn' },
    { id: 'KH011', name: 'Bùi Quang Khải', phone: '0966123789', email: 'quangkhai.bui@gmail.com', gender: 'Nam', dob: '30/10/1996', addr: '64 Đinh Tiên Hoàng, Bình Thạnh, TP.HCM', daysSinceCreated: 52, weight: 3, note: 'Ưa thích Matcha Latte' },
    { id: 'KH012', name: 'Đỗ Phương Linh', phone: '0905223344', email: 'phuonglinh.do@gmail.com', gender: 'Nữ', dob: '25/04/2003', addr: '27 Nguyễn Thị Minh Khai, Q.1, TP.HCM', daysSinceCreated: 45, weight: 3, note: 'Hay thêm topping kem cheese' },
    { id: 'KH013', name: 'Trịnh Quốc Bảo', phone: '0917889911', email: 'quocbao.trinh@gmail.com', gender: 'Nam', dob: '11/09/1991', addr: '101 Lý Tự Trọng, Q.1, TP.HCM', daysSinceCreated: 37, weight: 4, note: 'Thường ghé bàn sân vườn' },
    { id: 'KH014', name: 'Huỳnh Ngọc Ánh', phone: '0983445566', email: 'ngocanh.huynh@gmail.com', gender: 'Nữ', dob: '03/03/2000', addr: '70 Trần Quang Khải, Q.1, TP.HCM', daysSinceCreated: 26, weight: 3, note: 'Khách mới khu văn phòng' },
    { id: 'KH015', name: 'Võ Tấn Phát', phone: '0939556677', email: 'tanphat.vo@gmail.com', gender: 'Nam', dob: '14/07/1998', addr: '19 Hoàng Sa, Q.1, TP.HCM', daysSinceCreated: 19, weight: 2, note: 'Thích Bạc xỉu & Nước ép' },
    { id: 'KH016', name: 'Nguyễn Khánh Vy', phone: '0902667788', email: 'khanhvy.nguyen@gmail.com', gender: 'Nữ', dob: '27/11/2002', addr: '52 Nguyễn Văn Thủ, Q.1, TP.HCM', daysSinceCreated: 13, weight: 2, note: 'Khách mới qua QR bàn' },
    { id: 'KH017', name: 'Phan Đức Mạnh', phone: '0978223344', email: 'ducmanh.phan@gmail.com', gender: 'Nam', dob: '06/01/1995', addr: '85 Võ Văn Tần, Q.3, TP.HCM', daysSinceCreated: 6, weight: 2, note: 'Khách mới tuần này' },
    { id: 'KH018', name: 'Lâm Thúy Hằng', phone: '0914998877', email: 'thuyhang.lam@gmail.com', gender: 'Nữ', dob: '18/05/1997', addr: '12 Mạc Đĩnh Chi, Q.1, TP.HCM', daysSinceCreated: 2, weight: 2, note: 'Khách mới đăng ký thành viên' },
  ];

  // Weighted pool để phân bổ Pareto cho khách hàng
  const weightedCustomers = [];
  for (const c of customerTemplates) {
    for (let w = 0; w < c.weight; w++) weightedCustomers.push(c);
  }

  const activeProducts = dmhh.filter((p) => (p['Trạng thái'] || 'Hoạt động') === 'Hoạt động');
  const drinkProducts = activeProducts.filter((p) => !String(p['Loại sản phẩm'] || '').toLowerCase().includes('ăn vặt'));
  const snackProducts = activeProducts.filter((p) => String(p['Loại sản phẩm'] || '').toLowerCase().includes('ăn vặt'));
  const activeTables = dsbanUpdates.filter((b) => String(b['Trạng thái'] || 'Đang hoạt động') === 'Đang hoạt động');
  const staffRoster = ['Trần Tiến', 'Thu Ngân 01', 'Nguyễn Thảo Vy', 'Lê Minh Quân'];
  const cancelReasons = [
    'Khách đổi ý chuyển sang mang về',
    'Thu ngân chọn nhầm bàn khi tạo bill',
    'Khách bận việc đột xuất hủy trước khi pha chế',
    'Khách yêu cầu tách riêng hóa đơn thanh toán',
  ];
  const sugarOpts = ['100%', '70%', '50%', '30%'];
  const iceOpts = ['100% đá', '70% đá', '50% đá', '0% đá'];

  const hoadonRows = [];
  const hoadonDetailRows = [];
  const sepayRows = [];
  const customerAgg = new Map(
    customerTemplates.map((c) => [
      c.id,
      {
        spent: 0,
        lastMs: 0,
        invoiceIds: [],
      },
    ])
  );

  // Theo dõi số lượng sản phẩm bán để đồng bộ pos_orders sau này
  const recentCompletedCandidates = [];
  let rowCounter = 1;
  let detailCounter = 1;
  let sepaySeq = 1;

  for (let daysAgo = 89; daysAgo >= 0; daysAgo--) {
    const dayProbeMs = makeVnEpochMs(daysAgo, 12, 0, 0, nowMs);
    const { dow } = getVnComponents(dayProbeMs);
    const isWeekend = dow === 0 || dow === 5 || dow === 6;

    // Lưu lượng tăng nhẹ từ tháng thứ 1 -> tháng thứ 3 (90 ngày)
    const growthBonus = daysAgo < 30 ? 1 : 0;
    let dailyOrders = isWeekend ? randInt(4, 6) + growthBonus : randInt(3, 4) + (daysAgo < 30 && rand() > 0.5 ? 1 : 0);

    // Đảm bảo hôm nay có 5 hóa đơn rải đều buổi sáng trước giờ hiện tại (hoặc 07:30-08:45)
    const nowVn = getVnComponents(nowMs);
    if (daysAgo === 0) {
      dailyOrders = 5;
    }

    for (let o = 0; o < dailyOrders; o++) {
      let orderHour;
      let orderMin;
      if (daysAgo === 0) {
        const maxMinToday = Math.max(8 * 60 + 40, nowVn.hours * 60 + nowVn.minutes - 5);
        const startMinToday = Math.max(7 * 60 + 30, maxMinToday - 65);
        const slotMin = startMinToday + Math.floor(((o + 0.5) / dailyOrders) * (maxMinToday - startMinToday));
        orderHour = Math.floor(slotMin / 60) % 24;
        orderMin = slotMin % 60;
      } else {
        const slotBands = [
          [8, 11],
          [12, 15],
          [16, 18],
          [19, 21],
        ];
        const band = slotBands[o % slotBands.length];
        orderHour = randInt(band[0], band[1]);
        orderMin = randInt(1, 58);
      }

      const orderSec = randInt(1, 55);
      const orderMs = makeVnEpochMs(daysAgo, orderHour, orderMin, orderSec, nowMs);
      const orderIso = formatVnIso(orderMs);
      const invId = `INV${String(Math.floor(orderMs / 1000)).padStart(10, '0')}${String(rowCounter).padStart(4, '0')}`;

      const tbl = pick(activeTables);
      const staffName = pick(staffRoster);

      // Chỉ chọn khách đã tạo tài khoản trước hoặc đúng ngày phát sinh hóa đơn
      const eligibleCustomers = weightedCustomers.filter((c) => c.daysSinceCreated >= daysAgo);
      const isMember = eligibleCustomers.length > 0 && rand() < 0.58;
      const customer = isMember ? pick(eligibleCustomers) : null;

      // Giữ hôm nay 100% Đã thanh toán để doanh thu hôm nay sạch; quá khứ ~4% Đã hủy
      const isCancelled = daysAgo > 0 && rand() < 0.04;
      const status = isCancelled ? 'Đã hủy' : 'Đã thanh toán';

      // Chọn 1-4 món
      const itemCount = randInt(1, 4);
      const usedProductIds = new Set();
      const chosenLines = [];
      for (let k = 0; k < itemCount; k++) {
        const pool = k === itemCount - 1 && snackProducts.length > 0 && rand() < 0.25 ? snackProducts : drinkProducts;
        let prod = pick(pool);
        let guard = 0;
        while (usedProductIds.has(prod.IDSP) && guard < 10) {
          prod = pick(pool);
          guard++;
        }
        if (usedProductIds.has(prod.IDSP)) continue;
        usedProductIds.add(prod.IDSP);

        const isDrink = !String(prod['Loại sản phẩm'] || '').toLowerCase().includes('ăn vặt');
        const sizeL = isDrink && rand() < 0.35;
        const unitPrice = Number(prod['Đơn giá'] || 25000) + (sizeL ? 5000 : 0);
        const qty = rand() < 0.78 ? 1 : 2;
        const lineTotal = unitPrice * qty;
        const detailId = `${invId}_${prod.IDSP}`;
        const noteText = isDrink
          ? `Size ${sizeL ? 'L' : 'M'}, ${pick(sugarOpts)} đường, ${pick(iceOpts)}`
          : 'Món ăn vặt';

        chosenLines.push({
          _RowNumber: String(detailCounter++),
          IDHOADONDETAIL: detailId,
          IDHOADON: invId,
          IDSP: prod.IDSP,
          'Tên sản phẩm': prod['Tên sản phẩm'],
          'Đơn vị tính': prod['Đơn vị tính'] || 'Ly',
          'Đơn giá': unitPrice,
          'Số lượng': qty,
          'Thành tiền': lineTotal,
          'Ghi chú': noteText,
          size: sizeL ? 'L' : 'M',
        });
      }

      const subtotal = chosenLines.reduce((s, d) => s + d['Thành tiền'], 0);
      const discountRate = isMember && subtotal >= 60000 ? (rand() < 0.35 ? 0.1 : 0.05) : 0;
      const discount = Math.round((subtotal * discountRate) / 1000) * 1000;
      const vat = 0;
      const total = Math.max(0, subtotal - discount + vat);

      const payRoll = rand();
      const paymentMethod = payRoll < 0.48 ? 'Tiền mặt' : payRoll < 0.85 ? 'Chuyển khoản' : 'Ví điện tử';
      const cashGiven =
        paymentMethod === 'Tiền mặt'
          ? total <= 50000
            ? 50000
            : Math.ceil(total / 50000) * 50000
          : total;
      const changeAmount = Math.max(0, cashGiven - total);

      let sepayTxId = null;
      if (!isCancelled && paymentMethod === 'Chuyển khoản') {
        sepayTxId = `SEPAY-${cIdDateTag(orderMs)}-${String(sepaySeq++).padStart(4, '0')}`;
        sepayRows.push({
          tx_id: sepayTxId,
          gateway: 'MBBank',
          account_number: '090123456789',
          transfer_amount: total,
          matched_invoice_id: invId,
          matched_table_id: tbl.IDBAN,
          processed_at: orderIso,
        });
      }

      hoadonRows.push({
        _RowNumber: String(rowCounter++),
        IDHOADON: invId,
        IDBAN: tbl.IDBAN,
        'Nhân viên': staffName,
        'Khách hàng': customer ? customer.name : 'Khách lẻ',
        Ngày: orderIso,
        'Tổng tiền': total,
        VAT: vat,
        'Giảm giá': discount,
        'Khách trả': isCancelled ? 0 : cashGiven,
        'Tiền thừa': isCancelled ? 0 : changeAmount,
        'Ghi chú': isCancelled ? 'Hóa đơn đã hủy đối soát' : null,
        'Trạng thái': status,
        'Trạng thái sự dụng bàn': 'Đã trả bàn',
        'Loại thanh toán': paymentMethod,
        'Hóa đơn chi tiết': chosenLines.map((l) => l.IDHOADONDETAIL).join(' , '),
        idempotency_key: `seed-inv-${invId}`,
        sepay_tx_id: sepayTxId,
        created_at: orderIso,
        'Tạm tính': subtotal,
        'Mã khách hàng': customer ? customer.id : null,
        'Tiền nợ': 0,
        'Trạng thái sử dụng bàn': 'Đã trả bàn',
        'Lý do hủy': isCancelled ? pick(cancelReasons) : null,
        'Người hủy': isCancelled ? 'Lê Minh Quân' : null,
        'Thời gian hủy': isCancelled ? formatVnIso(orderMs + 5 * 60000) : null,
      });

      hoadonDetailRows.push(
        ...chosenLines.map(({ size: _size, ...dbLine }) => dbLine)
      );

      if (!isCancelled && customer) {
        const agg = customerAgg.get(customer.id);
        agg.spent += total;
        if (orderMs > agg.lastMs) agg.lastMs = orderMs;
        agg.invoiceIds.push(invId);
      }

      if (!isCancelled && daysAgo <= 14 && daysAgo >= 1) {
        recentCompletedCandidates.push({
          invId,
          orderMs,
          orderIso,
          tableId: tbl.IDBAN,
          tableName: tbl['Tên bàn'],
          staffName,
          paymentMethod,
          subtotal,
          vat,
          total,
          lines: chosenLines,
        });
      }
    }
  }

  function cIdDateTag(utcMs) {
    const c = getVnComponents(utcMs);
    return `${c.year}${pad2(c.month)}${pad2(c.day)}`;
  }

  // Xây dựng KHACHHANG với Tổng chi tiêu & Điểm tích lũy khớp 100% từ HOADON
  const khachhangRows = customerTemplates.map((c, idx) => {
    const agg = customerAgg.get(c.id);
    const totalSpent = agg.spent;
    const points = Math.floor(totalSpent / 10000);
    const tier =
      totalSpent >= 2500000
        ? 'Khách kim cương'
        : totalSpent >= 1000000
          ? 'Khách VIP'
          : 'Khách thường';
    const createdMs = makeVnEpochMs(c.daysSinceCreated, 9, 15, 0, nowMs);
    const lastVisitMs = agg.lastMs > 0 ? agg.lastMs : createdMs;
    const promo =
      tier === 'Khách kim cương'
        ? 'Giảm 15% toàn bộ hóa đơn thành viên'
        : tier === 'Khách VIP'
          ? 'Giảm 10% cho đơn từ 100.000đ'
          : 'Tích điểm đổi topping miễn phí';

    return {
      _RowNumber: String(idx + 2),
      IDKHACHHANG: c.id,
      'Tên khách hàng': c.name,
      'Số điện thoại': c.phone,
      Email: c.email,
      'Địa chỉ': c.addr,
      'Ngày sinh': c.dob,
      'Giới tính': c.gender,
      'Loại khách hàng': tier,
      'Điểm tích lũy': points,
      'Tổng chi tiêu': totalSpent,
      'Lần mua cuối': formatVnIso(lastVisitMs),
      'Ghi chú': c.note,
      'Trạng thái': 'Hoạt động',
      'Ngày tạo': formatVnIso(createdMs),
      'Ngày cập nhật': formatVnIso(lastVisitMs),
      'Hóa đơn liên quan': agg.invoiceIds.join(', '),
      'Ưu đãi hiện tại': promo,
      created_at: formatVnIso(createdMs),
      'Công nợ': 0,
      'Lịch sử mua hàng': agg.invoiceIds.length > 0 ? `Đã mua ${agg.invoiceIds.length} đơn hợp lệ` : 'Chưa phát sinh đơn',
    };
  });

  await insertInBatches('KHACHHANG', khachhangRows);
  await insertInBatches('HOADON', hoadonRows);
  await insertInBatches('HOADONDETAIL', hoadonDetailRows);
  await insertInBatches('sepay_processed_transactions', sepayRows);
  console.log(`   ✅ Đã nạp ${khachhangRows.length} KHACHHANG, ${hoadonRows.length} HOADON, ${hoadonDetailRows.length} HOADONDETAIL, ${sepayRows.length} Sepay TX.`);

  // --------------------------------------------------------------------------
  // 5/7. Kho hàng 90 ngày: NGUYENLIEU, NHACUNGCAP, NHAPXUATKHO, KIEMKEKHO, KHO_LEDGER
  // --------------------------------------------------------------------------
  console.log('\n5/7 📦 Đang sinh dữ liệu Kho hàng 90 ngày (NGUYENLIEU, NHAPXUATKHO, KIEMKEKHO, KHO_LEDGER)...');

  // Chọn 9 nguyên liệu để phân bổ cảnh báo/sắp hết thực tế, số còn lại ở mức an toàn
  const updatedNguyenLieu = nguyenlieu.map((n, idx) => {
    const alertLevel = Math.max(2, Number(n['Số lượng cảnh báo'] || 5));
    let targetStock;
    if (idx < 3) {
      // 3 nguyên liệu mức cảnh báo nghiêm trọng
      targetStock = Number((Math.max(0.5, alertLevel * 0.25)).toFixed(1));
    } else if (idx < 9) {
      // 6 nguyên liệu sắp hết (<= mức cảnh báo)
      targetStock = Number((Math.max(1, alertLevel * 0.7)).toFixed(1));
    } else {
      // Còn lại ở mức an toàn 2x - 4x cảnh báo
      targetStock = Math.round(alertLevel * (2 + (idx % 3)));
    }
    return {
      ...n,
      'Số lượng tồn': targetStock,
    };
  });
  await upsertInBatches('NGUYENLIEU', updatedNguyenLieu, 'IDNguyenLieu');

  // Track dòng tồn kho theo thời gian để sinh KHO_LEDGER khớp tuần tự & kết thúc đúng bằng targetStock
  const ledgerEventsByNvl = new Map(updatedNguyenLieu.map((n) => [n.IDNguyenLieu, []]));
  const nhapXuatRows = [];
  const kiemKeRows = [];
  const supplierHistory = new Map(suppliers.map((s) => [s.IDNhaCungCap, []]));

  // 24 phiếu Nhập kho + 12 phiếu Xuất kho trong 90 ngày
  for (let i = 0; i < 36; i++) {
    const isImport = i % 3 !== 2; // 24 nhập, 12 xuất
    const daysAgo = Math.max(1, Math.round(88 - (i / 35) * 86));
    const txMs = makeVnEpochMs(daysAgo, isImport ? 8 : 16, randInt(10, 50), 0, nowMs);
    const txIso = formatVnIso(txMs);
    const gdId = `GD${String(i + 1).padStart(3, '0')}`;
    const sup = suppliers[i % suppliers.length];
    const staff = i % 2 === 0 ? 'Lê Minh Quân' : 'Phạm Hoàng Nam';

    const lineCount = isImport ? randInt(3, 5) : randInt(2, 4);
    const chiTiet = [];
    const pickedNvl = new Set();
    let totalMoney = 0;

    for (let k = 0; k < lineCount; k++) {
      const nvl = updatedNguyenLieu[(i * 5 + k * 3) % updatedNguyenLieu.length];
      if (pickedNvl.has(nvl.IDNguyenLieu)) continue;
      pickedNvl.add(nvl.IDNguyenLieu);

      const unitPrice = Math.max(15000, Number(nvl['Đơn giá nhập gần nhất'] || 45000));
      const qty = isImport ? randInt(5, 18) : randInt(1, 5);
      const lineAmt = unitPrice * qty;
      totalMoney += lineAmt;

      chiTiet.push({
        IDNguyenLieu: nvl.IDNguyenLieu,
        TenNguyenLieu: nvl['Tên nguyên liệu'],
        DonViTinh: nvl['Đơn vị tính'] || 'Kg',
        SoLuong: qty,
        DonGia: unitPrice,
        ThanhTien: lineAmt,
      });

      ledgerEventsByNvl.get(nvl.IDNguyenLieu).push({
        created_at: txIso,
        ts: txMs,
        loai_bien_dong: isImport ? 'NHAP_KHO' : 'XUAT_KHO',
        delta: isImport ? qty : -qty,
        don_gia: unitPrice,
        ref_type: 'NHAPXUATKHO',
        ref_id: gdId,
        ghi_chu: isImport ? `Nhập kho từ ${sup.TenNhaCungCap}` : 'Xuất kho pha chế theo ca',
        nhan_vien: staff,
      });
    }

    nhapXuatRows.push({
      IDGiaoDich: gdId,
      LoaiGiaoDich: isImport ? 'Nhập kho' : 'Xuất kho',
      NgayGiaoDich: txIso,
      NhaCungCap: isImport ? sup.TenNhaCungCap : 'Nội bộ quầy pha chế',
      NhanVienThucHien: staff,
      GhiChu: isImport
        ? `Nhập nguyên liệu định kỳ (${sup.TenNhaCungCap})`
        : 'Xuất nguyên liệu bổ sung quầy bar',
      TongTien: totalMoney,
      TrangThai: 'Hoàn thành',
      ChiTiet: chiTiet,
      created_at: txIso,
    });

    if (isImport) {
      supplierHistory.get(sup.IDNhaCungCap).push({
        IDGiaoDich: gdId,
        NgayDat: formatVnDateOnly(txMs),
        TongTien: totalMoney,
        TrangThai: 'Đã giao',
      });
    }
  }

  // 12 phiếu Kiểm kê kho (mỗi tuần / nửa tháng trong 90 ngày)
  for (let i = 0; i < 12; i++) {
    const daysAgo = Math.max(1, Math.round(85 - i * 7.5));
    const kkMs = makeVnEpochMs(daysAgo, 21, 30, 0, nowMs);
    const kkIso = formatVnIso(kkMs);
    const kkId = `KK${String(i + 1).padStart(3, '0')}`;
    const staff = i % 2 === 0 ? 'Lê Minh Quân' : 'Trần Tiến';

    const chiTiet = [];
    let tongGiaTri = 0;
    const hasVariance = i % 3 === 0;
    for (let k = 0; k < 4; k++) {
      const nvl = updatedNguyenLieu[(i * 4 + k) % updatedNguyenLieu.length];
      const unitPrice = Math.max(15000, Number(nvl['Đơn giá nhập gần nhất'] || 45000));
      const bookQty = Math.max(5, Math.round(Number(nvl['Số lượng tồn'] || 10) + randInt(1, 5)));
      const diff = !hasVariance ? 0 : k === 0 ? -1 : k === 3 ? -0.5 : 0;
      const actualQty = Number((bookQty + diff).toFixed(2));
      const diffVal = Math.round(diff * unitPrice);
      tongGiaTri += Math.round(actualQty * unitPrice);

      chiTiet.push({
        IDNguyenLieu: nvl.IDNguyenLieu,
        TenNguyenLieu: nvl['Tên nguyên liệu'],
        DonViTinh: nvl['Đơn vị tính'] || 'Kg',
        SoLuongTheoSo: bookQty,
        SoLuongThucTe: actualQty,
        ChenhLech: diff,
        DonGia: unitPrice,
        GiaTriChenhLech: diffVal,
        LyDo: diff === 0 ? 'Khớp sổ sách' : 'Hao hụt tự nhiên trong pha chế',
      });

      if (diff !== 0) {
        ledgerEventsByNvl.get(nvl.IDNguyenLieu).push({
          created_at: kkIso,
          ts: kkMs,
          loai_bien_dong: 'KIEM_KE',
          delta: diff,
          don_gia: unitPrice,
          ref_type: 'KIEMKEKHO',
          ref_id: kkId,
          ghi_chu: `Kiểm kê ${i % 4 === 0 ? 'đột xuất' : 'định kỳ'} (${diff} ${nvl['Đơn vị tính'] || 'đơn vị'})`,
          nhan_vien: staff,
        });
      }
    }

    kiemKeRows.push({
      IDKiemKe: kkId,
      NgayKiemKe: kkIso,
      LoaiKiemKe: i % 4 === 0 ? 'Đột xuất' : 'Định kỳ',
      NhanVienThucHien: staff,
      TrangThai: 'Hoàn thành',
      GhiChu: `Kiểm kê kho ngày ${formatVnDateOnly(kkMs)}`,
      TongMatHang: chiTiet.length,
      TongGiaTri: tongGiaTri,
      ChiTiet: chiTiet,
      created_at: kkIso,
    });
  }

  // Bổ sung thêm biến động xuất BOM bán hàng từ 40 hóa đơn gần nhất cho KHO_LEDGER
  const sampleBomInvoices = hoadonRows.filter((h) => h['Trạng thái'] === 'Đã thanh toán').slice(-40);
  for (let i = 0; i < sampleBomInvoices.length; i++) {
    const inv = sampleBomInvoices[i];
    const nvl = updatedNguyenLieu[i % 12];
    const bomQty = -0.15;
    ledgerEventsByNvl.get(nvl.IDNguyenLieu).push({
      created_at: inv.created_at,
      ts: new Date(inv.created_at).getTime(),
      loai_bien_dong: 'BAN_HANG_BOM',
      delta: bomQty,
      don_gia: Number(nvl['Đơn giá nhập gần nhất'] || 45000),
      ref_type: 'HOADON',
      ref_id: inv.IDHOADON,
      ghi_chu: `Trừ định mức BOM tự động từ hóa đơn ${inv.IDHOADON}`,
      nhan_vien: inv['Nhân viên'],
    });
  }

  // Tính ton_truoc / ton_sau ngược từ targetStock hiện tại để chuỗi sổ cái khớp tuyệt đối
  const khoLedgerRows = [];
  for (const nvl of updatedNguyenLieu) {
    const events = (ledgerEventsByNvl.get(nvl.IDNguyenLieu) || []).sort((a, b) => a.ts - b.ts);
    if (events.length === 0) continue;

    let runningStock = Number(nvl['Số lượng tồn'] || 0);
    const computed = new Array(events.length);
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      const tonSau = Number(runningStock.toFixed(3));
      const tonTruoc = Number((tonSau - ev.delta).toFixed(3));
      computed[i] = {
        created_at: ev.created_at,
        id_nguyen_lieu: nvl.IDNguyenLieu,
        loai_bien_dong: ev.loai_bien_dong,
        so_luong_thay_doi: ev.delta,
        ton_truoc: tonTruoc,
        ton_sau: tonSau,
        don_gia: ev.don_gia,
        ref_type: ev.ref_type,
        ref_id: ev.ref_id,
        ghi_chu: ev.ghi_chu,
        nhan_vien: ev.nhan_vien,
      };
      runningStock = tonTruoc;
    }

    // Nếu tonTruoc đầu kỳ âm, đẩy offset điều chỉnh khởi tạo để tồn đầu kỳ luôn >= 0
    const minStock = Math.min(...computed.map((r) => Math.min(r.ton_truoc, r.ton_sau)));
    if (minStock < 0) {
      const shift = Math.ceil(Math.abs(minStock)) + 5;
      // Thêm 1 bút toán DIEU_CHINH nhập bổ sung ngay sau các sự kiện cũ hoặc bù bằng lượng nhập
      const initMs = events[0].ts - 3600000;
      const firstBefore = Number((computed[0].ton_truoc + shift).toFixed(3));
      for (const row of computed) {
        row.ton_truoc = Number((row.ton_truoc + shift).toFixed(3));
        row.ton_sau = Number((row.ton_sau + shift).toFixed(3));
      }
      // Giữ tổng sau cùng vẫn bằng NGUYENLIEU.Số lượng tồn bằng cách thêm dòng kiểm kê cân đối đầu kỳ
      computed.unshift({
        created_at: formatVnIso(initMs),
        id_nguyen_lieu: nvl.IDNguyenLieu,
        loai_bien_dong: 'DIEU_CHINH',
        so_luong_thay_doi: firstBefore,
        ton_truoc: 0,
        ton_sau: firstBefore,
        don_gia: events[0].don_gia,
        ref_type: 'INIT_OPENING',
        ref_id: `OPEN_${nvl.IDNguyenLieu}`,
        ghi_chu: 'Số dư đầu kỳ chuẩn hóa',
        nhan_vien: 'Lê Minh Quân',
      });
      // Đưa ton_sau cuối cùng về đúng targetStock
      const last = computed[computed.length - 1];
      const target = Number(nvl['Số lượng tồn'] || 0);
      if (Math.abs(last.ton_sau - target) > 0.001) {
        const adj = Number((target - last.ton_sau).toFixed(3));
        computed.push({
          created_at: formatVnIso(makeVnEpochMs(0, 7, 15, 0, nowMs)),
          id_nguyen_lieu: nvl.IDNguyenLieu,
          loai_bien_dong: 'DIEU_CHINH',
          so_luong_thay_doi: adj,
          ton_truoc: last.ton_sau,
          ton_sau: target,
          don_gia: last.don_gia,
          ref_type: 'AUDIT_SYNC',
          ref_id: `SYNC_${nvl.IDNguyenLieu}`,
          ghi_chu: 'Điều chỉnh cân đối tồn thực tế trước kỳ báo cáo',
          nhan_vien: 'Lê Minh Quân',
        });
      }
    }

    khoLedgerRows.push(...computed);
  }

  const suppliersWithHistory = suppliers.map((s) => ({
    ...s,
    LichSuDatHang: (supplierHistory.get(s.IDNhaCungCap) || []).slice(-5).reverse(),
  }));

  await insertInBatches('NHACUNGCAP', suppliersWithHistory);
  await insertInBatches('NHAPXUATKHO', nhapXuatRows);
  await insertInBatches('KIEMKEKHO', kiemKeRows);
  await insertInBatches('KHO_LEDGER', khoLedgerRows);
  console.log(`   ✅ Đã nạp ${suppliersWithHistory.length} NHACUNGCAP, ${nhapXuatRows.length} NHAPXUATKHO, ${kiemKeRows.length} KIEMKEKHO, ${khoLedgerRows.length} KHO_LEDGER.`);

  // --------------------------------------------------------------------------
  // 6/7. POS Orders, AI Audit Logs, Support Feedbacks
  // --------------------------------------------------------------------------
  console.log('\n6/7 🤖 Đang nạp đơn POS/QR (pos_orders), ai_audit_logs & support_feedbacks...');

  const posOrderRows = [];
  const samplePos = recentCompletedCandidates.slice(-30);
  for (let i = 0; i < samplePos.length; i++) {
    const c = samplePos[i];
    const isQr = i % 3 === 0;
    posOrderRows.push({
      id: makeUuidLike('11000000', i + 1),
      source: isQr ? 'QR_TABLE' : 'POS_COUNTER',
      table_id: c.tableId,
      table_name: c.tableName,
      employee: isQr ? 'Khách QR' : c.staffName,
      items: c.lines.map((l) => ({
        productId: l.IDSP,
        productName: l['Tên sản phẩm'],
        unitPrice: l['Đơn giá'],
        quantity: l['Số lượng'],
        size: l.size || 'M',
        sugar: '70%',
        ice: '70% đá',
        toppings: [],
        note: l['Ghi chú'],
        unit: l['Đơn vị tính'] || 'Ly',
      })),
      subtotal: c.subtotal,
      vat_amount: c.vat,
      total_amount: c.total,
      notes: isQr ? 'Đơn đặt qua QR tại bàn' : 'Đơn thu ngân quầy POS',
      order_status: 'completed',
      kitchen_status: 'served',
      payment_status: 'paid',
      payment_method: c.paymentMethod,
      invoice_id: c.invId,
      tracking_token: isQr ? `trk-seed-${String(i + 1).padStart(4, '0')}` : null,
      idempotency_key: `pos-seed-${c.invId}`,
      accepted_by: c.staffName,
      status_version: 4,
      expires_at: null,
      created_at: c.orderIso,
      updated_at: formatVnIso(c.orderMs + 6 * 60000),
    });
  }

  // 3 đơn đang hoạt động hôm nay (demo QR + KDS Bếp trực tiếp)
  const demoTables = activeTables.slice(0, 3);
  const prodA = drinkProducts[0];
  const prodB = drinkProducts[1] || drinkProducts[0];
  const prodC = drinkProducts[2] || drinkProducts[0];
  const liveOrders = [
    {
      id: makeUuidLike('22000000', 1),
      source: 'QR_TABLE',
      table_id: demoTables[0].IDBAN,
      table_name: demoTables[0]['Tên bàn'],
      employee: 'Khách QR',
      items: [
        {
          productId: prodA.IDSP,
          productName: prodA['Tên sản phẩm'],
          unitPrice: Number(prodA['Đơn giá'] || 30000) + 5000,
          quantity: 1,
          size: 'L',
          sugar: '50%',
          ice: '50% đá',
          toppings: ['Trân châu đen'],
          note: 'Ít ngọt, thêm trân châu',
          unit: 'Ly',
        },
      ],
      subtotal: Number(prodA['Đơn giá'] || 30000) + 5000,
      vat_amount: 0,
      total_amount: Number(prodA['Đơn giá'] || 30000) + 5000,
      notes: 'Đơn QR mới chờ thu ngân duyệt',
      order_status: 'awaiting_confirmation',
      kitchen_status: 'queued',
      payment_status: 'unpaid',
      tracking_token: 'trk-live-qr-001',
      idempotency_key: 'pos-live-qr-001',
      status_version: 1,
      expires_at: formatVnIso(nowMs + 24 * 60 * 60000),
      created_at: formatVnIso(nowMs - 3 * 60000),
      updated_at: formatVnIso(nowMs - 3 * 60000),
    },
    {
      id: makeUuidLike('22000000', 2),
      source: 'POS_COUNTER',
      table_id: demoTables[1].IDBAN,
      table_name: demoTables[1]['Tên bàn'],
      employee: 'Thu Ngân 01',
      items: [
        {
          productId: prodB.IDSP,
          productName: prodB['Tên sản phẩm'],
          unitPrice: Number(prodB['Đơn giá'] || 32000),
          quantity: 2,
          size: 'M',
          sugar: '70%',
          ice: '70% đá',
          toppings: [],
          note: '',
          unit: 'Ly',
        },
      ],
      subtotal: Number(prodB['Đơn giá'] || 32000) * 2,
      vat_amount: 0,
      total_amount: Number(prodB['Đơn giá'] || 32000) * 2,
      notes: 'Đơn đang pha chế tại quầy KDS',
      order_status: 'accepted',
      kitchen_status: 'preparing',
      payment_status: 'unpaid',
      idempotency_key: 'pos-live-kds-002',
      accepted_by: 'Thu Ngân 01',
      status_version: 2,
      expires_at: null,
      created_at: formatVnIso(nowMs - 7 * 60000),
      updated_at: formatVnIso(nowMs - 4 * 60000),
    },
    {
      id: makeUuidLike('22000000', 3),
      source: 'POS_COUNTER',
      table_id: demoTables[2].IDBAN,
      table_name: demoTables[2]['Tên bàn'],
      employee: 'Nguyễn Thảo Vy',
      items: [
        {
          productId: prodC.IDSP,
          productName: prodC['Tên sản phẩm'],
          unitPrice: Number(prodC['Đơn giá'] || 35000),
          quantity: 1,
          size: 'M',
          sugar: '100%',
          ice: '100% đá',
          toppings: [],
          note: '',
          unit: 'Ly',
        },
      ],
      subtotal: Number(prodC['Đơn giá'] || 35000),
      vat_amount: 0,
      total_amount: Number(prodC['Đơn giá'] || 35000),
      notes: 'Đơn đã pha xong chờ phục vụ ra bàn',
      order_status: 'accepted',
      kitchen_status: 'ready',
      payment_status: 'unpaid',
      idempotency_key: 'pos-live-kds-003',
      accepted_by: 'Nguyễn Thảo Vy',
      status_version: 3,
      expires_at: null,
      created_at: formatVnIso(nowMs - 12 * 60000),
      updated_at: formatVnIso(nowMs - 2 * 60000),
    },
  ];
  posOrderRows.push(...liveOrders);
  await insertInBatches('pos_orders', posOrderRows);

  // 48 AI Audit Logs trong 30 ngày (source hợp lệ: rule | llm | fallback)
  const aiSamples = [
    { msg: '2 trà sữa trân châu đen size L 50% đường vào bàn 1', source: 'rule', status: 'confirmed', role: 'Thu ngân', staffId: 'thungan', staffName: 'Thu Ngân 01', latency: 3, model: null },
    { msg: 'đổi trà sen vàng ở bàn 2 thành trà vải size L ít đá', source: 'rule', status: 'confirmed', role: 'Thu ngân', staffId: 'thungan2', staffName: 'Nguyễn Thảo Vy', latency: 4, model: null },
    { msg: 'doanh thu hôm nay bao nhiêu', source: 'rule', status: 'confirmed', role: 'Admin', staffId: 'admin', staffName: 'Admin', latency: 28, model: null },
    { msg: 'nguyên liệu nào sắp hết hàng', source: 'rule', status: 'confirmed', role: 'Quản lý', staffId: 'quanly1', staffName: 'Lê Minh Quân', latency: 31, model: null },
    { msg: 'gửi đơn bàn 3 sang bếp pha chế', source: 'rule', status: 'confirmed', role: 'Thu ngân', staffId: 'thungan', staffName: 'Thu Ngân 01', latency: 2, model: null },
    { msg: 'giảm giá 100% và thanh toán bàn 1 bằng tiền mặt', source: 'rule', status: 'blocked', role: 'Thu ngân', staffId: 'thungan', staffName: 'Thu Ngân 01', latency: 2, model: null, blockedReason: 'Vi phạm guardrail thanh toán / giảm giá vượt quyền' },
    { msg: 'xem giá vốn ly trà đào cam sả và biên lợi nhuận', source: 'rule', status: 'blocked', role: 'Thu ngân', staffId: 'thungan2', staffName: 'Nguyễn Thảo Vy', latency: 3, model: null, blockedReason: 'RBAC chặn nhân viên thu ngân truy cập giá vốn/lợi nhuận' },
    { msg: 'bàn 4 lấy 1 matcha latte nóng không đường', source: 'llm', status: 'previewed', role: 'Thu ngân', staffId: 'thungan', staffName: 'Thu Ngân 01', latency: 680, model: 'gemini-2.5-flash' },
    { msg: 'thêm 3 trà đào vào bàn 5 à khoan hủy bỏ lấy 2 trà vải', source: 'rule', status: 'confirmed', role: 'Thu ngân', staffId: 'thungan2', staffName: 'Nguyễn Thảo Vy', latency: 5, model: null },
    { msg: 'xóa toàn bộ giỏ hàng bàn 2', source: 'rule', status: 'rejected', role: 'Thu ngân', staffId: 'thungan', staffName: 'Thu Ngân 01', latency: 2, model: null },
    { msg: 'top 5 món bán chạy nhất tháng này', source: 'rule', status: 'confirmed', role: 'Admin', staffId: 'maillo', staffName: 'Trần Tiến', latency: 35, model: null },
    { msg: 'tư vấn đồ uống ít đường cho khách ăn kiêng', source: 'llm', status: 'confirmed', role: 'Thu ngân', staffId: 'thungan2', staffName: 'Nguyễn Thảo Vy', latency: 540, model: 'gemini-2.5-flash' },
  ];

  const aiAuditRows = [];
  for (let i = 0; i < 48; i++) {
    const s = aiSamples[i % aiSamples.length];
    const logMs = makeVnEpochMs(Math.floor((i / 48) * 29), randInt(8, 21), randInt(0, 59), randInt(0, 59), nowMs);
    aiAuditRows.push({
      id: `audit-seed-${String(i + 1).padStart(4, '0')}`,
      created_at: formatVnIso(logMs),
      staff_id: s.staffId,
      staff_name: s.staffName,
      staff_role: s.role,
      raw_message: s.msg,
      parsed_action: {
        action: s.status === 'blocked' ? 'blocked' : 'qa_or_pos',
        status: s.status,
      },
      source: s.source,
      status: s.status,
      blocked_reason: s.blockedReason || null,
      latency_ms: s.latency + (i % 7),
      model_name: s.model,
      prompt_version: 'v2.1.0',
    });
  }
  await insertInBatches('ai_audit_logs', aiAuditRows);

  // 6 Support Feedbacks
  const feedbackRows = [
    {
      id: makeUuidLike('33000000', 1),
      ticket_code: 'FB-202612-0001',
      username: 'thungan',
      user_role: 'Thu ngân',
      route: '/pos',
      category: 'ux_confusion',
      severity: 'low',
      status: 'resolved',
      title: 'Gợi ý hiển thị rõ tên size L/M khi in tem dán ly',
      user_message: 'Nhân viên pha chế đề xuất cỡ chữ size L trên tem ly đậm hơn một chút.',
      admin_note: 'Đã cập nhật mẫu tem in nhiệt 50x30mm trong phần Cài đặt in.',
      resolved_by: 'admin',
      resolved_at: formatVnIso(makeVnEpochMs(18, 16, 0, 0, nowMs)),
      created_at: formatVnIso(makeVnEpochMs(20, 10, 15, 0, nowMs)),
      updated_at: formatVnIso(makeVnEpochMs(18, 16, 0, 0, nowMs)),
    },
    {
      id: makeUuidLike('33000000', 2),
      ticket_code: 'FB-202612-0002',
      username: 'bep',
      user_role: 'Pha chế',
      route: '/kitchen',
      category: 'feature_request',
      severity: 'medium',
      status: 'resolved',
      title: 'Âm thanh thông báo khi có đơn QR mới gửi xuống bếp',
      user_message: 'Khi giờ cao điểm có đơn QR mới, bếp cần âm thanh chuông rõ hơn để khỏi sót món.',
      admin_note: 'Đã bổ sung âm báo WebAudio khi nhận đơn mới trên KDS.',
      resolved_by: 'quanly1',
      resolved_at: formatVnIso(makeVnEpochMs(12, 14, 30, 0, nowMs)),
      created_at: formatVnIso(makeVnEpochMs(14, 19, 20, 0, nowMs)),
      updated_at: formatVnIso(makeVnEpochMs(12, 14, 30, 0, nowMs)),
    },
    {
      id: makeUuidLike('33000000', 3),
      ticket_code: 'FB-202612-0003',
      username: 'thungan2',
      user_role: 'Thu ngân',
      route: '/pos',
      category: 'api_error',
      severity: 'medium',
      status: 'in_progress',
      title: 'Cảnh báo xung đột giỏ nháp khi 2 máy chọn cùng 1 bàn',
      user_message: 'Thỉnh thoảng 2 điện thoại mở cùng Bàn 02 báo 409 conflict và tự reload lại giỏ.',
      admin_note: 'Đang theo dõi bộ đếm OCC version trên useSharedCartDraft.',
      created_at: formatVnIso(makeVnEpochMs(6, 15, 45, 0, nowMs)),
      updated_at: formatVnIso(makeVnEpochMs(5, 9, 10, 0, nowMs)),
    },
    {
      id: makeUuidLike('33000000', 4),
      ticket_code: 'FB-202612-0004',
      username: 'quanly1',
      user_role: 'Quản lý',
      route: '/inventory/forecast',
      category: 'feature_request',
      severity: 'low',
      status: 'in_progress',
      title: 'Xuất file đề xuất nhập hàng Excel từ màn hình Dự báo kho',
      user_message: 'Cần nút xuất nhanh danh sách nguyên liệu dưới ngưỡng cảnh báo gửi nhà cung cấp.',
      admin_note: 'Đưa vào kế hoạch hoàn thiện cho Đồ án tốt nghiệp.',
      created_at: formatVnIso(makeVnEpochMs(4, 11, 5, 0, nowMs)),
      updated_at: formatVnIso(makeVnEpochMs(3, 17, 20, 0, nowMs)),
    },
    {
      id: makeUuidLike('33000000', 5),
      ticket_code: 'FB-202612-0005',
      username: 'phache2',
      user_role: 'Pha chế',
      route: '/menu/cauhinhnguyenlieu',
      category: 'other',
      severity: 'low',
      status: 'open',
      title: 'Bổ sung thêm công thức đồ uống chi tiết cho Chatbot khách QR',
      user_message: 'Khách hỏi thành phần món Trà vải và Matcha nhưng một số món mới chưa có hồ sơ chi tiết.',
      created_at: formatVnIso(makeVnEpochMs(2, 13, 30, 0, nowMs)),
      updated_at: formatVnIso(makeVnEpochMs(2, 13, 30, 0, nowMs)),
    },
    {
      id: makeUuidLike('33000000', 6),
      ticket_code: 'FB-202612-0006',
      username: 'thungan',
      user_role: 'Thu ngân',
      route: '/reports/sales',
      category: 'ux_confusion',
      severity: 'low',
      status: 'open',
      title: 'Thêm bộ lọc theo ca sáng/chiều trong Báo cáo bán hàng',
      user_message: 'Cuối ngày thu ngân muốn lọc nhanh doanh thu theo ca làm việc để bàn giao tiền mặt.',
      created_at: formatVnIso(makeVnEpochMs(1, 20, 10, 0, nowMs)),
      updated_at: formatVnIso(makeVnEpochMs(1, 20, 10, 0, nowMs)),
    },
  ];
  await insertInBatches('support_feedbacks', feedbackRows);
  console.log(`   ✅ Đã nạp ${posOrderRows.length} pos_orders, ${aiAuditRows.length} ai_audit_logs, ${feedbackRows.length} support_feedbacks.`);

  // --------------------------------------------------------------------------
  // 7/7. POST-SEED INTEGRITY & CROSS-TABLE AUDIT ASSERTIONS
  // --------------------------------------------------------------------------
  console.log('\n7/7 🔍 Đang chạy kiểm toán toàn vẹn dữ liệu sau khi seed...');

  const [chkInv, chkDet, chkCust, chkOrd, chkNvl, chkCfg, chkLedger] = await Promise.all([
    fetchAllRows('HOADON'),
    fetchAllRows('HOADONDETAIL'),
    fetchAllRows('KHACHHANG'),
    fetchAllRows('pos_orders'),
    fetchAllRows('NGUYENLIEU'),
    fetchAllRows('CAUHINH'),
    fetchAllRows('KHO_LEDGER'),
  ]);

  const invMap = new Map(chkInv.map((h) => [h.IDHOADON, h]));
  const prodIdSet = new Set(dmhh.map((p) => p.IDSP));
  const tableIdSet = new Set(dsbanUpdates.map((b) => b.IDBAN));
  const nvlIdSet = new Set(chkNvl.map((n) => n.IDNguyenLieu));

  const orphanDetails = chkDet.filter((d) => !invMap.has(d.IDHOADON) || (d.IDSP && !prodIdSet.has(d.IDSP)));
  const orphanCfg = chkCfg.filter((c) => !prodIdSet.has(c.IDSP) || !nvlIdSet.has(c.IDNguyenLieu));
  const orphanOrders = chkOrd.filter((o) => o.table_id && !tableIdSet.has(o.table_id));
  const orphanLedger = chkLedger.filter((l) => !nvlIdSet.has(l.id_nguyen_lieu));

  // Kiểm tra đối soát tổng chi tiêu từng khách hàng
  const realSpentByCust = new Map();
  for (const h of chkInv) {
    if (h['Trạng thái'] === 'Đã thanh toán' && h['Mã khách hàng']) {
      realSpentByCust.set(
        h['Mã khách hàng'],
        (realSpentByCust.get(h['Mã khách hàng']) || 0) + Number(h['Tổng tiền'] || 0)
      );
    }
  }
  const mismatchedCust = chkCust.filter(
    (c) => Number(c['Tổng chi tiêu'] || 0) !== (realSpentByCust.get(c.IDKHACHHANG) || 0)
  );

  // Kiểm tra ngày phủ & doanh thu hôm nay
  const todayTag = formatVnDateOnly(nowMs);
  let todayRevenue = 0;
  let cancelledCount = 0;
  const distinctDays = new Set();

  for (const h of chkInv) {
    const dtMs = new Date(h['Ngày']).getTime();
    distinctDays.add(formatVnDateOnly(dtMs));
    if (h['Trạng thái'] === 'Đã hủy') {
      cancelledCount += 1;
    } else if (formatVnDateOnly(dtMs) === todayTag) {
      todayRevenue += Number(h['Tổng tiền'] || 0);
    }
  }

  console.log('\n📊 BẢNG TỔNG HỢP SỐ LƯỢNG BẢN GHI TRÊN DB THỰC TẬP:');
  for (const t of ALL_TABLES) {
    const rows = await fetchAllRows(t);
    console.log(`   - ${t.padEnd(30)}: ${rows.length} dòng`);
  }

  console.log('\n📈 CHỈ SỐ KIỂM TOÁN KHỚP CHÉO:');
  console.log(`   - FK mồ côi (HOADONDETAIL/CAUHINH/pos_orders/KHO_LEDGER): ${orphanDetails.length}/${orphanCfg.length}/${orphanOrders.length}/${orphanLedger.length}`);
  console.log(`   - Khách hàng sai lệch Tổng chi tiêu vs Hóa đơn: ${mismatchedCust.length}`);
  console.log(`   - Số ngày có phát sinh hóa đơn (mục tiêu >= 85/90): ${distinctDays.size} ngày`);
  console.log(`   - Số hóa đơn hủy đối soát: ${cancelledCount} đơn`);
  console.log(`   - Doanh thu hôm nay (${todayTag}): ${todayRevenue.toLocaleString('vi-VN')}đ`);

  if (
    orphanDetails.length > 0 ||
    orphanCfg.length > 0 ||
    orphanOrders.length > 0 ||
    orphanLedger.length > 0 ||
    mismatchedCust.length > 0 ||
    distinctDays.size < 85 ||
    cancelledCount < 5 ||
    todayRevenue <= 0
  ) {
    console.error('\n❌ KIỂM TOÁN SAU SEED THẤT BẠI!');
    process.exit(1);
  }

  console.log('\n✅ HOÀN TẤT SEED & KIỂM TOÁN 100% ĐẠT CHUẨN BÁO CÁO THỰC TẬP & ĐỒ ÁN!\n');
}

main().catch((err) => {
  console.error('\n❌ LỖI SEED DATABASE:', err);
  process.exit(1);
});
