export const HOVER_CARD_OPEN_DELAY_MS = 350;
export const HOVER_CARD_CLOSE_DELAY_MS = 140;

export const DEFAULT_TOAST_DURATION_MS = 3500;
export const TOAST_SAFETY_BUFFER_MS = 650;
export const LOADING_TOAST_MAX_MS = 15000;

/**
 * Tính thời gian tự ẩn dự phòng (hard safety auto-dismiss) cho toast.
 * Trên thiết bị cảm ứng, react-hot-toast có thể bị kẹt trạng thái pause do synthetic mouseenter;
 * bộ đếm dự phòng này đảm bảo toast luôn tự đóng đúng hạn.
 */
export function resolveToastAutoDismissMs(
  type: string,
  duration?: number
): number {
  if (type === 'loading') {
    return LOADING_TOAST_MAX_MS;
  }

  if (
    typeof duration === 'number' &&
    Number.isFinite(duration) &&
    duration > 0 &&
    duration !== Infinity
  ) {
    return Math.round(duration + TOAST_SAFETY_BUFFER_MS);
  }

  return DEFAULT_TOAST_DURATION_MS + TOAST_SAFETY_BUFFER_MS;
}

export interface HoverCardPositionInput {
  anchorTop: number;
  anchorHeight: number;
  anchorRight: number;
  sidebarWidth: number;
  viewportHeight: number;
  estimatedCardHeight: number;
  topOffset?: number;
  bottomPadding?: number;
  gap?: number;
}

export interface HoverCardPositionResult {
  top: number;
  left: number;
  arrowTop: number;
}

/**
 * Tính tọa độ hiển thị Hover Card bên cạnh Sidebar sao cho không tràn trên/dưới
 * và mũi tên luôn chỉ chính xác vào tâm mục đang hover.
 */
export function computeSafeHoverCardPosition(
  input: HoverCardPositionInput
): HoverCardPositionResult {
  const topOffset = input.topOffset ?? 68;
  const bottomPadding = input.bottomPadding ?? 16;
  const gap = input.gap ?? 12;

  const safeHeight = Math.max(80, input.estimatedCardHeight);
  const maxTop = Math.max(topOffset, input.viewportHeight - safeHeight - bottomPadding);
  const idealTop = input.anchorTop - 8;
  const top = Math.min(Math.max(topOffset, idealTop), maxTop);

  const left = Math.max(input.anchorRight + gap, input.sidebarWidth + gap);

  const anchorCenterY = input.anchorTop + input.anchorHeight / 2;
  const rawArrowTop = anchorCenterY - top;
  const arrowTop = Math.min(Math.max(18, rawArrowTop), Math.max(18, safeHeight - 22));

  return {
    top: Math.round(top),
    left: Math.round(left),
    arrowTop: Math.round(arrowTop),
  };
}
