'use client';

import {
  DEFAULT_THEME_ID,
  THEMES_REGISTRY,
  THEME_IDS,
  isValidThemeId,
  resolveThemeIdFromLegacy,
  type ThemeDefinition,
  type ThemeId,
} from '@/lib/themes/registry';

export {
  DEFAULT_THEME_ID,
  THEMES_REGISTRY,
  THEME_IDS,
  isValidThemeId,
  resolveThemeIdFromLegacy,
  type ThemeDefinition,
  type ThemeId,
};

export type FontFamilyOption = 'inter' | 'be-vietnam-pro' | 'roboto' | 'lexend';
export type WebFontSizeOption = 'sm' | 'base' | 'lg' | 'xl';
export type ChatbotFontSizeOption = 'sm' | 'base' | 'lg';
export type ThemeColorOption = 'oolong' | 'indigo' | 'emerald' | 'amber' | 'blue' | 'rose';
export type ColorModeOption = 'light' | 'dark' | 'system';
export type DesignConceptOption = 'tea' | 'slate';

export interface AppearanceSettings {
  themeId: ThemeId;
  fontFamily: FontFamilyOption;
  fontSize: WebFontSizeOption;
  chatbotFontSize: ChatbotFontSizeOption;
  themeColor: ThemeColorOption;
  colorMode: ColorModeOption;
  designConcept?: DesignConceptOption;
  elderlyMode: boolean; // Chế độ Người cao tuổi / Dễ nhìn & Chữ lớn cho người ít hiểu biết công nghệ
  lastUpdated: string;
}

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  themeId: DEFAULT_THEME_ID,
  fontFamily: 'be-vietnam-pro',
  fontSize: 'base',
  chatbotFontSize: 'base',
  themeColor: 'oolong',
  colorMode: 'light',
  designConcept: 'tea',
  elderlyMode: false,
  lastUpdated: new Date().toISOString(),
};

export const DESIGN_CONCEPT_MAP: Record<
  DesignConceptOption,
  {
    name: string;
    badge: string;
    description: string;
    defaultThemeColor: ThemeColorOption;
    canvasHex: string;
    cardHex: string;
    inkHex: string;
    primaryHex: string;
    accentHex: string;
    borderHex: string;
  }
> = {
  tea: {
    name: 'Concept A — Specialty Tea & Roastery',
    badge: 'Mặc định • F&B Craft',
    description: 'Tông Kem Sữa ấm (#FAF7F2), Espresso đậm (#1C1613), Hổ Phách Ô Long (#9A3412) & Xanh Matcha (#15803D) chuẩn chuỗi F&B Specialty.',
    defaultThemeColor: 'oolong',
    canvasHex: '#FAF7F2',
    cardHex: '#FFFFFF',
    inkHex: '#1C1613',
    primaryHex: '#9A3412',
    accentHex: '#15803D',
    borderHex: '#E7E0D6',
  },
  slate: {
    name: 'Concept B — Modern Slate & Indigo ERP',
    badge: 'Enterprise SaaS',
    description: 'Tông Xám Đá lạnh (#F8FAFC), Đen Slate (#0F172A), Indigo sắc nét (#4F46E5) & Ngọc Lục Bảo (#059669) chuẩn Square POS / Linear.',
    defaultThemeColor: 'indigo',
    canvasHex: '#F8FAFC',
    cardHex: '#FFFFFF',
    inkHex: '#0F172A',
    primaryHex: '#4F46E5',
    accentHex: '#059669',
    borderHex: '#E2E8F0',
  },
};

const STORAGE_KEY = 'h2_appearance_settings_v1';

export const FONT_FAMILY_MAP: Record<FontFamilyOption, { name: string; cssFont: string; preview: string }> = {
  'be-vietnam-pro': {
    name: 'Be Vietnam Pro (Khuyên dùng)',
    cssFont: 'var(--font-be-vietnam-pro), "Be Vietnam Pro", system-ui, -apple-system, sans-serif',
    preview: 'H2 MilkTea - Trà sữa chuẩn vị, thơm ngon đậm đà',
  },
  'inter': {
    name: 'Inter Modern',
    cssFont: 'var(--font-inter), Inter, system-ui, -apple-system, sans-serif',
    preview: 'H2 MilkTea - Hiện đại, tinh tế và tối ưu hiển thị',
  },
  'roboto': {
    name: 'Roboto Standard',
    cssFont: 'var(--font-roboto), Roboto, system-ui, -apple-system, sans-serif',
    preview: 'H2 MilkTea - Sáng rõ, phù hợp màn hình thu ngân POS',
  },
  'lexend': {
    name: 'Lexend High-Legibility',
    cssFont: 'var(--font-lexend), Lexend, system-ui, -apple-system, sans-serif',
    preview: 'H2 MilkTea - Dễ nhìn, đọc số lượng và giá tiền nhanh',
  },
};

export const WEB_FONT_SIZE_MAP: Record<WebFontSizeOption, { label: string; rootPx: string }> = {
  sm: { label: 'Nhỏ (14px)', rootPx: '14px' },
  base: { label: 'Chuẩn (15px)', rootPx: '15px' },
  lg: { label: 'Lớn (16px)', rootPx: '16px' },
  xl: { label: 'Rất lớn (17.5px)', rootPx: '17.5px' },
};

