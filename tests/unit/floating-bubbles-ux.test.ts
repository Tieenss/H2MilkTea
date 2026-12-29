import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { clampBubblePosition } from '@/hooks/useDraggableFloatingBubble';

describe('Floating AI Bubbles UX (Wave 2)', () => {
  describe('clampBubblePosition', () => {
    it('keeps coordinates inside mobile viewport bounds with margin', () => {
      expect(clampBubblePosition(-50, -30, 44, 44, 375, 812, 10)).toEqual({
        x: 10,
        y: 10,
      });

      expect(clampBubblePosition(420, 900, 44, 44, 375, 812, 10)).toEqual({
        x: 321,
        y: 758,
      });
    });

    it('clamps wider pill bubbles accurately using actual element dimensions', () => {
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

    it('uses useDraggableFloatingBubble and scroll isolation in both GlobalAssistant and CustomerChatbot', () => {
      const globalSrc = readSrc('src/components/GlobalAssistant.tsx');
      expect(globalSrc).toContain('useDraggableFloatingBubble');
      expect(globalSrc).toContain('h2-floating-bubble');
      expect(globalSrc).toContain('consumeFabDragFlag');
      expect(globalSrc).toContain('z-[45]');
      expect(globalSrc).toContain('window.innerWidth < 768');
      expect(globalSrc).toContain('bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))]');

      const customerSrc = readSrc('src/app/order/components/CustomerChatbot.tsx');
      expect(customerSrc).toContain('useDraggableFloatingBubble');
      expect(customerSrc).toContain('h2-floating-bubble');
      expect(customerSrc).toContain('consumeFabDragFlag');
      expect(customerSrc).toContain('z-[45]');
    });
  });
});
