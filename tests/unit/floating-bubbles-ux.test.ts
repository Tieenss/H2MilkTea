import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { clampBubblePosition } from '@/hooks/useDraggableFloatingBubble';

describe('Floating Bubbles UX (QA Feedback & Agent AI)', () => {
  describe('clampBubblePosition', () => {
    it('keeps coordinates inside mobile viewport bounds with margin', () => {
      // Kéo quá góc trên trái
      expect(clampBubblePosition(-50, -30, 44, 44, 375, 812, 10)).toEqual({
        x: 10,
        y: 10,
      });

      // Kéo quá góc dưới phải
      expect(clampBubblePosition(420, 900, 44, 44, 375, 812, 10)).toEqual({
        x: 321,
        y: 758,
      });
    });

    it('clamps wider pill bubbles accurately using actual element dimensions', () => {
      // Nút AI tư vấn dạng pill (112x40) trên màn 375x812
      expect(clampBubblePosition(350, 790, 112, 40, 375, 812, 10)).toEqual({
        x: 253,
        y: 762,
      });
    });

    it('preserves valid coordinates within viewport', () => {
      expect(clampBubblePosition(120, 340, 48, 48, 1280, 800, 10)).toEqual({
        x: 120,
        y: 340,
      });
    });

    it('handles tiny viewports safely without NaN or negative coordinates', () => {
      expect(clampBubblePosition(50, 50, 200, 200, 100, 100, 10)).toEqual({
        x: 10,
        y: 10,
      });
    });

    it('respects topInset and bottomInset so bubbles stay clear of Header and mobile bottom bars', () => {
      // Màn iPhone 390x844, Header topInset=64, POS bottomInset=156, margin=10
      // minY = 74, maxY = 844 - 44 - 10 - 156 = 634
      expect(clampBubblePosition(330, 800, 44, 44, 390, 844, 10, 156, 64)).toEqual({
        x: 330,
        y: 634,
      });
      expect(clampBubblePosition(380, 12, 44, 44, 390, 844, 10, 156, 64)).toEqual({
        x: 336,
        y: 74,
      });
    });
  });

  describe('Shared Drag & Scroll Isolation Wiring', () => {
    const readSrc = (relPath: string) =>
      fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

    it('defines touch-action: none and overscroll-behavior: none safeguards in globals.css', () => {
      const css = readSrc('src/app/globals.css');
      expect(css).toContain('.h2-floating-bubble');
      expect(css).toContain('touch-action: none !important;');
      expect(css).toContain('html.h2-bubble-dragging');
      expect(css).toContain('overscroll-behavior: none !important;');
    });

    it('uses useDraggableFloatingBubble and compact default bubble in QABugReporter', () => {
      const qaSrc = readSrc('src/components/assistant/QABugReporter.tsx');
      expect(qaSrc).toContain('useDraggableFloatingBubble');
      expect(qaSrc).toContain('h2-floating-bubble');
      expect(qaSrc).toContain('h2_qa_reporter_fab_pos');
      expect(qaSrc).not.toContain('isMinimizedPill');
    });

    it('does not mount QABugReporter in /order layout so customer buttons stay unobstructed (Phase 3 - 3.7)', () => {
      const orderLayoutSrc = readSrc('src/app/order/layout.tsx');
      expect(orderLayoutSrc).not.toContain('QABugReporter');
    });

    it('uses useDraggableFloatingBubble and scroll isolation in both GlobalAssistant and CustomerChatbot', () => {
      const globalSrc = readSrc('src/components/assistant/GlobalAssistant.tsx');
      expect(globalSrc).toContain('useDraggableFloatingBubble');
      expect(globalSrc).toContain('h2-floating-bubble');
      expect(globalSrc).toContain('consumeFabDragFlag');

      const customerSrc = readSrc('src/app/order/components/CustomerChatbot.tsx');
      expect(customerSrc).toContain('useDraggableFloatingBubble');
      expect(customerSrc).toContain('h2-floating-bubble');
      expect(customerSrc).toContain('consumeFabDragFlag');
      expect(customerSrc).toContain('z-[45]');
    });

    it('stacks QABugReporter and ScrollToTop vertically without colliding with GlobalAssistant (BUG-16)', () => {
      const qaSrc = readSrc('src/components/assistant/QABugReporter.tsx');
      expect(qaSrc).not.toContain('lg:right-[4.75rem]');
      expect(qaSrc).not.toContain('lg:right-[calc(390px+4.5rem)]');
      expect(qaSrc).toContain('bottom-[5.5rem]');

      const scrollTopSrc = readSrc('src/components/ui/scroll-to-top.tsx');
      expect(scrollTopSrc).not.toContain('bottom-6 right-6');
      expect(scrollTopSrc).toContain('bottom-[9.25rem]');
    });
  });
});
