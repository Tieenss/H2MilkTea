import { getPendingOfflineCount, syncPendingCheckouts } from '@/lib/offline/offlineSyncQueue';
import {
  getAppearanceSettings,
  saveAppearanceSettings,
  applyAppearanceSettings,
} from '@/lib/settings/appearanceSettings';
import {
  getPrintDeviceConfig,
  savePrintDeviceConfig,
} from '@/lib/printing/printBridgeClient';
import { isBusinessProfileComplete } from '@/utils/notificationStore';
import {
  getRecentRuntimeErrors,
  redactSensitiveText,
  type RuntimeErrorEntry,
} from '@/lib/ai/runtimeErrorBuffer';

export const SUPPORT_INTENTS = [
  'sync_data',
  'sync_offline',
  'elderly_mode',
  'printer_fallback',
  'reload_screen',
  'business_profile',
  'tier2',
  'other',
] as const;

export type SupportIntent = (typeof SUPPORT_INTENTS)[number];

export type Tier1Intent =
  | 'sync_data'
  | 'sync_offline'
  | 'elderly_mode'
  | 'printer_fallback'
  | 'reload_screen'
  | 'business_profile';

export const TIER1_INTENTS: readonly Tier1Intent[] = [
  'sync_data',
  'sync_offline',
  'elderly_mode',
  'printer_fallback',
  'reload_screen',
  'business_profile',
] as const;

export const CLASSIFIER_THRESHOLDS = {
  HIGH: 0.78,
  MEDIUM: 0.45,
} as const;

export const POS_CARTS_STORAGE_KEY = 'h2_pos_carts_v1';
const SUPPORT_TELEMETRY_STORAGE_KEY = 'h2_support_telemetry_v1';

export interface ClientDiagnosticsSnapshot {
  route: string;
  online: boolean;
  pendingOfflineCount: number;
  elderlyMode: boolean;
  autoFallbackToBrowser: boolean;
  printMode: 'browser' | 'local_bridge' | 'remote_relay';
  businessProfileComplete: boolean;
  hasPosCart: boolean;
  recentErrors: RuntimeErrorEntry[];
  userAgent: string;
  collectedAt: string;
}

export interface SupportClassificationResult {
  intent: SupportIntent;
  confidence: number;
  source: 'llm' | 'local';
  summary?: string;
  usedFallback: boolean;
  fallbackReason?: string;
  latencyMs: number;
  statusCode?: number;
  circuitOpen?: boolean;
}

export interface Tier1RemediationMeta {
  intent: Tier1Intent;
  title: string;
  shortLabel: string;
  description: string;
  buttonLabel: string;
  unmetReason: (diag: ClientDiagnosticsSnapshot) => string;
}

