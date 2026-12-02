/**
 * Script kiểm thử trình duyệt thật trên STAGING cho 6 đối tượng + 4 luồng nghiệp vụ đầu cuối
 * (đối chiếu với docs/stable/manual-role-test-checklist.md).
 *
 * Cách chạy:
 *   npm run build
 *   node scripts/run-manual-role-checklist.mjs
 *
 * Lưu ý an toàn:
 * - Luôn chạy `node scripts/check-env.mjs` và chặn cứng nếu E2E_BASE_URL trỏ vào production.
 * - Tuyệt đối không lưu mật khẩu cố định trong mã nguồn; dùng `STAGING_TEST_PASSWORD` hoặc tự sinh ngẫu nhiên trong RAM.
 */
import { spawn, execSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';

dotenv.config({ path: path.resolve('.env.local') });

const DEFAULT_PORT = 3102;
const EXPLICIT_BASE_URL = (process.env.E2E_BASE_URL || '').trim().replace(/\/+$/, '');
const BASE_URL = EXPLICIT_BASE_URL || `http://127.0.0.1:${DEFAULT_PORT}`;
const STAGING_TEST_PASSWORD =
  process.env.STAGING_TEST_PASSWORD || `Stg_${crypto.randomBytes(12).toString('base64url')}!1a`;

const BROWSER_CANDIDATES = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

const TEST_ACCOUNTS = [
  { username: 'test_admin', fullName: 'Test Admin', role: 'Admin', position: 'Quản trị viên', phone: '0987654301' },
  { username: 'test_quanly', fullName: 'Test Quản Lý', role: 'Quản lý', position: 'Quản lý cửa hàng', phone: '0987654302' },
  { username: 'test_thungan', fullName: 'Test Thu Ngân', role: 'Thu ngân', position: 'Thu ngân', phone: '0987654321' },
  { username: 'test_phache', fullName: 'Test Pha Chế', role: 'Pha chế', position: 'Pha chế / Bếp', phone: '0987654304' },
  { username: 'test_thukho', fullName: 'Test Thủ Kho', role: 'Thủ kho', position: 'Thủ kho', phone: '0987654305' },
];

const results = [];
function record(id, pass, note) {
  results.push({ id, status: pass ? 'Pass' : 'Fail', note });
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${id}: ${note}`);
}

function assertSafeTargetUrl(targetUrl) {
  let hostname = '';
  try {
    hostname = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    console.error(`❌ URL không hợp lệ: ${targetUrl}`);
    process.exit(1);
  }
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
  const isForbidden =
    hostname === 'h2milktea.vercel.app' ||
    (!isLocal && !hostname.includes('staging') && !hostname.includes('preview'));
  if (isForbidden) {
    console.error(`❌ BỊ CHẶN AN TOÀN: Không được phép chạy test vào production (${targetUrl}).`);
    process.exit(1);
  }
}

function findBrowserExecutable() {
  for (const candidate of BROWSER_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Hết thời gian chờ server Next.js khởi động tại ${url}`);
}

async function ensureStagingAccounts(admin) {
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listErr) throw listErr;
  const authUsers = listData?.users || [];

  const { data: dsnvRows } = await admin.from('DSNV').select('_RowNumber, username');
  let nextRow = Array.isArray(dsnvRows)
    ? dsnvRows.reduce((m, r) => Math.max(m, parseInt(r?._RowNumber) || 0), 1) + 1
    : 100;

  // Dọn các tài khoản Auth @staging.local dư thừa (nếu từng bị tạo trước bản vá aa56f6d)
  for (const stale of authUsers) {
    if (String(stale.email || '').toLowerCase().endsWith('@staging.local')) {
      await admin.auth.admin.deleteUser(stale.id);
    }
  }

  for (const acc of TEST_ACCOUNTS) {
    const email = `${acc.username}@h2.com`;
    const matched = authUsers.find(
      (u) => String(u.email || '').toLowerCase() === email
    );

    if (matched) {
      const { error: updateErr } = await admin.auth.admin.updateUserById(matched.id, {
        password: STAGING_TEST_PASSWORD,
        email_confirm: true,
        user_metadata: {
          username: acc.username,
          name: acc.fullName,
          full_name: acc.fullName,
          role: acc.role,
        },
      });
      if (updateErr) throw updateErr;
    } else {
      const { error: createErr } = await admin.auth.admin.createUser({
        email,
        password: STAGING_TEST_PASSWORD,
        email_confirm: true,
        user_metadata: {
          username: acc.username,
          name: acc.fullName,
          full_name: acc.fullName,
          role: acc.role,
        },
      });
      if (createErr) throw createErr;
    }

    const existsInDsnv = Array.isArray(dsnvRows) && dsnvRows.some((r) => r.username === acc.username);
    const rowPayload = {
      username: acc.username,
      password: STAGING_TEST_PASSWORD,
      'Họ và Tên': acc.fullName,
      'Chức vụ': acc.position,
      'Phòng': 'Kiểm thử STAGING',
      'Phân quyền': acc.role,
      Email: `${acc.username}@staging.local`,
      'Số điện thoại': acc.phone,
      'Quyền View': 'all',
    };

    if (existsInDsnv) {
      await admin.from('DSNV').update(rowPayload).eq('username', acc.username);
    } else {
      await admin.from('DSNV').insert({ ...rowPayload, _RowNumber: String(nextRow++) });
    }
  }
  console.log('[SETUP] Đã tạo/đồng bộ xong 5 tài khoản test trên STAGING Auth & DSNV.');
}

