import { describe, it, expect } from 'vitest';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

describe('STAGING & E2E Scripts Safety Guards (Chặn Production & Gọi check-env)', () => {
  const scriptsToGuard = [
    'scripts/run-manual-role-checklist.mjs',
    'scripts/staging-e2e-smoke.mjs',
    'scripts/run-e2e-test.mjs',
  ];

  it.each(scriptsToGuard)(
    '%s phải tích hợp gọi scripts/check-env.mjs và không chứa URL production mặc định hay mật khẩu test cứng',
    (scriptPath) => {
      const content = fs.readFileSync(path.resolve(scriptPath), 'utf8');
      expect(content).toContain("check-env.mjs");
      expect(content).not.toMatch(/Staging@|123456!|TempBlockedPass|TempE2ePass/);
    }
  );

  it.each(scriptsToGuard)(
    '%s phải từ chối chạy ngay lập tức (exit code != 0) khi E2E_BASE_URL trỏ vào production',
    (scriptPath) => {
      let failed = false;
      let combinedOutput = '';
      try {
        execFileSync(process.execPath, [path.resolve(scriptPath)], {
          env: {
            ...process.env,
            E2E_BASE_URL: 'https://h2milktea.vercel.app',
          },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err: any) {
        failed = true;
        combinedOutput = `${err.stdout || ''}\n${err.stderr || ''}`;
      }

      expect(failed).toBe(true);
      expect(combinedOutput).toContain('BỊ CHẶN AN TOÀN');
    }
  );
});