export const TIER1_REMEDIATION_META: Record<Tier1Intent, Tier1RemediationMeta> = {
  sync_data: {
    intent: 'sync_data',
    title: 'Đồng bộ lại dữ liệu thực đơn & bàn',
    shortLabel: 'Món/giá chưa cập nhật',
    description:
      'Làm mới bộ nhớ tạm thực đơn, giá bán và sơ đồ bàn từ máy chủ (không làm mất giỏ hàng hiện tại).',
    buttonLabel: 'Đồng bộ dữ liệu ngay',
    unmetReason: () => 'Bạn đang ngoại tuyến, chưa thể đồng bộ từ máy chủ.',
  },
  sync_offline: {
    intent: 'sync_offline',
    title: 'Đẩy lại đơn hàng đang chờ ngoại tuyến',
    shortLabel: 'Đơn ngoại tuyến chưa lên',
    description:
      'Gửi ngay các hóa đơn đã lưu tạm lúc mất mạng lên máy chủ để cập nhật doanh thu.',
    buttonLabel: 'Đẩy lại đơn chờ ngay',
    unmetReason: () =>
      'Hiện tại không có đơn hàng nào đang nằm trong hàng đợi ngoại tuyến (0 đơn). Nếu đơn vẫn chưa hiện trên máy chủ, bạn có thể gửi phiếu báo lỗi kỹ thuật cho quản trị viên.',
  },
  elderly_mode: {
    intent: 'elderly_mode',
    title: 'Bật chế độ Chữ lớn & Dễ nhìn',
    shortLabel: 'Chữ nhỏ khó nhìn',
    description:
      'Phóng to cỡ chữ toàn màn hình và khung chat trợ lý giúp dễ đọc, dễ bấm hơn.',
    buttonLabel: 'Bật Chữ lớn ngay',
    unmetReason: () =>
      'Chế độ Chữ lớn & Dễ nhìn hiện đã được bật sẵn trên thiết bị này. Nếu vẫn thấy khó nhìn, bạn có thể gửi phản hồi để kỹ thuật điều chỉnh thêm.',
  },
  printer_fallback: {
    intent: 'printer_fallback',
    title: 'Chuyển sang in hóa đơn qua trình duyệt',
    shortLabel: 'Máy in không ra bill',
    description:
      'Bật chế độ tự động dự phòng in qua hộp thoại trình duyệt khi Print Bridge hoặc máy in nhiệt gặp sự cố.',
    buttonLabel: 'Bật in dự phòng trình duyệt',
    unmetReason: () =>
      'Thiết bị đã đang bật sẵn chế độ in qua trình duyệt. Nếu vẫn không in được, vui lòng kiểm tra dây cáp/giấy in hoặc gửi phiếu lỗi cho kỹ thuật.',
  },
  reload_screen: {
    intent: 'reload_screen',
    title: 'Tải lại màn hình an toàn',
    shortLabel: 'Màn hình bị đơ / lag',
    description:
      'Tải lại giao diện để giải phóng bộ nhớ bị kẹt. Giỏ hàng đang chọn trong POS vẫn được giữ nguyên.',
    buttonLabel: 'Tải lại màn hình (giữ giỏ hàng)',
    unmetReason: () => '',
  },
  business_profile: {
    intent: 'business_profile',
    title: 'Hoàn thiện Hồ sơ Doanh nghiệp',
    shortLabel: 'Cảnh báo Hồ sơ Doanh nghiệp',
    description:
      'Mở trang Hồ sơ Doanh nghiệp để điền tên cửa hàng, mã số thuế và thông tin xuất hóa đơn.',
    buttonLabel: 'Mở trang Hồ sơ ngay',
    unmetReason: () =>
      'Hồ sơ Doanh nghiệp của bạn đã được điền đầy đủ. Bạn vẫn có thể mở trang /profile nếu muốn chỉnh sửa lại.',
  },
};

export interface SupportTelemetryEntry {
  timestamp: string;
  intent: SupportIntent;
  confidence: number;
  source: 'llm' | 'local';
  usedFallback: boolean;
  statusCode?: number;
  latencyMs: number;
  feedback?: 'up' | 'down' | 'wrong_intent';
}

export function isValidSupportIntent(value: unknown): value is SupportIntent {
  return typeof value === 'string' && (SUPPORT_INTENTS as readonly string[]).includes(value);
}

export function isTier1Intent(intent: SupportIntent): intent is Tier1Intent {
  return (TIER1_INTENTS as readonly string[]).includes(intent);
}

export function clampConfidence(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, Number(num.toFixed(3))));
}