export const CHATBOT_FONT_SIZE_MAP: Record<ChatbotFontSizeOption, { label: string; textClass: string; px: string }> = {
  sm: { label: 'Nhỏ (13px)', textClass: 'text-[13px]', px: '13px' },
  base: { label: 'Vừa (14px)', textClass: 'text-[14px]', px: '14px' },
  lg: { label: 'Lớn (15.5px)', textClass: 'text-[15.5px]', px: '15.5px' },
};

export const COLOR_MODE_OPTIONS: Record<ColorModeOption, { label: string; description: string }> = {
  light: {
    label: 'Giao diện Sáng',
    description: 'Nền sáng dịu mắt, phù hợp môi trường ban ngày',
  },
  dark: {
    label: 'Giao diện Tối (Dark Mode)',
    description: 'Màu nền đen than huyền bí, chống mỏi mắt cho ca tối',
  },
  system: {
    label: 'Tự động theo thiết bị',
    description: 'Đồng bộ chế độ sáng/tối theo cài đặt của hệ điều hành',
  },
};

export const THEME_COLOR_MAP: Record<
  ThemeColorOption,
  {
    name: string;
    primaryHex: string;
    primaryHsl: string;
    ringHsl: string;
    gradientClass: string;
    activeNavClass: string;
  }
> = {
  oolong: {
    name: 'Ô Long Rang Hổ Phách (Specialty Tea)',
    primaryHex: '#9a3412',
    primaryHsl: '15 79% 34%',
    ringHsl: '15 79% 34%',
    gradientClass: 'from-amber-800 to-orange-900',
    activeNavClass: 'bg-[#9A3412] text-white',
  },
  indigo: {
    name: 'Indigo Tinh Tế (Modern Slate ERP)',
    primaryHex: '#4f46e5',
    primaryHsl: '243 75% 59%',
    ringHsl: '243 75% 59%',
    gradientClass: 'from-indigo-600 to-indigo-700',
    activeNavClass: 'bg-indigo-600 text-white',
  },
  emerald: {
    name: 'Matcha Uji Thanh Mát',
    primaryHex: '#059669',
    primaryHsl: '160 84% 39%',
    ringHsl: '160 84% 39%',
    gradientClass: 'from-emerald-600 to-teal-600',
    activeNavClass: 'bg-emerald-600 text-white',
  },
  amber: {
    name: 'Hoàng Kim Đường Đen',
    primaryHex: '#d97706',
    primaryHsl: '38 92% 50%',
    ringHsl: '38 92% 50%',
    gradientClass: 'from-amber-600 to-amber-700',
    activeNavClass: 'bg-amber-600 text-white',
  },
  blue: {
    name: 'Xanh Đại Dương Enterprise',
    primaryHex: '#1d4ed8',
    primaryHsl: '224 76% 48%',
    ringHsl: '224 76% 48%',
    gradientClass: 'from-blue-700 to-blue-800',
    activeNavClass: 'bg-blue-700 text-white',
  },
  rose: {
    name: 'Hồng Trà Dâu Tây',
    primaryHex: '#be123c',
    primaryHsl: '345 83% 41%',
    ringHsl: '345 83% 41%',
    gradientClass: 'from-rose-700 to-rose-800',
    activeNavClass: 'bg-rose-700 text-white',
  },
};

export function getAppearanceSettings(): AppearanceSettings {
  if (typeof window === 'undefined') return DEFAULT_APPEARANCE_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE_SETTINGS;
    const parsed = JSON.parse(raw);
    const resolvedThemeId = resolveThemeIdFromLegacy(parsed);
    const themeDef = THEMES_REGISTRY[resolvedThemeId];
    const resolvedConcept: DesignConceptOption =
      parsed.designConcept === 'slate' || parsed.designConcept === 'tea'
        ? parsed.designConcept
        : themeDef.legacyConcept;
    return {
      themeId: resolvedThemeId,
      fontFamily: parsed.fontFamily || DEFAULT_APPEARANCE_SETTINGS.fontFamily,
      fontSize: parsed.fontSize || DEFAULT_APPEARANCE_SETTINGS.fontSize,
      chatbotFontSize: parsed.chatbotFontSize || DEFAULT_APPEARANCE_SETTINGS.chatbotFontSize,
      themeColor: parsed.themeColor || themeDef.legacyThemeColor,
      colorMode: parsed.colorMode || DEFAULT_APPEARANCE_SETTINGS.colorMode,
      designConcept: resolvedConcept,
      elderlyMode: Boolean(parsed.elderlyMode),
      lastUpdated: parsed.lastUpdated || new Date().toISOString(),
    };
  } catch {
    return DEFAULT_APPEARANCE_SETTINGS;
  }
}

export function saveAppearanceSettings(settings: AppearanceSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    applyAppearanceSettings(settings);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('h2_appearance_settings_updated', { detail: settings }));
    }
  } catch (err) {
    console.error('Failed to save appearance settings', err);
  }
}

