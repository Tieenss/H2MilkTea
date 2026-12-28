import { describe, it, expect } from 'vitest';
import {
  computeNextProgress,
  extractNavigationLabel,
  isInternalNavigationTarget,
  shouldInterceptAnchorClick,
} from '@/lib/navigation-progress';

describe('navigation-progress helpers', () => {
  const currentUrl = new URL('https://h2milktea.local/dashboard?tab=overview');

  describe('shouldInterceptAnchorClick', () => {
    it('chấp nhận click chuột trái bình thường trong cùng tab', () => {
      expect(
        shouldInterceptAnchorClick({
          button: 0,
          metaKey: false,
          ctrlKey: false,
          shiftKey: false,
          altKey: false,
          defaultPrevented: false,
          target: '_self',
          hasDownload: false,
        })
      ).toBe(true);
    });

    it('bỏ qua click mở tab mới (Ctrl/Cmd/Shift/chuột giữa), target="_blank", download hoặc đã preventDefault', () => {
      const base = {
        button: 0,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        defaultPrevented: false,
        target: null,
        hasDownload: false,
      };

      expect(shouldInterceptAnchorClick({ ...base, ctrlKey: true })).toBe(false);
      expect(shouldInterceptAnchorClick({ ...base, metaKey: true })).toBe(false);
      expect(shouldInterceptAnchorClick({ ...base, shiftKey: true })).toBe(false);
      expect(shouldInterceptAnchorClick({ ...base, altKey: true })).toBe(false);
      expect(shouldInterceptAnchorClick({ ...base, button: 1 })).toBe(false);
      expect(shouldInterceptAnchorClick({ ...base, defaultPrevented: true })).toBe(false);
      expect(shouldInterceptAnchorClick({ ...base, target: '_blank' })).toBe(false);
      expect(shouldInterceptAnchorClick({ ...base, hasDownload: true })).toBe(false);
    });
  });

  describe('isInternalNavigationTarget', () => {
    it('nhận diện đúng route nội bộ khác với route hiện tại', () => {
      expect(isInternalNavigationTarget('/pos', currentUrl)).toBe(true);
      expect(isInternalNavigationTarget('/orders?page=2', currentUrl)).toBe(true);
      expect(isInternalNavigationTarget('/dashboard?tab=sales', currentUrl)).toBe(true);
      expect(
        isInternalNavigationTarget('https://h2milktea.local/kitchen', currentUrl)
      ).toBe(true);
    });

    it('bỏ qua cùng route hiện tại, #hash, link ngoài domain và các giao thức đặc biệt', () => {
      expect(isInternalNavigationTarget('/dashboard?tab=overview', currentUrl)).toBe(false);
      expect(isInternalNavigationTarget('/dashboard?tab=overview#top', currentUrl)).toBe(false);
      expect(isInternalNavigationTarget('#section-1', currentUrl)).toBe(false);
      expect(isInternalNavigationTarget('https://google.com', currentUrl)).toBe(false);
      expect(isInternalNavigationTarget('mailto:test@example.com', currentUrl)).toBe(false);
      expect(isInternalNavigationTarget('tel:0909123456', currentUrl)).toBe(false);
      expect(isInternalNavigationTarget('javascript:void(0)', currentUrl)).toBe(false);
      expect(isInternalNavigationTarget('', currentUrl)).toBe(false);
    });
  });

  describe('computeNextProgress', () => {
    it('tăng tiến dần và không bao giờ vượt quá 92% trước khi trang tải xong', () => {
      let value = 16;
      for (let i = 0; i < 40; i++) {
        const next = computeNextProgress(value);
        expect(next).toBeGreaterThanOrEqual(value);
        expect(next).toBeLessThanOrEqual(92);
        value = next;
      }
      expect(value).toBe(92);
    });
  });

  describe('extractNavigationLabel', () => {
    it('ưu tiên data-nav-label / aria-label gọn gàng và cắt phần badge dài', () => {
      expect(
        extractNavigationLabel({
          getAttribute: (name) =>
            name === 'aria-label' ? 'Bếp, có 3 mục chưa xử lý' : null,
          textContent: 'Bếp 3',
        })
      ).toBe('Bếp');

      expect(
        extractNavigationLabel({
          getAttribute: () => null,
          textContent: '\n  3\n  Bán hàng POS  \n',
        })
      ).toBe('Bán hàng POS');
    });

    it('cắt gọn nhãn quá dài tối đa 32 ký tự', () => {
      const longLabel = extractNavigationLabel({
        getAttribute: () => null,
        textContent: 'Báo cáo doanh thu và lợi nhuận chi tiết theo từng chi nhánh',
      });
      expect(longLabel.length).toBeLessThanOrEqual(32);
      expect(longLabel.endsWith('…')).toBe(true);
    });
  });
});