export function collectClientDiagnostics(routeOverride?: string): ClientDiagnosticsSnapshot {
  const isBrowser = typeof window !== 'undefined';
  const appearance = getAppearanceSettings();
  const printCfg = getPrintDeviceConfig();
  const pendingOfflineCount = getPendingOfflineCount();
  const businessProfileComplete = isBusinessProfileComplete();

  let hasPosCart = false;
  if (isBrowser) {
    try {
      const rawCart = localStorage.getItem(POS_CARTS_STORAGE_KEY);
      if (rawCart && rawCart !== '{}' && rawCart !== '[]') {
        hasPosCart = true;
      }
    } catch {
      hasPosCart = false;
    }
  }

  return {
    route: routeOverride || (isBrowser ? window.location.pathname : '/'),
    online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    pendingOfflineCount,
    elderlyMode: Boolean(appearance.elderlyMode),
    autoFallbackToBrowser: Boolean(printCfg.autoFallbackToBrowser),
    printMode: printCfg.mode,
    businessProfileComplete,
    hasPosCart,
    recentErrors: getRecentRuntimeErrors(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent || '' : '',
    collectedAt: new Date().toISOString(),
  };
}

export function isTier1PreconditionMet(
  intent: Tier1Intent,
  diag: ClientDiagnosticsSnapshot
): boolean {
  switch (intent) {
    case 'sync_data':
      return diag.online;
    case 'sync_offline':
      return diag.pendingOfflineCount > 0;
    case 'elderly_mode':
      return !diag.elderlyMode;
    case 'printer_fallback':
      return !diag.autoFallbackToBrowser || diag.printMode !== 'browser';
    case 'reload_screen':
      return true;
    case 'business_profile':
      return !diag.businessProfileComplete;
  }
}

export type SupportDecision =
  | {
      mode: 'tier1_card';
      intent: Tier1Intent;
      meta: Tier1RemediationMeta;
      classification: SupportClassificationResult;
    }
  | {
      mode: 'tier1_unmet';
      intent: Tier1Intent;
      reason: string;
      classification: SupportClassificationResult;
    }
  | {
      mode: 'clarify';
      choices: Tier1Intent[];
      classification: SupportClassificationResult;
    }
  | {
      mode: 'tier2_confirm';
      classification: SupportClassificationResult;
    }
  | {
      mode: 'normal';
      classification: SupportClassificationResult;
    };

export function evaluateSupportDecision(
  classification: SupportClassificationResult,
  diag: ClientDiagnosticsSnapshot
): SupportDecision {
  const { intent, confidence } = classification;

  if (intent === 'other' || confidence < CLASSIFIER_THRESHOLDS.MEDIUM) {
    return { mode: 'normal', classification };
  }

  if (intent === 'tier2') {
    if (confidence >= CLASSIFIER_THRESHOLDS.MEDIUM) {
      return { mode: 'tier2_confirm', classification };
    }
    return { mode: 'normal', classification };
  }

  if (isTier1Intent(intent)) {
    const met = isTier1PreconditionMet(intent, diag);

    if (confidence >= CLASSIFIER_THRESHOLDS.HIGH) {
      if (met) {
        return {
          mode: 'tier1_card',
          intent,
          meta: TIER1_REMEDIATION_META[intent],
          classification,
        };
      }
      return {
        mode: 'tier1_unmet',
        intent,
        reason: TIER1_REMEDIATION_META[intent].unmetReason(diag),
        classification,
      };
    }

    // Medium confidence (0.45 - 0.77): ask user to confirm with 2-3 valid choices
    const validAlternates = TIER1_INTENTS.filter(
      (candidate) => candidate !== intent && isTier1PreconditionMet(candidate, diag)
    ).slice(0, met ? 2 : 3);

    const choices: Tier1Intent[] = met ? [intent, ...validAlternates] : validAlternates;
    if (choices.length > 0) {
      return {
        mode: 'clarify',
        choices,
        classification,
      };
    }

    return {
      mode: 'tier1_unmet',
      intent,
      reason: TIER1_REMEDIATION_META[intent].unmetReason(diag),
      classification,
    };
  }

  return { mode: 'normal', classification };
}

/**
 * Bộ phân loại cục bộ (deterministic keyword/regex) trả cùng format
 * `{ intent, confidence, source: 'local' }` với LLM classifier.
 */
export function classifySupportLocally(message: string): SupportClassificationResult {
  const startedAt = Date.now();
  const normalized = (message || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();

  const makeResult = (
    intent: SupportIntent,
    confidence: number,
    summary?: string
  ): SupportClassificationResult => ({
    intent,
    confidence: clampConfidence(confidence),
    source: 'local',
    summary: summary || redactSensitiveText(message, 180),
    usedFallback: true,
    latencyMs: Math.max(0, Date.now() - startedAt),
  });

  if (!normalized) {
    return makeResult('other', 0.1);
  }

  // Tier-2 explicit escalation or severe technical error patterns
  const tier2Strong =
    /(báo lỗi|gửi lỗi|gửi phản hồi|gửi admin|liên hệ kỹ thuật|báo quản lý|lỗi 500|http 500|lỗi server|lỗi hệ thống|sập web|không thanh toán được|lệch doanh thu|sai tiền|trừ kho sai|bị văng đăng nhập|văng ra ngoài|mất dữ liệu|không đăng nhập được|hỏng chức năng)/i;
  if (tier2Strong.test(normalized)) {
    return makeResult('tier2', 0.86);
  }

  // Case 3: Elderly mode / small font
  if (/(chữ nhỏ|chữ bé|khó nhìn|khó đọc|phóng to|chữ to|chữ lớn|người lớn tuổi|mắt kém|mờ mắt|cỡ chữ)/i.test(normalized)) {
    return makeResult('elderly_mode', 0.88);
  }

  // Case 4: Printer fallback
  if (/(máy in|không in được|in không ra|in bill|in tem|print bridge|kẹt lệnh in|lỗi in hóa đơn|in qua trình duyệt)/i.test(normalized)) {
    return makeResult('printer_fallback', 0.85);
  }

  // Case 2: Offline sync queue
  if (/(ngoại tuyến|offline|mất mạng|chưa đẩy đơn|đơn bị kẹt|đẩy lại đơn|hàng đợi đơn|chưa đồng bộ đơn|đơn chưa lên)/i.test(normalized)) {
    return makeResult('sync_offline', 0.85);
  }

  // Case 6: Business profile warning
  if (/(hồ sơ doanh nghiệp|mã số thuế|cảnh báo hồ sơ|chưa điền hồ sơ|thông tin cửa hàng|tenant|định danh csdl)/i.test(normalized)) {
    return makeResult('business_profile', 0.86);
  }

  // Case 5: Reload frozen screen
  if (/(đơ màn hình|bị đơ|bị đứng|đứng máy|bị lag|treo màn hình|tải lại màn hình|bấm không ăn|không bấm được|màn hình trắng)/i.test(normalized)) {
    return makeResult('reload_screen', 0.82);
  }

  // Case 1: Stale menu / price / table sync
  if (/(chưa cập nhật|món mới chưa hiện|giá cũ|sai giá hiển thị|đồng bộ lại dữ liệu|xóa cache|làm mới dữ liệu|bàn chưa cập nhật)/i.test(normalized)) {
    return makeResult('sync_data', 0.82);
  }

  // Ambiguous support complaints (medium confidence → clarify)
  if (/(bị lỗi|có vấn đề|không chạy|kỳ vậy|sao vậy|hỏng rồi|cứu với|giúp sửa|sửa giúp|trục trặc)/i.test(normalized)) {
    return makeResult('reload_screen', 0.56);
  }

  return makeResult('other', 0.15);
}

/**
 * Cổng lọc nhanh phía client: tránh gọi `/api/support/classify` cho các câu
 * gọi món POS / tra cứu doanh thu thông thường.
 */
export function shouldInvokeSupportClassifier(message: string): boolean {
  const text = (message || '').toLowerCase().trim();
  if (!text) return false;

  // Pure order commands should stay on fast POS pipeline
  const looksLikePosOrder =
    /^(thêm|cho|lấy|đặt|order|bớt|xóa|hủy)\s+\d+/i.test(text) &&
    !/(lỗi|hỏng|không được|đơ|máy in|chữ nhỏ|phản hồi|admin)/i.test(text);
  if (looksLikePosOrder) return false;

  return /(lỗi|hỏng|đơ|lag|treo|kẹt|chữ nhỏ|chữ bé|khó nhìn|khó đọc|chữ to|chữ lớn|máy in|in bill|in tem|ngoại tuyến|offline|mất mạng|chưa lên đơn|chưa đồng bộ|đồng bộ|cache|cập nhật|tải lại|hồ sơ doanh nghiệp|mã số thuế|cảnh báo|không bấm được|không thanh toán|sai tiền|lệch|trừ kho sai|văng|báo lỗi|phản hồi|gửi admin|kỹ thuật|trục trặc|cứu|sửa giúp|chậm quá|bị đứng|màn hình trắng)/i.test(
    text
  );
}

/**
 * Client-side Circuit Breaker:
 * 3 lỗi liên tiếp khi gọi LLM → mở mạch trong 60 giây, chuyển thẳng local classifier.
 */
export class SupportCircuitBreaker {
  private consecutiveFailures = 0;
  private openUntilMs = 0;

  constructor(
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 60_000,
    private readonly nowFn: () => number = () => Date.now()
  ) {}

  isOpen(): boolean {
    if (this.openUntilMs === 0) return false;
    if (this.nowFn() >= this.openUntilMs) {
      this.openUntilMs = 0;
      this.consecutiveFailures = 0;
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openUntilMs = 0;
  }

  recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.openUntilMs = this.nowFn() + this.cooldownMs;
    }
  }

  getState(): { consecutiveFailures: number; isOpen: boolean; openUntilMs: number } {
    return {
      consecutiveFailures: this.consecutiveFailures,
      isOpen: this.isOpen(),
      openUntilMs: this.openUntilMs,
    };
  }

  reset(): void {
    this.consecutiveFailures = 0;
    this.openUntilMs = 0;
  }
}

export const defaultSupportCircuitBreaker = new SupportCircuitBreaker(3, 60_000);

const supportTelemetryMemory: SupportTelemetryEntry[] = [];

export function recordSupportTelemetry(entry: SupportTelemetryEntry): void {
  supportTelemetryMemory.push(entry);
  if (supportTelemetryMemory.length > 50) {
    supportTelemetryMemory.splice(0, supportTelemetryMemory.length - 50);
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(
        SUPPORT_TELEMETRY_STORAGE_KEY,
        JSON.stringify(supportTelemetryMemory.slice(-30))
      );
    } catch {
      // ignore storage errors
    }
  }
}

