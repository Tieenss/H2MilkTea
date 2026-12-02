export type ThemeId = 'oolong-craft' | 'slate-erp' | 'matcha-zen';

export const THEME_IDS: readonly ThemeId[] = [
  'oolong-craft',
  'slate-erp',
  'matcha-zen',
] as const;

export const DEFAULT_THEME_ID: ThemeId = 'oolong-craft';

export interface ThemePaletteTokens {
  canvas: string;
  card: string;
  sidebarBg: string;
  sidebarSoftBg: string;
  sidebarActiveBg: string;
  sidebarActiveText: string;
  ink: string;
  inkMuted: string;
  primary: string;
  primaryTextOnPrimary: string;
  accent: string;
  border: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  shortName: string;
  badge: string;
  tagline: string;
  description: string;
  legacyConcept: 'tea' | 'slate';
  legacyThemeColor: 'oolong' | 'indigo' | 'emerald';
  primaryHslLight: string;
  ringHslLight: string;
  radiusCard: string;
  radiusButton: string;
  iconRadius: string;
  iconStrokeWidth: number;
  iconContainerClass: string;
  shadowCard: string;
  light: ThemePaletteTokens;
  dark: ThemePaletteTokens;
}

/**
 * 3 Theme chủ lực đạt chuẩn tương phản WCAG AA (>= 4.5:1 cho chữ/nền, >= 3.0:1 cho icon/viền)
 * trên cả Light Mode và Dark Mode.
 * - `oolong-craft` (Mặc định): giữ nguyên 1:1 bản sắc Specialty Tea hiện tại (bảo toàn ảnh Chương 4).
 */
export const THEMES_REGISTRY: Record<ThemeId, ThemeDefinition> = {
  'oolong-craft': {
    id: 'oolong-craft',
    name: 'Trà Sữa Thủ Công',
    shortName: 'Oolong Craft',
    badge: 'Mặc định • F&B Craft',
    tagline: 'Ấm áp, tinh tế chuẩn quán trà sữa & cà phê thủ công',
    description:
      'Tông Kem Sữa ấm (#FAF7F2), Hổ Phách Ô Long (#9A3412) & Xanh Matcha (#15803D) kèm bộ biểu tượng F&B bo mềm.',
    legacyConcept: 'tea',
    legacyThemeColor: 'oolong',
    primaryHslLight: '15 79% 34%',
    ringHslLight: '15 79% 34%',
    radiusCard: '14px',
    radiusButton: '12px',
    iconRadius: '12px',
    iconStrokeWidth: 2,
    iconContainerClass: 'rounded-xl',
    shadowCard: '0 2px 10px rgba(28, 22, 19, 0.05)',
    light: {
      canvas: '#FAF7F2',
      card: '#FFFFFF',
      sidebarBg: '#FFFFFF',
      sidebarSoftBg: '#FEF3EC',
      sidebarActiveBg: '#9A3412',
      sidebarActiveText: '#FFFFFF',
      ink: '#1C1613',
      inkMuted: '#57534E',
      primary: '#9A3412',
      primaryTextOnPrimary: '#FFFFFF',
      accent: '#15803D',
      border: '#E7E0D6',
    },
    dark: {
      canvas: '#14110F',
      card: '#1D1815',
      sidebarBg: '#191512',
      sidebarSoftBg: '#2C1B12',
      sidebarActiveBg: '#C2410C',
      sidebarActiveText: '#FFFFFF',
      ink: '#F7F3EE',
      inkMuted: '#B8ADA3',
      primary: '#FB923C',
      primaryTextOnPrimary: '#1C1613',
      accent: '#4ADE80',
      border: '#332B26',
    },
  },

  'slate-erp': {
    id: 'slate-erp',
    name: 'Doanh Nghiệp Hiện Đại',
    shortName: 'Modern Slate ERP',
    badge: 'Enterprise POS',
    tagline: 'Sắc nét, chuyên nghiệp kiểu Square POS & Linear',
    description:
      'Tông Xám Đá lạnh (#F8FAFC), Indigo (#4F46E5) & Ngọc Lục Bảo đậm (#047857), bo góc gọn và bộ biểu tượng kỹ thuật nét mảnh.',
    legacyConcept: 'slate',
    legacyThemeColor: 'indigo',
    primaryHslLight: '243 75% 59%',
    ringHslLight: '243 75% 59%',
    radiusCard: '8px',
    radiusButton: '8px',
    iconRadius: '8px',
    iconStrokeWidth: 1.75,
    iconContainerClass: 'rounded-lg',
    shadowCard: '0 1px 4px rgba(15, 23, 42, 0.06)',
    light: {
      canvas: '#F8FAFC',
      card: '#FFFFFF',
      sidebarBg: '#FFFFFF',
      sidebarSoftBg: '#EEF2FF',
      sidebarActiveBg: '#4F46E5',
      sidebarActiveText: '#FFFFFF',
      ink: '#0F172A',
      inkMuted: '#475569',
      primary: '#4F46E5',
      primaryTextOnPrimary: '#FFFFFF',
      accent: '#047857',
      border: '#E2E8F0',
    },
    dark: {
      canvas: '#0B1120',
      card: '#111827',
      sidebarBg: '#0F172A',
      sidebarSoftBg: '#1E1B4B',
      sidebarActiveBg: '#4F46E5',
      sidebarActiveText: '#FFFFFF',
      ink: '#F8FAFC',
      inkMuted: '#94A3B8',
      primary: '#818CF8',
      primaryTextOnPrimary: '#0F172A',
      accent: '#34D399',
      border: '#1E293B',
    },
  },

  'matcha-zen': {
    id: 'matcha-zen',
    name: 'Matcha Tối Giản',
    shortName: 'Matcha Zen',
    badge: 'Dịu mắt • Ca dài',
    tagline: 'Thanh mát, bo tròn thân thiện cho ca bán hàng dài',
    description:
      'Tông Trắng Ngà Xanh (#F4F9F5), Xanh Matcha đậm (#15803D) & Nâu Mật Ong đậm (#854D0E) kèm bộ biểu tượng khung tròn dịu mắt.',
    legacyConcept: 'tea',
    legacyThemeColor: 'emerald',
    primaryHslLight: '142 71% 29%',
    ringHslLight: '142 71% 29%',
    radiusCard: '16px',
    radiusButton: '9999px',
    iconRadius: '9999px',
    iconStrokeWidth: 2.2,
    iconContainerClass: 'rounded-full',
    shadowCard: '0 4px 14px rgba(20, 38, 27, 0.05)',
    light: {
      canvas: '#F4F9F5',
      card: '#FFFFFF',
      sidebarBg: '#FAFDFA',
      sidebarSoftBg: '#E7F5EC',
      sidebarActiveBg: '#166534',
      sidebarActiveText: '#FFFFFF',
      ink: '#14261B',
      inkMuted: '#42594B',
      primary: '#166534',
      primaryTextOnPrimary: '#FFFFFF',
      accent: '#854D0E',
      border: '#D5E6D9',
    },
    dark: {
      canvas: '#0C1711',
      card: '#132219',
      sidebarBg: '#101D15',
      sidebarSoftBg: '#163022',
      sidebarActiveBg: '#15803D',
      sidebarActiveText: '#FFFFFF',
      ink: '#F0F7F2',
      inkMuted: '#9BB5A4',
      primary: '#4ADE80',
      primaryTextOnPrimary: '#0C1711',
      accent: '#FACC15',
      border: '#21382A',
    },
  },
};

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

