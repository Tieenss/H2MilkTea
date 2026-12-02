import { describe, it, expect } from 'vitest';
import {
  THEMES_REGISTRY,
  THEME_IDS,
  calculateContrastRatio,
  resolveThemeIdFromLegacy,
  getThemeBootstrapScript,
} from '@/lib/themes/registry';

describe('Themes System — WCAG Contrast, Legacy Migration & FOUC Bootstrap', () => {
  it('ensures ALL 3 themes pass WCAG AA >= 4.5:1 for text/surface pairs in BOTH Light and Dark modes', () => {
    for (const id of THEME_IDS) {
      const theme = THEMES_REGISTRY[id];

      for (const mode of ['light', 'dark'] as const) {
        const p = theme[mode];

        // Primary body ink on canvas & card
        expect(calculateContrastRatio(p.ink, p.canvas), `${id}.${mode} ink on canvas`).toBeGreaterThanOrEqual(4.5);
        expect(calculateContrastRatio(p.ink, p.card), `${id}.${mode} ink on card`).toBeGreaterThanOrEqual(4.5);
        expect(calculateContrastRatio(p.ink, p.sidebarBg), `${id}.${mode} ink on sidebarBg`).toBeGreaterThanOrEqual(4.5);

        // Muted text on canvas & card
        expect(calculateContrastRatio(p.inkMuted, p.canvas), `${id}.${mode} inkMuted on canvas`).toBeGreaterThanOrEqual(4.5);
        expect(calculateContrastRatio(p.inkMuted, p.card), `${id}.${mode} inkMuted on card`).toBeGreaterThanOrEqual(4.5);

        // Primary text/link on card & sidebarSoftBg
        expect(calculateContrastRatio(p.primary, p.card), `${id}.${mode} primary on card`).toBeGreaterThanOrEqual(4.5);
        expect(calculateContrastRatio(p.primary, p.sidebarSoftBg), `${id}.${mode} primary on sidebarSoftBg`).toBeGreaterThanOrEqual(4.5);

        // Button foreground on primary & active sidebar item
        expect(
          calculateContrastRatio(p.primaryTextOnPrimary, p.primary),
          `${id}.${mode} primaryTextOnPrimary on primary`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          calculateContrastRatio(p.sidebarActiveText, p.sidebarActiveBg),
          `${id}.${mode} sidebarActiveText on sidebarActiveBg`
        ).toBeGreaterThanOrEqual(4.5);

        // Accent text/icon on card & canvas
        expect(calculateContrastRatio(p.accent, p.card), `${id}.${mode} accent on card`).toBeGreaterThanOrEqual(4.5);
        expect(calculateContrastRatio(p.accent, p.canvas), `${id}.${mode} accent on canvas`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('migrates legacy localStorage designConcept and themeColor cleanly to ThemeId', () => {
    expect(resolveThemeIdFromLegacy(null)).toBe('oolong-craft');
    expect(resolveThemeIdFromLegacy({ designConcept: 'tea', themeColor: 'oolong' })).toBe('oolong-craft');
    expect(resolveThemeIdFromLegacy({ designConcept: 'slate', themeColor: 'indigo' })).toBe('slate-erp');
    expect(resolveThemeIdFromLegacy({ themeColor: 'blue' })).toBe('slate-erp');
    expect(resolveThemeIdFromLegacy({ themeColor: 'emerald' })).toBe('matcha-zen');
    expect(resolveThemeIdFromLegacy({ themeId: 'matcha-zen', designConcept: 'slate' })).toBe('matcha-zen');
    expect(resolveThemeIdFromLegacy({ themeId: 'invalid-id', themeColor: 'emerald' })).toBe('matcha-zen');
  });

  it('generates valid inline FOUC-prevention bootstrap script setting data-h2-theme-id', () => {
    const script = getThemeBootstrapScript();
    expect(script).toContain('h2_appearance_settings_v1');
    expect(script).toContain('data-h2-theme-id');
    expect(script).toContain('oolong-craft');
    expect(script).toContain('slate-erp');
    expect(script).toContain('matcha-zen');
    // Must parse as valid JS
    expect(() => new Function(script)).not.toThrow();
  });
});
