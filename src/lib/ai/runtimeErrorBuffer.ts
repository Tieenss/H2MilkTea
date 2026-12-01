/**
 * Runtime Error Ring Buffer & Pattern-Based Sensitive Data Redaction
 * Sprint A — Hybrid Support Agent (H2MilkTea)
 *
 * Lưu tối đa 10 lỗi runtime/API gần nhất trong RAM phiên làm việc.
 * Tự động lọc dữ liệu nhạy cảm theo Regex Pattern (JWT, API Key/Secret, Email, SĐT VN)
 * và cắt độ dài chuỗi để tránh rò rỉ dữ liệu & giảm tải payload.
 */

export interface RuntimeErrorEntry {
  kind: 'runtime' | 'promise' | 'api';
  message: string;
  source?: string;
  status?: number;
  timestamp: string;
}

export const MAX_BUFFER_ITEMS = 10;
export const MAX_TEXT_LENGTH = 300;

// Pattern-based redaction (JWT, Bearer/API keys >= 24 chars, Emails, VN Phones including +84 & separators)
const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_REGEX = /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi;
const PREFIXED_KEY_REGEX = /\b(?:sk|pk|rk|AIza|ghp|gho|sb|sbp|eyJ)[-_A-Za-z0-9]{16,}\b/g;
const KV_SECRET_REGEX = /\b(password|passwd|pwd|secret|token|apikey|api_key|authorization|cookie)\s*[:=]\s*["']?[^\s"',;}{]{4,}["']?/gi;
const LONG_HEX_OR_TOKEN_REGEX = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g;
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const VN_PHONE_REGEX = /(?<!\d)(?:\+?84|0)[\s.-]?[35789](?:[\s.-]?\d){8}(?!\d)/g;

/**
 * Ẩn danh dữ liệu nhạy cảm bằng Regex Pattern và cắt độ dài chuỗi an toàn.
 * Ghi chú giới hạn đã biết: không tự nhận diện được tên riêng hoặc địa chỉ viết tự do.
 */
export function redactSensitiveText(input: unknown, maxLen: number = MAX_TEXT_LENGTH): string {
  if (input === null || input === undefined) return '';
  let text = typeof input === 'string' ? input : String(input);

  text = text
    .replace(JWT_REGEX, '[REDACTED_JWT]')
    .replace(BEARER_REGEX, 'Bearer [REDACTED_KEY]')
    .replace(KV_SECRET_REGEX, '$1=[REDACTED_SECRET]')
    .replace(PREFIXED_KEY_REGEX, '[REDACTED_KEY]')
    .replace(LONG_HEX_OR_TOKEN_REGEX, '[REDACTED_KEY]')
    .replace(EMAIL_REGEX, '[REDACTED_PII_EMAIL]')
    .replace(VN_PHONE_REGEX, '[REDACTED_PII_PHONE]')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length > maxLen) {
    return `${text.slice(0, Math.max(0, maxLen - 1))}…`;
  }
  return text;
}

const errorBuffer: RuntimeErrorEntry[] = [];
let listenersInstalled = false;

export function recordRuntimeError(entry: Omit<RuntimeErrorEntry, 'timestamp'> & { timestamp?: string }): void {
  const sanitized: RuntimeErrorEntry = {
    kind: entry.kind,
    message: redactSensitiveText(entry.message, MAX_TEXT_LENGTH),
    source: entry.source ? redactSensitiveText(entry.source, 160) : undefined,
    status: typeof entry.status === 'number' ? entry.status : undefined,
    timestamp: entry.timestamp || new Date().toISOString(),
  };

  errorBuffer.push(sanitized);
  if (errorBuffer.length > MAX_BUFFER_ITEMS) {
    errorBuffer.splice(0, errorBuffer.length - MAX_BUFFER_ITEMS);
  }
}

export function getRecentRuntimeErrors(limit: number = MAX_BUFFER_ITEMS): RuntimeErrorEntry[] {
  const safeLimit = Math.max(1, Math.min(limit, MAX_BUFFER_ITEMS));
  return errorBuffer.slice(-safeLimit).map((item) => ({ ...item }));
}

export function clearRuntimeErrorBuffer(): void {
  errorBuffer.length = 0;
}

/**
 * Gắn listener bắt lỗi runtime & unhandledrejection ở phía client (idempotent).
 */
export function installRuntimeErrorListeners(): () => void {
  if (typeof window === 'undefined' || listenersInstalled) {
    return () => {};
  }
  listenersInstalled = true;

  const onError = (event: ErrorEvent) => {
    recordRuntimeError({
      kind: 'runtime',
      message: event.message || 'Unhandled runtime error',
      source: event.filename ? `${event.filename}:${event.lineno || 0}` : undefined,
    });
  };

  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
        ? reason
        : 'Unhandled promise rejection';
    recordRuntimeError({
      kind: 'promise',
      message: msg,
    });
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    listenersInstalled = false;
  };
}