export function getSupportTelemetryLog(): SupportTelemetryEntry[] {
  return [...supportTelemetryMemory];
}

export function clearSupportTelemetryLog(): void {
  supportTelemetryMemory.length = 0;
}

export interface ClassifyWithResilienceOptions {
  diagnostics?: ClientDiagnosticsSnapshot;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  circuitBreaker?: SupportCircuitBreaker;
  sleepFn?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 4000);
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.min(dateMs - Date.now(), 4000));
  }
  return null;
}

/**
 * 7-Layer Resilience Classifier:
 * 1. Client Circuit Breaker (3 failures / 60s)
 * 2. AbortController timeout (default 9000ms)
 * 3. Bounded retry (max 2 retries) ONLY on 429/503 with Retry-After + backoff + jitter
 * 4. No retry on other 4xx (400/401/403/404)
 * 5. Enum validation (unknown intent -> 'other')
 * 6. Local fallback returning identical shape
 * 7. Error & latency telemetry logging
 */
export async function classifySupportWithResilience(
  message: string,
  options: ClassifyWithResilienceOptions = {}
): Promise<SupportClassificationResult> {
  const startedAt = Date.now();
  const fetchFn = options.fetchFn || (typeof fetch !== 'undefined' ? fetch : undefined);
  const timeoutMs = options.timeoutMs ?? 9000;
  const maxRetries = options.maxRetries ?? 2;
  const baseBackoffMs = options.baseBackoffMs ?? 400;
  const circuitBreaker = options.circuitBreaker || defaultSupportCircuitBreaker;
  const sleepFn = options.sleepFn || defaultSleep;

  const fallbackWithReason = (
    reason: string,
    statusCode?: number,
    circuitOpen = false
  ): SupportClassificationResult => {
    const local = classifySupportLocally(message);
    const result: SupportClassificationResult = {
      ...local,
      usedFallback: true,
      fallbackReason: reason,
      statusCode,
      circuitOpen,
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
    recordSupportTelemetry({
      timestamp: new Date().toISOString(),
      intent: result.intent,
      confidence: result.confidence,
      source: 'local',
      usedFallback: true,
      statusCode,
      latencyMs: result.latencyMs,
    });
    return result;
  };

  if (!fetchFn) {
    return fallbackWithReason('no_fetch');
  }

  if (circuitBreaker.isOpen()) {
    return fallbackWithReason('circuit_open', undefined, true);
  }

  let lastStatusCode: number | undefined;
  let lastReason = 'network_error';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn('/api/support/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: redactSensitiveText(message, 400),
          route: options.diagnostics?.route || '/',
          diagnostics: options.diagnostics
            ? {
                online: options.diagnostics.online,
                pendingOfflineCount: options.diagnostics.pendingOfflineCount,
                elderlyMode: options.diagnostics.elderlyMode,
                autoFallbackToBrowser: options.diagnostics.autoFallbackToBrowser,
                businessProfileComplete: options.diagnostics.businessProfileComplete,
                recentErrorCount: options.diagnostics.recentErrors.length,
              }
            : undefined,
        }),
        signal: controller.signal,
      });

      clearTimeout(timer);
      lastStatusCode = response.status;

      if (response.status === 429 || response.status === 503) {
        lastReason = `http_${response.status}`;
        if (attempt < maxRetries) {
          const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('Retry-After') ?? null);
          const jitter = Math.floor(Math.random() * 150);
          const delayMs =
            retryAfterMs !== null ? retryAfterMs : baseBackoffMs * Math.pow(2, attempt) + jitter;
          await sleepFn(delayMs);
          continue;
        }
        circuitBreaker.recordFailure();
        return fallbackWithReason(lastReason, response.status, circuitBreaker.isOpen());
      }

      // Do NOT retry on other 4xx (bad payload, unauthorized, forbidden)
      if (response.status >= 400 && response.status < 500) {
        lastReason = `http_${response.status}`;
        // 401/403/400 are non-transient client/auth errors, still fallback cleanly
        return fallbackWithReason(lastReason, response.status, false);
      }

      if (!response.ok) {
        lastReason = `http_${response.status}`;
        circuitBreaker.recordFailure();
        return fallbackWithReason(lastReason, response.status, circuitBreaker.isOpen());
      }

      const data = await response.json();
      const rawIntent = data?.intent;
      const safeIntent: SupportIntent = isValidSupportIntent(rawIntent) ? rawIntent : 'other';
      const safeConfidence = isValidSupportIntent(rawIntent)
        ? clampConfidence(data?.confidence, 0.5)
        : 0.1;

      circuitBreaker.recordSuccess();

      const result: SupportClassificationResult = {
        intent: safeIntent,
        confidence: safeConfidence,
        source: 'llm',
        summary:
          typeof data?.summary === 'string' && data.summary.trim()
            ? redactSensitiveText(data.summary, 180)
            : redactSensitiveText(message, 180),
        usedFallback: false,
        statusCode: response.status,
        latencyMs: Math.max(0, Date.now() - startedAt),
      };

      recordSupportTelemetry({
        timestamp: new Date().toISOString(),
        intent: result.intent,
        confidence: result.confidence,
        source: 'llm',
        usedFallback: false,
        statusCode: response.status,
        latencyMs: result.latencyMs,
      });

      return result;
    } catch (err: any) {
      clearTimeout(timer);
      const isAbort = err?.name === 'AbortError';
      lastReason = isAbort ? 'timeout' : 'network_or_parse_error';

      if (attempt < maxRetries && isAbort) {
        const delayMs = baseBackoffMs * Math.pow(2, attempt);
        await sleepFn(delayMs);
        continue;
      }

      circuitBreaker.recordFailure();
      return fallbackWithReason(lastReason, lastStatusCode, circuitBreaker.isOpen());
    }
  }

  circuitBreaker.recordFailure();
  return fallbackWithReason(lastReason, lastStatusCode, circuitBreaker.isOpen());
}