async function loginAs(browser, username, password = STAGING_TEST_PASSWORD) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').first().click();
  try {
    await page.waitForURL((url) => !url.pathname.endsWith('/login') && url.pathname !== '/', { timeout: 20000 });
  } catch (err) {
    const bodySnippet = await page.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => '');
    throw new Error(`Login timeout cho ${username} (url=${page.url()}). UI text: ${bodySnippet} | consoleErrors=${consoleErrors.join('; ')}`);
  }
  await page.waitForTimeout(700);
  return { context, page };
}

async function run() {
  assertSafeTargetUrl(BASE_URL);
  execSync('node scripts/check-env.mjs', { stdio: 'inherit' });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Thiếu cấu hình Supabase STAGING trong .env.local');
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  await ensureStagingAccounts(admin);

  const { data: tableRows } = await admin.from('DSBAN').select('IDBAN, "Tên bàn", "Trạng thái"').limit(5);
  const activeTable =
    tableRows?.find((t) => !['Bảo trì', 'Ngừng hoạt động'].includes(String(t['Trạng thái'] || ''))) ||
    { IDBAN: 'B001', 'Tên bàn': 'Bàn 01', 'Trạng thái': 'Trống' };

  const { data: productRows } = await admin
    .from('DMHH')
    .select('IDSP, "Tên sản phẩm", "Đơn giá", "Đơn vị tính", "Trạng thái"')
    .eq('Trạng thái', 'Hoạt động')
    .limit(3);
  const sampleProduct = productRows?.[0] || {
    IDSP: 'SP001',
    'Tên sản phẩm': 'Trà Sữa Truyền Thống',
    'Đơn giá': 25000,
    'Đơn vị tính': 'Ly',
  };

  let smsMockServer = null;
  let smsWebhookUrl = process.env.SMS_WEBHOOK_URL || '';
  if (!EXPLICIT_BASE_URL) {
    smsMockServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise((resolve) => smsMockServer.listen(0, '127.0.0.1', resolve));
    const addr = smsMockServer.address();
    smsWebhookUrl = `http://127.0.0.1:${addr.port}/sms`;
  }

  let server = null;
  if (!EXPLICIT_BASE_URL) {
    if (!fs.existsSync(path.resolve('.next'))) {
      throw new Error('Chưa có thư mục .next. Vui lòng chạy `npm run build` trước.');
    }
    server = spawn('npx', ['next', 'start', '-p', String(DEFAULT_PORT)], {
      shell: true,
      env: { ...process.env, SMS_WEBHOOK_URL: smsWebhookUrl },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  let browser;
  const createdInvoiceIds = [];
  const createdOrderIds = [];
  const createdTempUsers = [];
  const originalTableStatus = activeTable['Trạng thái'] || 'Trống';

  try {
    await waitForServer(`${BASE_URL}/`);
    console.log(`[E2E] Server STAGING sẵn sàng tại ${BASE_URL}`);

    browser = await chromium.launch({
      ...(findBrowserExecutable() ? { executablePath: findBrowserExecutable() } : {}),
      headless: true,
    });

    // =========================================================================
    // 1. KHÁCH ẨN DANH (ANON-01 .. ANON-06)
    // =========================================================================
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await page.goto(`${BASE_URL}/order/menu?table=${encodeURIComponent(activeTable.IDBAN)}`, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });

      const anon1 = await page.evaluate(async () => {
        const res = await fetch('/api/orders?catalog=1');
        const json = await res.json().catch(() => ({}));
        const imgs = Array.from(document.querySelectorAll('img')).length;
        return { status: res.status, count: json?.products?.length || 0, imgs };
      });
      record('ANON-01', anon1.status === 200 && anon1.count > 0, `Catalog HTTP ${anon1.status}, ${anon1.count} món, ${anon1.imgs} thẻ <img>`);

      await page.goto(`${BASE_URL}/order/cart?table=${encodeURIComponent(activeTable.IDBAN)}`, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });
      const cartOk = page.url().includes('/order/cart');
      await page.goto(`${BASE_URL}/order/status?table=${encodeURIComponent(activeTable.IDBAN)}`, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });
      record('ANON-02', cartOk && page.url().includes('/order/status'), 'Truy cập /order/cart & /order/status ẩn danh không bị 401/redirect');

      const anon3 = await page.evaluate(async () => {
        const res = await fetch('/api/ai/customer-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'Quán có trà sữa trân châu không?', history: [] }),
        });
        const j = await res.json().catch(() => ({}));
        return { status: res.status, hasReply: Boolean(j.reply || j.message || j.answer || j.text || j.success) };
      });
      record('ANON-03', anon3.status === 200 && anon3.hasReply, `POST /api/ai/customer-chat HTTP ${anon3.status}`);

      const anon4 = await page.evaluate(async () => {
        const r1 = await fetch('/api/db?table=DSNV');
        const r2 = await fetch('/api/print/dispatch');
        return { db: r1.status, print: r2.status };
      });
      record('ANON-04', anon4.db === 401 && anon4.print === 401, `GET /api/db=${anon4.db}, GET /api/print/dispatch=${anon4.print}`);

      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 30000 });
      const anon5 = await page.evaluate(async () => {
        const call = async (contact) => {
          const r = await fetch('/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'send_otp', method: 'email', contact }),
          });
          return { status: r.status, body: await r.json() };
        };
        const a = await call('test_thungan@staging.local');
        const b = await call('khongtontai_xyz@example.com');
        return { a, b };
      });
      const sameMsg =
        anon5.a.status === 200 &&
        anon5.b.status === 200 &&
        anon5.a.body.message === anon5.b.body.message &&
        !anon5.a.body.username &&
        !anon5.b.body.username &&
        String(anon5.a.body.message).includes('Quản lý');
      const { data: postAnonAuthList } = await admin.auth.admin.listUsers({ perPage: 1000 });
      const createdAnonStagingEmail = (postAnonAuthList?.users || []).some((u) =>
        String(u.email || '').toLowerCase().endsWith('@staging.local')
      );
      record(
        'ANON-05',
        sameMsg && !createdAnonStagingEmail,
        `send_otp tồn tại & không tồn tại cùng HTTP 200, message đồng nhất kèm gợi ý Quản lý; tạo Auth @staging.local=${createdAnonStagingEmail}`
      );

      const anon6 = await page.evaluate(async () => {
        const statuses = [];
        for (let i = 0; i < 4; i++) {
          const r = await fetch('/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'send_otp', method: 'email', contact: `rl_${Date.now()}@example.com`.replace(/rl_\d+/, 'ratelimit_fixed') }),
          });
          statuses.push(r.status);
        }
        return statuses;
      });
      record('ANON-06', anon6[0] === 200 && anon6[2] === 200 && anon6[3] === 429, `4 lần gửi OTP liên tiếp: [${anon6.join(', ')}]`);

      await ctx.close();
    }

    // =========================================================================
    // 2. THU NGÂN (TN-01 .. TN-08)
    // =========================================================================
    {
      const { context, page } = await loginAs(browser, 'test_thungan');
      record('TN-01', !page.url().endsWith('/login') && page.url() !== `${BASE_URL}/`, `Đăng nhập test_thungan -> ${new URL(page.url()).pathname}`);

      await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      record('TN-02', await page.evaluate(() => document.body.innerText.length > 100), 'Tải giao diện /pos cho Thu ngân thành công');

      await page.goto(`${BASE_URL}/orders`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const tn3Api = await page.evaluate(async () => {
        const r = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ table: 'HOADON', action: 'update', data: { IDHOADON: 'HD_NON_EXISTENT', 'Trạng thái': 'Đã hủy' } }),
        });
        return r.status;
      });
      const tn3UiHasCancel = await page.locator('text=Hủy hóa đơn (Kiểm toán)').count();
      record('TN-03', tn3UiHasCancel === 0 && tn3Api === 403, `UI ẩn nút Hủy hóa đơn (${tn3UiHasCancel}), API POST HOADON 'Đã hủy'=${tn3Api}`);

      await page.goto(`${BASE_URL}/kitchen`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const tn4BtnCount = await page.locator('button:has-text("Làm sạch bếp")').count();
      const tn4Api = await page.evaluate(async () => (await fetch('/api/kitchen/clear-stale', { method: 'POST' })).status);
      record('TN-04', tn4BtnCount === 0 && tn4Api === 403, `Số nút 'Làm sạch bếp'=${tn4BtnCount}, POST clear-stale=${tn4Api}`);

      await page.goto(`${BASE_URL}/menu/products`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const pAdd = await page.locator('button:has-text("Thêm sản phẩm")').count();
      const pAi = await page.locator('button:has-text("Thêm bằng AI")').count();
      await page.goto(`${BASE_URL}/menu/nguyenlieu`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const mAdd = await page.locator('button:has-text("Thêm nguyên vật liệu")').count();
      const mAi = await page.locator('button:has-text("Nhập số lượng nhanh bằng AI")').count();
      record('TN-05', pAdd + pAi + mAdd + mAi === 0, `menu/products(add=${pAdd},ai=${pAi}), menu/nguyenlieu(add=${mAdd},ai=${mAi})`);

      await page.goto(`${BASE_URL}/reports/staff`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const tn6 = await page.evaluate(async () => {
        const r = await fetch('/api/db?table=DSNV&fields=minimal');
        const j = await r.json();
        const first = j?.data?.[0] || {};
        return { status: r.status, count: Array.isArray(j?.data) ? j.data.length : 0, keys: Object.keys(first).sort() };
      });
      record(
        'TN-06',
        tn6.status === 200 && tn6.count > 1 && JSON.stringify(tn6.keys) === JSON.stringify(['Chức vụ', 'Họ và Tên', 'id']),
        `GET DSNV?fields=minimal HTTP ${tn6.status}, ${tn6.count} dòng, keys=[${tn6.keys.join(', ')}]`
      );

      await page.goto(`${BASE_URL}/nhanvien`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const tn7Banner = await page.locator('text=chỉ xem hồ sơ cá nhân').count();
      const tn7AddBtn = await page.locator('button:has-text("Thêm nhân viên")').count();
      record('TN-07', tn7Banner > 0 && tn7AddBtn === 0, `Banner chỉ xem=${tn7Banner}, nút Thêm nhân viên=${tn7AddBtn}`);

      await page.goto(`${BASE_URL}/receipt-settings`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const tn8 = await page.evaluate(async () => {
        const r = await fetch('/api/print/dispatch', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bridgeUrl: 'http://127.0.0.1:18181' }),
        });
        const j = await r.json().catch(() => ({}));
        return { status: r.status, error: j.error || '' };
      });
      record('TN-08', tn8.status === 403 && Boolean(tn8.error), `PUT /api/print/dispatch HTTP ${tn8.status}: "${tn8.error}"`);

      await context.close();
    }

    // =========================================================================
    // 3. PHA CHẾ / BẾP (PC-01 .. PC-04) — PC-02 ĐÃ CẬP NHẬT: CHỈ QUẢN LÝ/ADMIN
    // =========================================================================
    {
      const { context, page } = await loginAs(browser, 'test_phache');
      await page.goto(`${BASE_URL}/kitchen`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(700);
      const pc1Ok = await page.evaluate(() => document.body.innerText.includes('KDS') || document.body.innerText.includes('Bếp'));
      record('PC-01', pc1Ok, 'Mở /kitchen thành công với vai trò Pha chế');

      const clearBtnCount = await page.locator('button:has-text("Làm sạch bếp")').count();
      const pc2Api = await page.evaluate(async () => (await fetch('/api/kitchen/clear-stale', { method: 'POST' })).status);
      record('PC-02', clearBtnCount === 0 && pc2Api === 403, `Pha chế bị ẩn nút 'Làm sạch bếp' (${clearBtnCount}) & POST clear-stale=${pc2Api} (chỉ Quản lý/Admin)`);

      await page.goto(`${BASE_URL}/inventory/transactions`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const pc3TxAdd = await page.locator('button:has-text("Thêm giao dịch")').count();
      const pc3TxAi = await page.locator('button:has-text("Nhập/Xuất nhanh bằng AI")').count();
      await page.goto(`${BASE_URL}/inventory/suppliers`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const pc3SupAdd = await page.locator('button:has-text("Thêm nhà cung cấp")').count();
      record('PC-03', pc3TxAdd + pc3TxAi + pc3SupAdd === 0, `transactions(add=${pc3TxAdd},ai=${pc3TxAi}), suppliers(add=${pc3SupAdd})`);

      const pc4 = await page.evaluate(async () => {
        const rMat = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ table: 'NGUYENLIEU', action: 'create', data: { IDNguyenLieu: 'NL_BLOCKED', 'Tên nguyên liệu': 'Test' } }),
        });
        const rInv = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ table: 'HOADON', action: 'update', data: { IDHOADON: 'HD_BLOCKED', 'Trạng thái': 'Đã hủy' } }),
        });
        return { mat: rMat.status, inv: rInv.status };
      });
      record('PC-04', pc4.mat === 403 && pc4.inv === 403, `POST NGUYENLIEU=${pc4.mat}, POST HOADON 'Đã hủy'=${pc4.inv}`);

      await context.close();
    }

    // =========================================================================
    // 4. THỦ KHO (TK-01 .. TK-04)
    // =========================================================================
    {
      const { context, page } = await loginAs(browser, 'test_thukho');
      await page.goto(`${BASE_URL}/menu/nguyenlieu`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const tk1Add = await page.locator('button:has-text("Thêm nguyên vật liệu")').count();
      const tk1Ai = await page.locator('button:has-text("Nhập số lượng nhanh bằng AI")').count();
      record('TK-01', tk1Add > 0 && tk1Ai > 0, `menu/nguyenlieu: nút Thêm=${tk1Add}, nút AI=${tk1Ai}`);

      await page.goto(`${BASE_URL}/inventory/transactions`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const tk2Tx = await page.locator('button:has-text("Thêm giao dịch")').count();
      await page.goto(`${BASE_URL}/inventory/stocktake`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const tk2St = await page.locator('button:has-text("Thêm kiểm kê")').count();
      await page.goto(`${BASE_URL}/inventory/suppliers`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const tk2Sup = await page.locator('button:has-text("Thêm nhà cung cấp")').count();
      record('TK-02', tk2Tx > 0 && tk2St > 0 && tk2Sup > 0, `Thủ kho thấy nút Thêm: transactions=${tk2Tx}, stocktake=${tk2St}, suppliers=${tk2Sup}`);

      await page.goto(`${BASE_URL}/menu/products`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const tk3ProdAdd = await page.locator('button:has-text("Thêm sản phẩm")').count();
      const tk3ApiBom = await page.evaluate(async () => {
        const r = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ table: 'CAUHINH', action: 'create', data: { IDCauHinh: 'CH_BLOCKED' } }),
        });
        return r.status;
      });
      record('TK-03', tk3ProdAdd === 0 && tk3ApiBom === 403, `menu/products nút Thêm=${tk3ProdAdd}, POST CAUHINH=${tk3ApiBom}`);

      await page.goto(`${BASE_URL}/kitchen`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const tk4Clear = await page.locator('button:has-text("Làm sạch bếp")').count();
      record('TK-04', tk4Clear === 0, `Thủ kho tại /kitchen thấy nút 'Làm sạch bếp'=${tk4Clear}`);

      await context.close();
    }

    // =========================================================================
    // 5. QUẢN LÝ (QL-01 .. QL-04) — QL-04 ĐÃ SỬA: 0 NÚT THÊM NV
    // =========================================================================
    {
      const { context, page } = await loginAs(browser, 'test_quanly');
      await page.goto(`${BASE_URL}/menu/products`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const ql1Add = await page.locator('button:has-text("Thêm sản phẩm")').count();
      const ql1Ai = await page.locator('button:has-text("Thêm bằng AI")').count();
      record('QL-01', ql1Add > 0 && ql1Ai > 0, `Quản lý thấy nút Thêm SP=${ql1Add}, Thêm bằng AI=${ql1Ai}`);

      const ql2Status = await page.evaluate(async () => {
        const r = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ table: 'HOADON', action: 'update', data: { IDHOADON: 'NON_EXISTENT_QL_CHECK', 'Trạng thái': 'Đã hủy' } }),
        });
        return r.status;
      });
      record('QL-02', ql2Status !== 401 && ql2Status !== 403, `Quản lý gọi update 'Đã hủy' không bị chặn quyền (HTTP ${ql2Status})`);

      await page.goto(`${BASE_URL}/receipt-settings`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const ql3Status = await page.evaluate(async () => {
        const getR = await fetch('/api/print/dispatch');
        const cur = await getR.json().catch(() => ({}));
        const putR = await fetch('/api/print/dispatch', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cur?.config || { bridgeUrl: 'http://127.0.0.1:18181' }),
        });
        return putR.status;
      });
      record('QL-03', ql3Status === 200, `Quản lý PUT /api/print/dispatch HTTP ${ql3Status}`);

      await page.goto(`${BASE_URL}/nhanvien`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const ql4AddBtn = await page.locator('button:has-text("Thêm nhân viên")').count();
      const ql4AddMobileBtn = await page.locator('button:text-is("Thêm")').count();
      const ql4CreateApi = await page.evaluate(async (p) => {
        const r = await fetch('/api/auth/create-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'should_block_mgr', password: p }),
        });
        return r.status;
      }, STAGING_TEST_PASSWORD);
      record(
        'QL-04',
        ql4AddBtn === 0 && ql4AddMobileBtn === 0 && ql4CreateApi === 403,
        `Quản lý tại /nhanvien: nút Thêm NV=${ql4AddBtn}, nút Thêm mobile=${ql4AddMobileBtn}, POST create-user=${ql4CreateApi}`
      );

      await context.close();
    }

    // =========================================================================
    // 6. ADMIN (AD-01 .. AD-03)
    // =========================================================================
    {
      const { context, page } = await loginAs(browser, 'test_admin');
      await page.goto(`${BASE_URL}/nhanvien`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      const ad1AddBtn = await page.locator('button:has-text("Thêm nhân viên")').count();
      const tempUser = `tmp_e2e_${Date.now().toString().slice(-5)}`;
      const ad1Create = await page.evaluate(
        async ({ u, p }) => {
          const r = await fetch('/api/auth/create-user', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: u,
              password: p,
              employeeData: { username: u, 'Họ và Tên': 'Temp E2E User', 'Phân quyền': 'Thu ngân' },
            }),
          });
          return r.status;
        },
        { u: tempUser, p: STAGING_TEST_PASSWORD }
      );
      createdTempUsers.push(tempUser);
      record('AD-01', ad1AddBtn >= 2 && ad1Create === 200, `Admin thấy nút Thêm NV (${ad1AddBtn} vị trí), POST create-user=${ad1Create}`);

      await page.goto(`${BASE_URL}/settings/features`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const ad2SaveBtn = await page.locator('button:has-text("Lưu")').count();
      record('AD-02', ad2SaveBtn > 0, `Admin tại /settings/features có nút Lưu (${ad2SaveBtn})`);

      await page.goto(`${BASE_URL}/nhanvien`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);
      const ad3Btn = await page.locator('button:has-text("Quản lý đăng nhập & Thiết bị")').count();
      record('AD-03', ad3Btn > 0, `Admin thấy nút 'Quản lý đăng nhập & Thiết bị' (${ad3Btn})`);

      await context.close();
    }

    // =========================================================================
    // 7. LUỒNG NGHIỆP VỤ THẬT TRÊN STAGING (FLOW-01 .. FLOW-04)
    // =========================================================================
    // FLOW-01: Thu ngân thanh toán Tiền mặt + Chuyển khoản -> xuất hiện ở /orders
    {
      const { context, page } = await loginAs(browser, 'test_thungan');
      const unitPrice = Number(sampleProduct['Đơn giá']) || 25000;
      const cashInvId = `HD_E2E_CASH_${Date.now()}`;
      const bankInvId = `HD_E2E_BANK_${Date.now()}`;
      createdInvoiceIds.push(cashInvId, bankInvId);

      const flow1Res = await page.evaluate(
        async ({ prod, price, cashId, bankId }) => {
          const checkout = async (invoiceId, paymentType) => {
            const r = await fetch('/api/pos/checkout', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tableId: 'Khách mua về',
                tableName: 'Khách mua về',
                invoiceId,
                employee: 'Test Thu Ngân',
                totalAmount: price,
                idempotencyKey: `idem_${invoiceId}`,
                paymentForm: {
                  customer: 'Khách E2E STAGING',
                  discount: 0,
                  paidAmount: price,
                  paymentType,
                  totalAmount: price,
                  note: '[E2E TEST]',
                },
                cart: [
                  {
                    id: prod.IDSP,
                    name: prod['Tên sản phẩm'],
                    price,
                    quantity: 1,
                    unit: prod['Đơn vị tính'] || 'Ly',
                  },
                ],
              }),
            });
            return { status: r.status, body: await r.json().catch(() => ({})) };
          };
          const cash = await checkout(cashId, 'Tiền mặt');
          const bank = await checkout(bankId, 'Chuyển khoản');
          return { cash, bank };
        },
        { prod: sampleProduct, price: unitPrice, cashId: cashInvId, bankId: bankInvId }
      );

      await page.goto(`${BASE_URL}/orders`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(1000);
      const searchInput = page.locator('input[placeholder*="Tìm kiếm"]').first();
      await searchInput.fill('HD_E2E_');
      await page.waitForTimeout(500);
      const ordersText = await page.evaluate(() => document.body.innerText);
      const bothVisible = ordersText.includes(cashInvId) && ordersText.includes(bankInvId);
      record(
        'FLOW-01',
        flow1Res.cash.status === 200 && flow1Res.bank.status === 200 && bothVisible,
        `Checkout Tiền mặt=${flow1Res.cash.status}, Chuyển khoản=${flow1Res.bank.status}, hiển thị cả 2 mã ở /orders=${bothVisible}`
      );
      await context.close();
    }

    // FLOW-02: Pha chế nhận đơn thật trên KDS /kitchen và đổi trạng thái
    {
      const cashierSession = await loginAs(browser, 'test_thungan');
      const posOrderCreate = await cashierSession.page.evaluate(
        async ({ prod, tbl }) => {
          const idem = `e2e_flow02_${Date.now()}`;
          const r = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'POS_COUNTER',
              tableId: tbl.IDBAN,
              idempotencyKey: idem,
              note: '[E2E FLOW-02 KDS]',
              items: [{ productId: prod.IDSP, quantity: 1 }],
            }),
          });
          return { status: r.status, body: await r.json().catch(() => ({})) };
        },
        { prod: sampleProduct, tbl: activeTable }
      );
      const flow2OrderId = posOrderCreate.body?.orderId;
      if (flow2OrderId) createdOrderIds.push(flow2OrderId);
      await cashierSession.context.close();

      const baristaSession = await loginAs(browser, 'test_phache');
      await baristaSession.page.goto(`${BASE_URL}/kitchen`, { waitUntil: 'networkidle', timeout: 30000 });
      await baristaSession.page.waitForTimeout(1000);
      const kdsUpdate = flow2OrderId
        ? await baristaSession.page.evaluate(
            async ({ orderId }) => {
              const listRes = await fetch('/api/kitchen/orders', { cache: 'no-store' });
              const listJson = await listRes.json().catch(() => ({}));
              const foundInKds = Array.isArray(listJson.orders) && listJson.orders.some((o) => o.id === orderId);
              const rPrep = await fetch('/api/kitchen/update-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, status: 'preparing' }),
              });
              const rReady = await fetch('/api/kitchen/update-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, status: 'ready' }),
              });
              return { foundInKds, prep: rPrep.status, ready: rReady.status };
            },
            { orderId: flow2OrderId }
          )
        : { foundInKds: false, prep: 0, ready: 0 };
      const { data: kdsDbRow } = flow2OrderId
        ? await admin.from('pos_orders').select('kitchen_status').eq('id', flow2OrderId).single()
        : { data: null };
      record(
        'FLOW-02',
        posOrderCreate.status === 200 &&
          Boolean(flow2OrderId) &&
          kdsUpdate.foundInKds &&
          kdsUpdate.prep === 200 &&
          kdsUpdate.ready === 200 &&
          kdsDbRow?.kitchen_status === 'ready',
        `Tạo đơn=${posOrderCreate.status}, thấy ở KDS=${kdsUpdate.foundInKds}, preparing=${kdsUpdate.prep}, ready=${kdsUpdate.ready}, DB=${kdsDbRow?.kitchen_status}`
      );
      await baristaSession.context.close();
    }

    // FLOW-03: QR End-to-End (Khách đặt QR -> Quầy duyệt -> KDS -> Thanh toán -> Khách thấy trạng thái cuối)
    {
      const guestCtx = await browser.newContext();
      const guestPage = await guestCtx.newPage();
      await guestPage.goto(`${BASE_URL}/order/menu?table=${encodeURIComponent(activeTable.IDBAN)}`, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });

      const qrRes = await guestPage.evaluate(
        async ({ prod, tbl }) => {
          const idem = `e2e_flow03_qr_${Date.now()}`;
          const r = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'QR_TABLE',
              tableId: tbl.IDBAN,
              idempotencyKey: idem,
              note: '[E2E FLOW-03 QR]',
              items: [{ productId: prod.IDSP, quantity: 1, size: 'M' }],
            }),
          });
          return { status: r.status, body: await r.json().catch(() => ({})) };
        },
        { prod: sampleProduct, tbl: activeTable }
      );
      const qrOrderId = qrRes.body?.orderId;
      const trackingToken = qrRes.body?.trackingToken;
      if (qrOrderId) createdOrderIds.push(qrOrderId);

      // Thu ngân duyệt đơn & thanh toán
      const cashierSession = await loginAs(browser, 'test_thungan');
      const acceptRes = qrOrderId
        ? await cashierSession.page.evaluate(async (id) => {
            const r = await fetch('/api/pos/orders/decision', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, decision: 'accept' }),
            });
            return r.status;
          }, qrOrderId)
        : 0;

      // Pha chế kiểm tra đơn xuất hiện trên KDS & chuyển ready
      const baristaSession = await loginAs(browser, 'test_phache');
      const kdsFlow3 = qrOrderId
        ? await baristaSession.page.evaluate(async (id) => {
            const lr = await fetch('/api/kitchen/orders', { cache: 'no-store' });
            const lj = await lr.json().catch(() => ({}));
            const seen = Array.isArray(lj.orders) && lj.orders.some((o) => o.id === id);
            const ur = await fetch('/api/kitchen/update-order', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: id, status: 'ready' }),
            });
            return { seen, readyStatus: ur.status };
          }, qrOrderId)
        : { seen: false, readyStatus: 0 };
      await baristaSession.context.close();

      // Thu ngân thanh toán đơn QR
      const qrInvId = `HD_E2E_QR_${Date.now()}`;
      createdInvoiceIds.push(qrInvId);
      const qrPrice = Number(sampleProduct['Đơn giá']) || 25000;
      const checkoutQrRes = qrOrderId
        ? await cashierSession.page.evaluate(
            async ({ tbl, invId, prod, price, orderId }) => {
              const r = await fetch('/api/pos/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  tableId: tbl.IDBAN,
                  tableName: tbl['Tên bàn'] || tbl.IDBAN,
                  invoiceId: invId,
                  employee: 'Test Thu Ngân',
                  totalAmount: price,
                  linkedOrderIds: [orderId],
                  idempotencyKey: `idem_${invId}`,
                  paymentForm: {
                    customer: 'Khách QR E2E',
                    discount: 0,
                    paidAmount: price,
                    paymentType: 'Tiền mặt',
                    totalAmount: price,
                    note: '[E2E FLOW-03]',
                  },
                  cart: [{ id: prod.IDSP, name: prod['Tên sản phẩm'], price, quantity: 1, unit: prod['Đơn vị tính'] || 'Ly' }],
                }),
              });
              return r.status;
            },
            { tbl: activeTable, invId: qrInvId, prod: sampleProduct, price: qrPrice, orderId: qrOrderId }
          )
        : 0;
      await cashierSession.context.close();

      // Khách ẩn danh mở /order/status?token=... kiểm tra trạng thái cuối
      await guestPage.goto(`${BASE_URL}/order/status?token=${encodeURIComponent(trackingToken || '')}`, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });
      await guestPage.waitForTimeout(800);
      const guestStatusApi = trackingToken
        ? await guestPage.evaluate(async (tok) => {
            const r = await fetch(`/api/orders?token=${encodeURIComponent(tok)}`, { cache: 'no-store' });
            const j = await r.json().catch(() => ({}));
            return {
              status: r.status,
              order_status: j?.order?.order_status,
              kitchen_status: j?.order?.kitchen_status,
              payment_status: j?.order?.payment_status,
              bodyText: document.body.innerText,
            };
          }, trackingToken)
        : { status: 0, order_status: undefined, kitchen_status: undefined, payment_status: undefined, bodyText: '' };

      const flow3Pass =
        qrRes.status === 200 &&
        Boolean(qrOrderId) &&
        acceptRes === 200 &&
        kdsFlow3.seen &&
        kdsFlow3.readyStatus === 200 &&
        checkoutQrRes === 200 &&
        guestStatusApi.order_status === 'completed' &&
        guestStatusApi.payment_status === 'paid' &&
        (guestStatusApi.bodyText.includes('thanh toán') || guestStatusApi.bodyText.includes('Hoàn'));

      record(
        'FLOW-03',
        flow3Pass,
        `QR=${qrRes.status}, duyệt=${acceptRes}, KDS(seen=${kdsFlow3.seen},ready=${kdsFlow3.readyStatus}), checkout=${checkoutQrRes}, khách thấy=(${guestStatusApi.order_status}/${guestStatusApi.kitchen_status}/${guestStatusApi.payment_status})`
      );
      await guestCtx.close();
    }

    // FLOW-04: Quên mật khẩu đủ chuỗi thật trên STAGING (send_otp -> đọc OTP từ app_settings -> verify_otp -> reset_password -> đăng nhập mật khẩu mới)
    {
      const sendR = await fetch(`${BASE_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.77',
        },
        body: JSON.stringify({ action: 'send_otp', method: 'phone', contact: '0987654321' }),
      });
      const sendRes = { status: sendR.status, body: await sendR.json().catch(() => ({})) };

      const { data: otpRow } = await admin
        .from('app_settings')
        .select('value')
        .eq('key', 'auth_password_reset_otps')
        .maybeSingle();

      const savedOtp = otpRow?.value?.test_thungan;
      if (savedOtp?.otp) {
        const verifyR = await fetch(`${BASE_URL}/api/auth/forgot-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.77',
          },
          body: JSON.stringify({ action: 'verify_otp', method: 'phone', contact: '0987654321', otp: savedOtp.otp }),
        });
        const verifyRes = { status: verifyR.status, body: await verifyR.json().catch(() => ({})) };
        const newResetPass = `Rst_${crypto.randomBytes(10).toString('base64url')}!2b`;
        const resetR = await fetch(`${BASE_URL}/api/auth/forgot-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.77',
          },
          body: JSON.stringify({
            action: 'reset_password',
            method: 'phone',
            contact: '0987654321',
            otp: savedOtp.otp,
            newPassword: newResetPass,
            confirmPassword: newResetPass,
          }),
        });

        let loginWithNewPassOk = false;
        if (resetR.status === 200) {
          try {
            const resetSession = await loginAs(browser, 'test_thungan', newResetPass);
            loginWithNewPassOk = !resetSession.page.url().endsWith('/login') && resetSession.page.url() !== `${BASE_URL}/`;
            await resetSession.context.close();
          } catch {
            loginWithNewPassOk = false;
          }
        }

        // Khôi phục lại mật khẩu test ban đầu trên STAGING
        const { data: l } = await admin.auth.admin.listUsers({ perPage: 1000 });
        const targetAuth = (l?.users || []).find((u) => String(u.email || '').toLowerCase() === 'test_thungan@h2.com');
        if (targetAuth) {
          await admin.auth.admin.updateUserById(targetAuth.id, { password: STAGING_TEST_PASSWORD });
        }
        await admin.from('DSNV').update({ password: STAGING_TEST_PASSWORD }).eq('username', 'test_thungan');

        record(
          'FLOW-04',
          sendRes.status === 200 && verifyRes.status === 200 && resetR.status === 200 && loginWithNewPassOk,
          `Chuỗi đầy đủ STAGING (mock SMS webhook trong script): send=${sendRes.status} -> đọc OTP app_settings -> verify=${verifyRes.status} -> reset=${resetR.status} -> đăng nhập mật khẩu mới=${loginWithNewPassOk}`
        );
      } else {
        record(
          'FLOW-04',
          false,
          `Không tìm thấy OTP của test_thungan trong app_settings sau send_otp=${sendRes.status}`
        );
      }
    }

    console.log('\n=== SUMMARY ===');
    console.log(JSON.stringify(results));
    const failed = results.filter((r) => r.status === 'Fail');
    if (failed.length > 0) {
      console.error(`Có ${failed.length} ca FAIL.`);
      process.exitCode = 1;
    }
  } finally {
    // Dọn sạch mọi dữ liệu test tạo ra trên STAGING
    if (createdInvoiceIds.length > 0) {
      await admin.from('HOADONDETAIL').delete().in('IDHOADON', createdInvoiceIds);
      await admin.from('HOADON').delete().in('IDHOADON', createdInvoiceIds);
    }
    if (createdOrderIds.length > 0) {
      await admin.from('pos_orders').delete().in('id', createdOrderIds);
    }
    await admin.from('DSBAN').update({ 'Trạng thái': originalTableStatus }).eq('IDBAN', activeTable.IDBAN);
    for (const u of createdTempUsers) {
      await admin.from('DSNV').delete().eq('username', u);
      const { data: l } = await admin.auth.admin.listUsers({ perPage: 1000 });
      const found = l?.users?.find((x) => x.email === `${u}@h2.com` || x.user_metadata?.username === u);
      if (found) await admin.auth.admin.deleteUser(found.id);
    }
    if (smsMockServer) {
      smsMockServer.close();
    }
    if (browser) await browser.close().catch(() => {});
    if (server?.pid) {
      try {
        if (process.platform === 'win32') {
          execSync(`taskkill /PID ${server.pid} /T /F`, { stdio: 'ignore' });
        } else {
          server.kill('SIGTERM');
        }
      } catch {
        server.kill();
      }
    }
  }
}

run().catch((err) => {
  console.error('❌ Lỗi runner checklist:', err);
  process.exit(1);
});