/**
 * Áp dụng Dark Mode và Màu chủ đạo toàn diện vào DOM
 */
export function applyAppearanceSettings(settings: AppearanceSettings): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const body = document.body;

  // 1. ÁP DỤNG DARK MODE THỰC THỤ
  let isDark = false;
  if (settings.colorMode === 'dark') {
    isDark = true;
  } else if (settings.colorMode === 'system') {
    isDark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  // 2. ÁP DỤNG FONT FAMILY & FONT SIZE ĐỒNG BỘ TOÀN DIỆN
  const fontConfig = FONT_FAMILY_MAP[settings.fontFamily] || FONT_FAMILY_MAP['be-vietnam-pro'];
  root.style.setProperty('--h2-app-font', fontConfig.cssFont);
  root.style.setProperty('--h2-web-font-family', fontConfig.cssFont);
  root.style.setProperty('--font-sans', fontConfig.cssFont);
  if (body?.style) {
    if (typeof body.style.setProperty === 'function') {
      body.style.setProperty('font-family', fontConfig.cssFont, 'important');
    } else {
      body.style.fontFamily = fontConfig.cssFont;
    }
  }

  const sizeConfig = WEB_FONT_SIZE_MAP[settings.fontSize] || WEB_FONT_SIZE_MAP['base'];
  root.style.setProperty('--h2-app-font-size', sizeConfig.rootPx);
  root.style.setProperty('--h2-web-font-size', sizeConfig.rootPx);
  root.style.fontSize = sizeConfig.rootPx;

  const chatbotConfig = CHATBOT_FONT_SIZE_MAP[settings.chatbotFontSize] || CHATBOT_FONT_SIZE_MAP['base'];
  root.style.setProperty('--h2-chatbot-font-size', chatbotConfig.px);
  root.style.setProperty('--h2-chat-font-size', chatbotConfig.px);
  root.style.setProperty('--h2-chat-font-family', fontConfig.cssFont);

  // 3. ÁP DỤNG THEME HỢP NHẤT (THEMES_REGISTRY: Màu sắc, Bề mặt, Bo góc & Bộ Icon)
  const resolvedThemeId = resolveThemeIdFromLegacy(settings);
  const themeDef = THEMES_REGISTRY[resolvedThemeId] || THEMES_REGISTRY[DEFAULT_THEME_ID];
  const palette = isDark ? themeDef.dark : themeDef.light;

  root.style.setProperty('--h2-theme-primary', palette.primary);
  root.style.setProperty('--h2-theme-primary-fg', palette.primaryTextOnPrimary);
  root.style.setProperty('--h2-surface-canvas', palette.canvas);
  root.style.setProperty('--h2-surface-card', palette.card);
  root.style.setProperty('--h2-sidebar-bg', palette.sidebarBg);
  root.style.setProperty('--h2-sidebar-soft-bg', palette.sidebarSoftBg);
  root.style.setProperty('--h2-sidebar-active-bg', palette.sidebarActiveBg);
  root.style.setProperty('--h2-sidebar-active-text', palette.sidebarActiveText);
  root.style.setProperty('--h2-ink-primary', palette.ink);
  root.style.setProperty('--h2-ink-muted', palette.inkMuted);
  root.style.setProperty('--h2-border-subtle', palette.border);
  root.style.setProperty('--h2-accent-success', palette.accent);
  root.style.setProperty('--h2-radius-card', themeDef.radiusCard);
  root.style.setProperty('--h2-radius-button', themeDef.radiusButton);
  root.style.setProperty('--h2-icon-radius', themeDef.iconRadius);
  root.style.setProperty('--h2-card-shadow', themeDef.shadowCard);
  root.style.setProperty('--primary', themeDef.primaryHslLight);
  root.style.setProperty('--ring', themeDef.ringHslLight);
  root.setAttribute('data-h2-theme-id', resolvedThemeId);
  root.setAttribute('data-h2-concept', themeDef.legacyConcept);
  root.setAttribute('data-h2-theme', themeDef.legacyThemeColor);
  root.setAttribute('data-theme-mode', settings.colorMode);

  // 4. ÁP DỤNG CHẾ ĐỘ NGƯỜI CAO TUỔI / DỄ THAO TÁC (ELDERLY ACCESSIBILITY MODE)
  if (settings.elderlyMode) {
    root.classList?.add('h2-elderly-mode');
    body?.classList?.add('h2-elderly-mode');
    root.setAttribute?.('data-elderly-mode', 'true');
    if (root.style) {
      root.style.fontSize = '18px';
      root.style.setProperty('--h2-app-font-size', '18px');
      root.style.setProperty('--h2-web-font-size', '18px');
    }
  } else {
    root.classList?.remove('h2-elderly-mode');
    body?.classList?.remove('h2-elderly-mode');
    root.removeAttribute?.('data-elderly-mode');
    if (root.style) {
      root.style.fontSize = sizeConfig.rootPx;
      root.style.setProperty('--h2-app-font-size', sizeConfig.rootPx);
      root.style.setProperty('--h2-web-font-size', sizeConfig.rootPx);
    }
  }
}