export interface RemediationExecutionResult {
  success: boolean;
  message: string;
  navigatedTo?: string;
  cartPreserved?: boolean;
}

export interface ExecuteRemediationDeps {
  onNavigate?: (path: string) => void;
  onReload?: () => void;
  fetchFn?: typeof fetch;
}

/**
 * 6 hành động Guided Remediation xác định phía client.
 * KHÔNG phụ thuộc LLM, KHÔNG bao giờ xóa giỏ hàng POS (`h2_pos_carts_v1`).
 */
export async function executeTier1Remediation(
  intent: Tier1Intent,
  deps: ExecuteRemediationDeps = {}
): Promise<RemediationExecutionResult> {
  switch (intent) {
    case 'sync_data': {
      if (typeof window !== 'undefined') {
        // Clear only non-critical cache keys, strictly preserve POS cart & offline queue & auth
        const protectedPrefixes = [
          POS_CARTS_STORAGE_KEY,
          'h2_pos_offline_checkout_queue',
          'h2_appearance_settings',
          'h2_print_bridge_device_config',
          'h2_business_tenant_profile',
          'h2_global_assistant_',
        ];
        try {
          const keysToRemove: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k) continue;
            if (
              k.startsWith('h2_cache_') &&
              !protectedPrefixes.some((prefix) => k.startsWith(prefix))
            ) {
              keysToRemove.push(k);
            }
          }
          keysToRemove.forEach((k) => localStorage.removeItem(k));
        } catch {
          // ignore storage restrictions
        }

        window.dispatchEvent(new CustomEvent('h2:force-data-refresh'));
      }

      const fetchFn = deps.fetchFn || (typeof fetch !== 'undefined' ? fetch : undefined);
      if (fetchFn) {
        try {
          await Promise.allSettled([
            fetchFn('/api/db?table=DMHH', { cache: 'no-store' }),
            fetchFn('/api/db?table=DSBAN', { cache: 'no-store' }),
          ]);
        } catch {
          // best effort refresh
        }
      }

      return {
        success: true,
        message: 'Đã làm mới bộ nhớ tạm và đồng bộ lại thực đơn & sơ đồ bàn từ máy chủ.',
        cartPreserved: true,
      };
    }

    case 'sync_offline': {
      const before = getPendingOfflineCount();
      if (before === 0) {
        return {
          success: true,
          message: 'Không có đơn hàng ngoại tuyến nào đang chờ đồng bộ.',
          cartPreserved: true,
        };
      }
      const res = await syncPendingCheckouts();
      return {
        success: res.failedCount === 0,
        message: `Đã đẩy thành công ${res.successCount}/${before} đơn ngoại tuyến${
          res.remainingCount > 0 ? ` (còn ${res.remainingCount} đơn chưa đẩy được)` : ''
        }.`,
        cartPreserved: true,
      };
    }

    case 'elderly_mode': {
      const current = getAppearanceSettings();
      const next = {
        ...current,
        elderlyMode: true,
        fontSize: 'xl' as const,
        chatbotFontSize: 'lg' as const,
        lastUpdated: new Date().toISOString(),
      };
      saveAppearanceSettings(next);
      applyAppearanceSettings(next);
      return {
        success: true,
        message: 'Đã bật Chế độ Chữ lớn & Dễ nhìn cho toàn bộ giao diện và khung chat.',
        cartPreserved: true,
      };
    }

    case 'printer_fallback': {
      const current = getPrintDeviceConfig();
      savePrintDeviceConfig({
        ...current,
        mode: 'browser',
        autoFallbackToBrowser: true,
      });
      return {
        success: true,
        message:
          'Đã chuyển sang chế độ in dự phòng qua trình duyệt. Khi bấm in hóa đơn, hộp thoại in của trình duyệt sẽ mở trực tiếp.',
        cartPreserved: true,
      };
    }

    case 'reload_screen': {
      let cartSnapshot: string | null = null;
      if (typeof window !== 'undefined') {
        try {
          cartSnapshot = localStorage.getItem(POS_CARTS_STORAGE_KEY);
        } catch {
          cartSnapshot = null;
        }
      }

      // Trigger reload (never clears POS_CARTS_STORAGE_KEY)
      if (deps.onReload) {
        deps.onReload();
      } else if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
        window.location.reload();
      }

      let cartStillIntact = true;
      if (typeof window !== 'undefined' && cartSnapshot !== null) {
        try {
          cartStillIntact = localStorage.getItem(POS_CARTS_STORAGE_KEY) === cartSnapshot;
        } catch {
          cartStillIntact = true;
        }
      }

      return {
        success: true,
        message: 'Đang tải lại màn hình. Giỏ hàng hiện tại của bạn được giữ nguyên.',
        cartPreserved: cartStillIntact,
      };
    }

    case 'business_profile': {
      if (deps.onNavigate) {
        deps.onNavigate('/profile');
      } else if (typeof window !== 'undefined') {
        window.location.assign('/profile');
      }
      return {
        success: true,
        message: 'Đang mở trang Hồ sơ Doanh nghiệp (/profile) để bạn cập nhật thông tin.',
        navigatedTo: '/profile',
        cartPreserved: true,
      };
    }
  }
}
