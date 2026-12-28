import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TOAST_DURATION_MS,
  LOADING_TOAST_MAX_MS,
  TOAST_SAFETY_BUFFER_MS,
  computeSafeHoverCardPosition,
  resolveToastAutoDismissMs,
} from '@/lib/popup-ux';

describe('popup-ux helpers', () => {
  describe('resolveToastAutoDismissMs', () => {
    it('trả về thời gian tự ẩn dự phòng gồm duration + buffer cho toast thường', () => {
      expect(resolveToastAutoDismissMs('success', 2000)).toBe(2000 + TOAST_SAFETY_BUFFER_MS);
      expect(resolveToastAutoDismissMs('error', 4000)).toBe(4000 + TOAST_SAFETY_BUFFER_MS);
    });

    it('dùng mặc định khi duration không hợp lệ hoặc là Infinity', () => {
      expect(resolveToastAutoDismissMs('success')).toBe(
        DEFAULT_TOAST_DURATION_MS + TOAST_SAFETY_BUFFER_MS
      );
      expect(resolveToastAutoDismissMs('blank', Infinity)).toBe(
        DEFAULT_TOAST_DURATION_MS + TOAST_SAFETY_BUFFER_MS
      );
    });

    it('giới hạn trần an toàn cho toast dạng loading để không bao giờ bị treo vĩnh viễn', () => {
      expect(resolveToastAutoDismissMs('loading', Infinity)).toBe(LOADING_TOAST_MAX_MS);
      expect(resolveToastAutoDismissMs('loading', 1000)).toBe(LOADING_TOAST_MAX_MS);
    });
  });

  describe('computeSafeHoverCardPosition', () => {
    it('định vị thẻ bên phải Sidebar và căn mũi tên đúng tâm mục đang hover', () => {
      const pos = computeSafeHoverCardPosition({
        anchorTop: 200,
        anchorHeight: 40,
        anchorRight: 256,
        sidebarWidth: 256,
        viewportHeight: 900,
        estimatedCardHeight: 150,
      });

      expect(pos.top).toBe(192);
      expect(pos.left).toBe(268);
      expect(pos.arrowTop).toBe(28);
    });

    it('không để thẻ tràn xuống dưới đáy màn hình khi hover mục gần cuối Sidebar', () => {
      const pos = computeSafeHoverCardPosition({
        anchorTop: 720,
        anchorHeight: 40,
        anchorRight: 64,
        sidebarWidth: 64,
        viewportHeight: 760,
        estimatedCardHeight: 240,
      });

      expect(pos.top).toBeLessThanOrEqual(760 - 240 - 16);
      expect(pos.left).toBe(76);
      expect(pos.arrowTop).toBeGreaterThanOrEqual(18);
      expect(pos.arrowTop).toBeLessThanOrEqual(240 - 22);
    });

    it('không để thẻ đè lên Header khi hover mục sát mép trên', () => {
      const pos = computeSafeHoverCardPosition({
        anchorTop: 50,
        anchorHeight: 36,
        anchorRight: 256,
        sidebarWidth: 256,
        viewportHeight: 800,
        estimatedCardHeight: 148,
      });

      expect(pos.top).toBe(68);
      expect(pos.arrowTop).toBeGreaterThanOrEqual(18);
    });
  });
});
