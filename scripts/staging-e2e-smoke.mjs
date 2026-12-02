/**
 * Smoke test E2E trình duyệt thật trên môi trường STAGING bằng `playwright-core`.
 *
 * Hướng dẫn chạy:
 *   1. Đảm bảo đã build bản mới nhất: `npm run build`
 *   2. Chạy: `node scripts/staging-e2e-smoke.mjs`
 *      (Hoặc trỏ tới server STAGING đang chạy sẵn: `E2E_BASE_URL=http://127.0.0.1:3000 node scripts/staging-e2e-smoke.mjs`)
 */
import { spawn, execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright-core';

const DEFAULT_PORT = 3100;
const EXPLICIT_BASE_URL = (process.env.E2E_BASE_URL || '').trim().replace(/\/+$/, '');
const BASE_URL = EXPLICIT_BASE_URL || `http://127.0.0.1:${DEFAULT_PORT}`;

const BROWSER_CANDIDATES = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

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
      `❌ BỊ CHẶN AN TOÀN: Không được phép chạy smoke test E2E vào URL production (${targetUrl}).`
    );
    process.exit(1);
  }
}

function findBrowserExecutable() {
  for (const candidate of BROWSER_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Hết thời gian chờ server Next.js khởi động tại ${url}`);
}

async function run() {
  assertSafeTargetUrl(BASE_URL);
  execSync('node scripts/check-env.mjs', { stdio: 'inherit' });

  let server = null;
  if (!EXPLICIT_BASE_URL) {
    if (!fs.existsSync(path.resolve('.next'))) {
      throw new Error('Chưa có thư mục .next. Vui lòng chạy `npm run build` trước.');
    }
    server = spawn('npx', ['next', 'start', '-p', String(DEFAULT_PORT)], {
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  let browser;
  try {
    await waitForServer(`${BASE_URL}/`);
    console.log(`[STAGING E2E] Server mục tiêu sẵn sàng tại ${BASE_URL}`);

    const executablePath = findBrowserExecutable();
    console.log(`[STAGING E2E] Browser binary: ${executablePath || 'Playwright default Chromium'}`);

    browser = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      headless: true,
    });

    const context = await browser.newContext();
    const page = await context.newPage();

    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Khách ẩn danh mở thực đơn QR & tải catalog công khai
    await page.goto(`${BASE_URL}/order/menu?table=B001`, { waitUntil: 'networkidle', timeout: 30000 });
    const catalogRes = await page.evaluate(async () => {
      const r = await fetch('/api/orders?catalog=1');
      const j = await r.json().catch(() => ({}));
      return {
        status: r.status,
        productCount: Array.isArray(j.products) ? j.products.length : 0,
      };
    });
    console.log(`[STAGING E2E] 1. Khách QR /order/menu + catalog: HTTP ${catalogRes.status}, products=${catalogRes.productCount}`);
    if (catalogRes.status !== 200 || catalogRes.productCount === 0) {
      throw new Error(`Kiểm tra thực đơn QR thất bại: ${JSON.stringify(catalogRes)}`);
    }

    // 2. Các endpoint bảo mật B0 phải từ chối 401 khi chưa đăng nhập
    const b0AnonChecks = await page.evaluate(async () => {
      const [dbRes, minimalRes, printRes, createRes] = await Promise.all([
        fetch('/api/db?table=DSNV'),
        fetch('/api/db?table=DSNV&fields=minimal'),
        fetch('/api/print/dispatch'),
        fetch('/api/auth/create-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        }),
      ]);
      return {
        dbStatus: dbRes.status,
        minimalStatus: minimalRes.status,
        printStatus: printRes.status,
        createUserStatus: createRes.status,
      };
    });
    console.log(`[STAGING E2E] 2. B0 Unauthenticated 401 Guards: ${JSON.stringify(b0AnonChecks)}`);
    if (
      b0AnonChecks.dbStatus !== 401 ||
      b0AnonChecks.minimalStatus !== 401 ||
      b0AnonChecks.printStatus !== 401 ||
      b0AnonChecks.createUserStatus !== 401
    ) {
      throw new Error(`Chặn 401 chưa đạt: ${JSON.stringify(b0AnonChecks)}`);
    }

    // 3. Trang đăng nhập + Quên mật khẩu chống lộ tài khoản
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 30000 });
    const loginInputsCount = await page.locator('input[name="username"]').count();
    const forgotCheck = await page.evaluate(async () => {
      const r = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_otp',
          method: 'email',
          contact: 'nonexistent-staging-smoke@example.com',
        }),
      });
      const j = await r.json().catch(() => ({}));
      return { status: r.status, hasUsernameField: 'username' in j, success: j.success };
    });
    console.log(
      `[STAGING E2E] 3. Login UI inputs=${loginInputsCount}, Forgot anti-enumeration=${JSON.stringify(forgotCheck)}`
    );
    if (loginInputsCount === 0 || forgotCheck.status !== 200 || forgotCheck.hasUsernameField) {
      throw new Error(`Kiểm tra trang login/forgot-password thất bại: ${JSON.stringify(forgotCheck)}`);
    }

    console.log(`[STAGING E2E] 4. Uncaught pageerror count=${pageErrors.length}`);
    if (pageErrors.length > 0) {
      throw new Error(`Phát hiện lỗi JS runtime trên trang: ${pageErrors.join(' | ')}`);
    }

    console.log('[STAGING E2E] ✅ ĐẠT TOÀN BỘ KIỂM TRA SMOKE TEST TRÊN STAGING.');
  } finally {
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
  console.error('[STAGING E2E] ❌ THẤT BẠI:', err);
  process.exit(1);
});
