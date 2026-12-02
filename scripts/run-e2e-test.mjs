import { chromium } from 'playwright-core';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const SCREENSHOT_DIR = path.resolve('docs/agent/screenshots');
const CHROME_PATH =
  process.env.PLAYWRIGHT_EXECUTABLE_PATH ||
  (fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
const USER_DATA_DIR = path.resolve('.tmp-e2e-browser-profile');
const CDP_PORT = 9222;

function assertSafeTargetUrl(targetUrl) {
  let hostname = '';
  try {
    hostname = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    console.error(`❌ E2E_BASE_URL không hợp lệ: ${targetUrl}`);
    process.exit(1);
  }

  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
  const isForbiddenProd =
    hostname === 'h2milktea.vercel.app' ||
    (!isLocal && !hostname.includes('staging') && !hostname.includes('preview'));

  if (isForbiddenProd) {
    console.error(
      `❌ BỊ CHẶN AN TOÀN: Không được phép chạy E2E tự động vào URL production (${targetUrl}). Chỉ cho phép localhost/127.0.0.1 hoặc URL STAGING.`
    );
    process.exit(1);
  }

  execSync('node scripts/check-env.mjs', { stdio: 'inherit' });
}

assertSafeTargetUrl(BASE_URL);

async function launchVisibleChromeOnDesktop() {
  // Kiểm tra xem cửa sổ trình duyệt cổng 9222 đã mở sẵn trên màn hình chưa
  try {
    const existing = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
    if (existing.ok) {
      console.log('✅ Đã kết nối lại vào cửa sổ trình duyệt đang mở trên màn hình của bạn!');
      return chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`, { slowMo: 500 });
    }
  } catch {}

  console.log('🚀 Đang yêu cầu Windows Explorer mở cửa sổ trình duyệt trực tiếp lên màn hình của bạn...');
  const chromeArgs = `--remote-debugging-port=${CDP_PORT} --user-data-dir="${USER_DATA_DIR}" --start-maximized --no-first-run --no-default-browser-check ${BASE_URL}/order?table=B001`;
  const psCmd = `(New-Object -ComObject Shell.Application).ShellExecute('${CHROME_PATH}', '${chromeArgs.replace(/'/g, "''")}')`;
  execSync(`powershell -NoProfile -Command "${psCmd}"`);

  // Chờ cổng CDP 9222 sẵn sàng
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      if (res.ok) {
        console.log('✅ Đã kết nối thành công với cửa sổ Google Chrome trên màn hình của bạn!');
        return chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`, { slowMo: 500 });
      }
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('Không thể kết nối tới cổng điều khiển Chrome (9222).');
}

async function runVisualE2ETest() {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const browser = await launchVisibleChromeOnDesktop();
  const context = browser.contexts()[0] || await browser.newContext({ viewport: null });
  const page = context.pages()[0] || await context.newPage();

  let pageCrashCount = 0;
  page.on('pageerror', err => {
    pageCrashCount++;
    console.error('💥 PAGE CRASH ERROR:', err.message);
  });

  // ==========================================
  // LUỒNG 1: KHÁCH HÀNG ĐẶT MÓN QR (BÀN B001)
  // ==========================================
  console.log('☕ [1/4] Đang mở trang Gọi món QR Bàn 01 (/order?table=B001)...');
  await page.goto(`${BASE_URL}/order?table=B001`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01_qr_welcome_table_B001.png') });

  const startOrderBtn = page.locator('button:has-text("Xem Menu"):visible, button:has-text("Đặt món"):visible, a:has-text("Đặt món"):visible').first();
  if (await startOrderBtn.count() > 0) {
    console.log('👉 Click nút Xem Menu & Đặt Món...');
    await startOrderBtn.click();
    await page.waitForTimeout(1200);
  } else {
    await page.goto(`${BASE_URL}/order/menu?table=B001`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1200);
  }
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02_qr_menu_catalog.png') });

  console.log('👉 Cuộn trang thực đơn xem các món...');
  await page.evaluate(() => window.scrollBy(0, 400));
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollBy(0, -400));
  await page.waitForTimeout(600);

  // ==========================================
  // LUỒNG 2: ĐĂNG NHẬP VÀO HỆ THỐNG
  // ==========================================
  console.log('🔐 [2/4] Đang mở trang đăng nhập...');
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);

  const usernameInput = page.locator('input[name="username"]:visible, input[type="text"]:visible').first();
  const passwordInput = page.locator('input[name="password"]:visible, input[type="password"]:visible').first();
  const loginBtn = page.locator('button[type="submit"]:visible, button:has-text("Đăng nhập"):visible').first();

  if (await usernameInput.count() > 0 && await passwordInput.count() > 0) {
    const testUser = process.env.E2E_USERNAME || '';
    const testPass = process.env.E2E_PASSWORD || '';
    if (testUser && testPass) {
      await usernameInput.fill(testUser);
      await passwordInput.fill(testPass);
      await loginBtn.click();
      await page.waitForTimeout(2000);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06_dashboard.png') });
    } else {
      console.log('ℹ️ Bỏ qua bước tự điền đăng nhập vì chưa truyền E2E_USERNAME / E2E_PASSWORD.');
    }
  }

  // ==========================================
  // LUỒNG 3: TRUY CẬP VÀ THAO TÁC TRÊN POS
  // ==========================================
  console.log('🖥️ [3/4] Mở giao diện POS thu ngân (/pos)...');
  await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07_pos_screen.png') });

  // Mở modal Chọn bàn trước
  const selectTableBtn = page.locator('button:has-text("Chưa chọn"):visible, button:has-text("Chọn bàn"):visible').first();
  if (await selectTableBtn.count() > 0) {
    console.log('👉 Mở danh sách Bàn trên POS...');
    await selectTableBtn.click();
    await page.waitForTimeout(800);
    const tableCardHeading = page.locator('div.fixed.inset-0 h3:visible').first();
    if (await tableCardHeading.count() > 0) {
      const tableName = await tableCardHeading.innerText();
      console.log(`👉 Chọn bàn: ${tableName}...`);
      await tableCardHeading.click();
      await page.waitForTimeout(800);
    }
  }

  // Bấm thêm món Cafe đen nóng và Bạc xỉu vào giỏ hàng
  const item1 = page.locator('h3:has-text("Cafe đen nóng"):visible').first();
  if (await item1.count() > 0) {
    console.log('👉 Click thêm Cafe đen nóng vào giỏ hàng POS...');
    await item1.click();
    await page.waitForTimeout(800);
  }

  const item2 = page.locator('h3:has-text("Bạc xỉu"):visible').first();
  if (await item2.count() > 0) {
    console.log('👉 Click thêm Bạc xỉu vào giỏ hàng POS...');
    await item2.click();
    await page.waitForTimeout(800);
  }

  // Mở Trợ lý AI nếu có
  const aiWidget = page.locator('button[aria-label="Mở trợ lý POS"]:visible').first();
  if (await aiWidget.count() > 0) {
    console.log('👉 Mở bảng Trợ lý AI trên POS...');
    await aiWidget.click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08_pos_ai_assistant.png') });
  }

  // ==========================================
  // LUỒNG 4: GIỮ MÀN HÌNH ĐỂ BẠN QUAN SÁT
  // ==========================================
  console.log('👀 [4/4] Giữ nguyên cửa sổ Google Chrome mở trên màn hình để bạn kiểm tra trực tiếp!');
  await browser.close();
  console.log('🎉 ĐÃ HOÀN THÀNH KIỂM THỬ TỰ ĐỘNG TRÊN GOOGLE CHROME!');
}

runVisualE2ETest().catch((err) => {
  console.error('❌ Lỗi kiểm thử:', err);
  process.exit(1);
});