/**
 * Migration tự động từ localStorage cũ (`designConcept` / `themeColor`) sang `ThemeId`.
 */
export function resolveThemeIdFromLegacy(raw: {
  themeId?: unknown;
  designConcept?: unknown;
  themeColor?: unknown;
} | null | undefined): ThemeId {
  if (!raw || typeof raw !== 'object') return DEFAULT_THEME_ID;
  if (isValidThemeId(raw.themeId)) return raw.themeId;

  if (raw.designConcept === 'slate') return 'slate-erp';
  if (raw.themeColor === 'indigo' || raw.themeColor === 'blue') return 'slate-erp';
  if (raw.themeColor === 'emerald') return 'matcha-zen';

  return DEFAULT_THEME_ID;
}

/**
 * Inline bootstrap script gắn vào `<head>` của `src/app/layout.tsx` để áp dụng
 * `data-h2-theme-id`, `.dark`, và `data-elderly-mode` TRƯỚC KHI VẼ (chống FOUC 100%).
 */
export function getThemeBootstrapScript(): string {
  return `(function(){try{var raw=localStorage.getItem('h2_appearance_settings_v1');if(!raw){document.documentElement.setAttribute('data-h2-theme-id','oolong-craft');return;}var s=JSON.parse(raw);var id=s&&s.themeId;if(id!=='oolong-craft'&&id!=='slate-erp'&&id!=='matcha-zen'){if(s&&(s.designConcept==='slate'||s.themeColor==='indigo'||s.themeColor==='blue')){id='slate-erp';}else if(s&&s.themeColor==='emerald'){id='matcha-zen';}else{id='oolong-craft';}}var r=document.documentElement;r.setAttribute('data-h2-theme-id',id);var mode=s&&s.colorMode;var isDark=mode==='dark'||(mode==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(isDark){r.classList.add('dark');}else{r.classList.remove('dark');}if(s&&s.elderlyMode){r.classList.add('h2-elderly-mode');r.setAttribute('data-elderly-mode','true');r.style.fontSize='18px';}}catch(e){}})();`;
}

/**
 * Tính tỷ lệ tương phản WCAG 2.1 giữa 2 mã màu hex (#RRGGBB).
 */
export function calculateContrastRatio(hexA: string, hexB: string): number {
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const relativeLuminance = (hex: string) => {
    const clean = hex.replace('#', '').trim();
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  };

  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}
