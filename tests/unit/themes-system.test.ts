import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  THEME_IDS,
  THEMES_REGISTRY,
  DEFAULT_THEME_ID,
} from '@/lib/themes/registry';
import {
  FEATURE_ICON_KEYS,
  THEME_ICON_PACKS,
  resolveFeatureIconKey,
} from '@/lib/themes/iconPacks';
import {
  getAppearanceSettings,
  applyAppearanceSettings,
  DEFAULT_APPEARANCE_SETTINGS,
} from '@/lib/settings/appearanceSettings';
import { navigation } from '@/lib/navigation';

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => map.set(k, String(v)),
    removeItem: (k: string) => map.delete(k),
    clear: () => map.clear(),
  };
}

describe('Themes System — Icon Packs, Navigation Coverage & DOM Application', () => {
  beforeEach(() => {
    const storage = createMockStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      localStorage: storage,
      dispatchEvent: vi.fn(),
      matchMedia: vi.fn().mockReturnValue({ matches: false }),
    });
  });

  it('provides all 16 FeatureIconKeys across all 3 Themes with distinct glyphs for core features', () => {
    for (const themeId of THEME_IDS) {
      const pack = THEME_ICON_PACKS[themeId];
      for (const key of FEATURE_ICON_KEYS) {
        expect(pack[key], `${themeId} missing icon key ${key}`).toBeDefined();
      }
    }

    // Core icons must genuinely differ across the 3 themes (not identical icon copies)
    for (const coreKey of ['dashboard', 'pos', 'kitchen', 'orders', 'menu'] as const) {
      const a = THEME_ICON_PACKS['oolong-craft'][coreKey];
      const b = THEME_ICON_PACKS['slate-erp'][coreKey];
      const c = THEME_ICON_PACKS['matcha-zen'][coreKey];
      expect(a).not.toBe(b);
      expect(b).not.toBe(c);
      expect(a).not.toBe(c);
    }
  });

  it('maps every route in navigation.ts to a valid FeatureIconKey', () => {
    const flatItems = navigation.flatMap((item) => [item, ...(item.children || [])]);
    expect(flatItems.length).toBeGreaterThan(10);

    for (const item of flatItems) {
      const key = resolveFeatureIconKey(item.href, item.name);
      expect((FEATURE_ICON_KEYS as readonly string[]).includes(key)).toBe(true);
    }
  });

  it('auto-migrates legacy localStorage settings into unified themeId', () => {
    localStorage.setItem(
      'h2_appearance_settings_v1',
      JSON.stringify({ designConcept: 'slate', themeColor: 'indigo', colorMode: 'light' })
    );
    expect(getAppearanceSettings().themeId).toBe('slate-erp');

    localStorage.setItem(
      'h2_appearance_settings_v1',
      JSON.stringify({ themeColor: 'emerald', colorMode: 'dark' })
    );
    const loaded = getAppearanceSettings();
    expect(loaded.themeId).toBe('matcha-zen');
    expect(loaded.colorMode).toBe('dark');
  });

  it('applies data-h2-theme-id, CSS variables, Dark Mode, and Elderly Mode cleanly to DOM', () => {
    const attrs = new Map<string, string>();
    const styles = new Map<string, string>();
    const classes = new Set<string>();

    const mockRoot = {
      style: {
        fontSize: '',
        setProperty: (k: string, v: string) => styles.set(k, v),
      },
      classList: {
        add: (c: string) => classes.add(c),
        remove: (c: string) => classes.delete(c),
      },
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      removeAttribute: (k: string) => attrs.delete(k),
    };

    vi.stubGlobal('document', {
      documentElement: mockRoot,
      body: {
        style: { setProperty: vi.fn() },
        classList: { add: vi.fn(), remove: vi.fn() },
      },
    });

    applyAppearanceSettings({
      ...DEFAULT_APPEARANCE_SETTINGS,
      themeId: 'matcha-zen',
      colorMode: 'dark',
      elderlyMode: true,
    });

    expect(attrs.get('data-h2-theme-id')).toBe('matcha-zen');
    expect(attrs.get('data-elderly-mode')).toBe('true');
    expect(classes.has('dark')).toBe(true);
    expect(classes.has('h2-elderly-mode')).toBe(true);
    expect(styles.get('--h2-theme-primary')).toBe(THEMES_REGISTRY['matcha-zen'].dark.primary);
    expect(styles.get('--h2-radius-card')).toBe(THEMES_REGISTRY['matcha-zen'].radiusCard);
    expect(styles.get('--h2-app-font-size')).toBe('18px');

    // Default theme check
    expect(DEFAULT_THEME_ID).toBe('oolong-craft');
  });
});
