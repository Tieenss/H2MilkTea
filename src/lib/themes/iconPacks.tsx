import type React from 'react';
import {
  // Oolong Craft (F&B Craft)
  Store,
  CupSoda,
  Flame,
  Armchair,
  ScrollText,
  Coffee,
  Boxes,
  HeartHandshake,
  UserRoundCheck,
  TrendingUp,
  Sparkles,
  Palette,
  HardDriveDownload,
  Printer,
  BadgeCheck,
  BellRing,
  // Slate ERP (Technical Enterprise)
  LayoutDashboard,
  Monitor,
  ChefHat,
  Grid2x2,
  Receipt,
  LayoutGrid,
  Warehouse,
  Users,
  ShieldCheck,
  BarChart3,
  Bot,
  SlidersHorizontal,
  DatabaseBackup,
  FileSpreadsheet,
  Building2,
  Bell,
  // Matcha Zen (Soft Rounded)
  Compass,
  ShoppingBag,
  UtensilsCrossed,
  MapPin,
  ClipboardList,
  Leaf,
  PackageCheck,
  Smile,
  ContactRound,
  PieChart,
  Wand2,
  Settings2,
  CloudUpload,
  Ticket,
  IdCard,
  BellDot,
} from 'lucide-react';
import type { ThemeId } from '@/lib/themes/registry';

export const FEATURE_ICON_KEYS = [
  'dashboard',
  'pos',
  'kitchen',
  'tables',
  'orders',
  'menu',
  'inventory',
  'customers',
  'staff',
  'reports',
  'ai_assistant',
  'settings',
  'backup',
  'receipt',
  'profile',
  'notifications',
] as const;

export type FeatureIconKey = (typeof FEATURE_ICON_KEYS)[number];

export type ThemeIconComponent = React.ElementType<{
  className?: string;
  strokeWidth?: number;
}>;

export const THEME_ICON_PACKS: Record<ThemeId, Record<FeatureIconKey, ThemeIconComponent>> = {
  'oolong-craft': {
    dashboard: Store,
    pos: CupSoda,
    kitchen: Flame,
    tables: Armchair,
    orders: ScrollText,
    menu: Coffee,
    inventory: Boxes,
    customers: HeartHandshake,
    staff: UserRoundCheck,
    reports: TrendingUp,
    ai_assistant: Sparkles,
    settings: Palette,
    backup: HardDriveDownload,
    receipt: Printer,
    profile: BadgeCheck,
    notifications: BellRing,
  },
  'slate-erp': {
    dashboard: LayoutDashboard,
    pos: Monitor,
    kitchen: ChefHat,
    tables: Grid2x2,
    orders: Receipt,
    menu: LayoutGrid,
    inventory: Warehouse,
    customers: Users,
    staff: ShieldCheck,
    reports: BarChart3,
    ai_assistant: Bot,
    settings: SlidersHorizontal,
    backup: DatabaseBackup,
    receipt: FileSpreadsheet,
    profile: Building2,
    notifications: Bell,
  },
  'matcha-zen': {
    dashboard: Compass,
    pos: ShoppingBag,
    kitchen: UtensilsCrossed,
    tables: MapPin,
    orders: ClipboardList,
    menu: Leaf,
    inventory: PackageCheck,
    customers: Smile,
    staff: ContactRound,
    reports: PieChart,
    ai_assistant: Wand2,
    settings: Settings2,
    backup: CloudUpload,
    receipt: Ticket,
    profile: IdCard,
    notifications: BellDot,
  },
};

/**
 * Ánh xạ tự động từ `href` hoặc `name` của mục điều hướng sang 1 trong 16 khóa biểu tượng chuẩn.
 */
export function resolveFeatureIconKey(href?: string, name?: string): FeatureIconKey {
  const path = (href || '').toLowerCase();
  const label = (name || '').toLowerCase();

  if (path === '/dashboard' || label === 'trang chủ') return 'dashboard';
  if (path.startsWith('/pos') || label.includes('pos')) return 'pos';
  if (path.startsWith('/kitchen') || label.includes('bếp') || label.includes('pha chế')) return 'kitchen';
  if (path.startsWith('/tables') || label === 'bàn' || label.includes('sơ đồ bàn')) return 'tables';
  if (path.startsWith('/orders') || label.includes('đơn hàng') || label.includes('hóa đơn')) return 'orders';
  if (path.startsWith('/menu') || label.includes('thực đơn') || label.includes('sản phẩm') || label.includes('nguyên liệu')) return 'menu';
  if (path.startsWith('/inventory') || path.startsWith('/manufacturing') || label.includes('kho')) return 'inventory';
  if (path.startsWith('/khachhang') || label.includes('khách hàng')) return 'customers';
  if (path.startsWith('/nhanvien') || label.includes('nhân viên') || label.includes('nhân sự')) return 'staff';
  if (path.startsWith('/reports') || path.startsWith('/analytics') || label.includes('báo cáo') || label.includes('thống kê') || label.includes('doanh thu')) return 'reports';
  if (path.startsWith('/settings/ai') || label.includes('trợ lý') || label.includes('ai')) return 'ai_assistant';
  if (path.startsWith('/settingdata') || label.includes('sao lưu') || label.includes('backup')) return 'backup';
  if (path.startsWith('/receipt') || label.includes('mẫu in') || label.includes('tem')) return 'receipt';
  if (path.startsWith('/profile') || label.includes('hồ sơ')) return 'profile';
  if (path.startsWith('/notifications') || label.includes('thông báo')) return 'notifications';
  return 'settings';
}
