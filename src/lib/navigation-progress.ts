export const NAVIGATION_START_EVENT = 'h2:navigation-start';

export interface AnchorClickMeta {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
  target?: string | null;
  hasDownload?: boolean;
}

export interface LabelSource {
  getAttribute?: (name: string) => string | null;
  textContent?: string | null;
}

/**
 * Kiểm tra sự kiện click chuột trên thẻ <a> có phải là thao tác điều hướng
 * bình thường trong cùng tab hiện tại hay không.
 */
export function shouldInterceptAnchorClick(meta: AnchorClickMeta): boolean {
  if (meta.defaultPrevented) return false;
  if (meta.button !== 0) return false;
  if (meta.metaKey || meta.ctrlKey || meta.shiftKey || meta.altKey) return false;
  if (meta.hasDownload) return false;

  const target = (meta.target ?? '').trim().toLowerCase();
  if (target && target !== '_self') return false;

  return true;
}

/**
 * Kiểm tra href có trỏ đến một route nội bộ khác với URL hiện tại hay không.
 * Bỏ qua #hash cùng trang, mailto:, tel:, javascript:, và link ngoài domain.
 */
export function isInternalNavigationTarget(
  href: string | null | undefined,
  currentUrl: URL
): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return false;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('data:')
  ) {
    return false;
  }

  let resolved: URL;
  try {
    resolved = new URL(trimmed, currentUrl.href);
  } catch {
    return false;
  }

  if (resolved.origin !== currentUrl.origin) {
    return false;
  }

  // Bấm vào chính route hiện tại (hoặc chỉ đổi hash) không kích hoạt tải trang mới
  if (
    resolved.pathname === currentUrl.pathname &&
    resolved.search === currentUrl.search
  ) {
    return false;
  }

  return true;
}

/**
 * Tính % tiến độ tiếp theo theo đường cong tiệm cận tự nhiên (dừng ở mức tối đa 92%
 * cho tới khi route mới thực sự sẵn sàng và hoàn tất lên 100%).
 */
export function computeNextProgress(current: number): number {
  const safeCurrent = Number.isFinite(current) ? Math.max(0, current) : 0;
  if (safeCurrent >= 92) return 92;

  let step: number;
  if (safeCurrent < 30) {
    step = 14;
  } else if (safeCurrent < 60) {
    step = 9;
  } else if (safeCurrent < 80) {
    step = 4;
  } else {
    step = 1.5;
  }

  return Math.min(92, Math.round((safeCurrent + step) * 10) / 10);
}

/**
 * Trích xuất tên chức năng ngắn gọn từ thẻ link để hiển thị thân thiện trong pill loading.
 */
export function extractNavigationLabel(source: LabelSource | null | undefined): string {
  if (!source) return '';

  const candidates = [
    source.getAttribute?.('data-nav-label'),
    source.getAttribute?.('aria-label'),
    source.getAttribute?.('title'),
    source.textContent,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    // Lấy dòng/cụm ngắn gọn, gộp khoảng trắng và bỏ số badge thừa ở cuối
    const normalized = raw
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.length > 0 && !/^\d+\+?$/.test(line));

    if (!normalized) continue;

    // Cắt phần mô tả phụ sau dấu phẩy dài trong aria-label (vd: "POS, có 2 mục chưa xử lý")
    const primary = normalized.split(',')[0].replace(/\s+/g, ' ').trim();
    if (!primary || /^\d+\+?$/.test(primary)) continue;

    if (primary.length <= 32) return primary;
    return `${primary.slice(0, 31).trimEnd()}…`;
  }

  return '';
}

/**
 * Phát sự kiện bắt đầu chuyển trang thủ công (dùng cho các nút gọi router.push()).
 */
export function emitNavigationStart(label?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(NAVIGATION_START_EVENT, {
      detail: { label: label?.trim() || '' },
    })
  );
}
