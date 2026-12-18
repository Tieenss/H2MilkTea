'use client';

import type { SystemFeatureKey } from '@/lib/settings/featureFlags';

export interface AppNotification {
  id: string | number;
  title: string;
  message: string;
  time: string;
  createdAt: string;
  type: 'warning' | 'success' | 'info' | 'error';
  unread: boolean;
  route: string;
  actionLabel?: string;
  category?: 'inventory' | 'order' | 'kitchen' | 'system';
}

const STORAGE_KEY = 'h2_notifications_data';

// Đợt 3 (3.8): Bỏ toàn bộ 5 thông báo mẫu giả hardcode (Bàn 3, 3 đơn quá 15p, Google Drive...)
// Danh sách thông báo chỉ ghi nhận sự kiện & cảnh báo thật từ DB / Realtime.
export const INITIAL_NOTIFICATIONS: AppNotification[] = [];

export function getStoredNotifications(): AppNotification[] {
  if (typeof window === 'undefined') return INITIAL_NOTIFICATIONS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_NOTIFICATIONS));
      return INITIAL_NOTIFICATIONS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_NOTIFICATIONS;
  } catch {
    return INITIAL_NOTIFICATIONS;
  }
}

export function saveNotifications(notifications: AppNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notifications));
    window.dispatchEvent(new CustomEvent('h2_notifications_updated', { detail: notifications }));
  } catch (err) {
    console.error('Failed to save notifications', err);
  }
}

export function markAsRead(id: string | number): AppNotification[] {
  const current = getStoredNotifications();
  const updated = current.map((item) =>
    item.id === id ? { ...item, unread: false } : item
  );
  saveNotifications(updated);
  return updated;
}

export function markAllAsRead(): AppNotification[] {
  const current = getStoredNotifications();
  const updated = current.map((item) => ({ ...item, unread: false }));
  saveNotifications(updated);
  return updated;
}

export function clearAllNotifications(): AppNotification[] {
  saveNotifications([]);
  return [];
}

export function resetDefaultNotifications(): AppNotification[] {
  saveNotifications(INITIAL_NOTIFICATIONS);
  return INITIAL_NOTIFICATIONS;
}

export function getUnreadCount(notifications: AppNotification[]): number {
  return notifications.filter((n) => n.unread).length;
}

/**
 * Phát âm báo "Tinh tinh" (2 nốt chuông cao) bằng Web Audio API
 */
export function playDesktopChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as Window & { webkitAudioContext?: typeof AudioContext };
    const AudioCtx = window.AudioContext || win.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1174.66]; // A5 -> D6 ("tinh - tinh")
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.18, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
    });
  } catch {
    // Trình duyệt chặn autoplay audio nếu chưa tương tác
  }
}

export function getDesktopNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestDesktopNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    playDesktopChime();
    sendDesktopNotification(
      'H2MilkTea — Đã bật thông báo máy tính',
      'Hệ thống sẽ gửi thông báo kèm chuông báo tới máy tính ngay cả khi bạn thu nhỏ trình duyệt.',
      '/notifications'
    );
  }
  return result;
}

/**
 * Gửi thông báo gốc tới máy tính (OS Notification) kèm chuông "tinh tinh"
 * Chỉ hoạt động khi thiết bị đang có tài khoản đăng nhập hợp lệ và đã cấp quyền Notification.
 */
export function sendDesktopNotification(title: string, body: string, route = '/notifications'): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  try {
    // Kiểm tra điều kiện: đang đăng nhập trên thiết bị này
    const hasUser = Boolean(localStorage.getItem('userData') || document.cookie.includes('authToken='));
    if (!hasUser) return;

    playDesktopChime();

    if (Notification.permission === 'granted') {
      const n = new Notification(title, {
        body,
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        tag: `h2-desktop-${Date.now()}`,
        silent: false,
      });
      n.onclick = () => {
        window.focus();
        if (route) window.location.href = route;
        n.close();
      };
    }
  } catch {
    // Bỏ qua nếu trình duyệt không hỗ trợ
  }
}

export function pushAppNotification(item: Omit<AppNotification, 'id' | 'createdAt' | 'time' | 'unread'> & { id?: string }): AppNotification[] {
  const newItem: AppNotification = {
    id: item.id || `notif-${Date.now()}`,
    title: item.title,
    message: item.message,
    time: 'Vừa xong',
    createdAt: new Date().toISOString(),
    type: item.type,
    unread: true,
    route: item.route,
    actionLabel: item.actionLabel,
    category: item.category,
  };
  const next = [newItem, ...getStoredNotifications()];
  saveNotifications(next);
  sendDesktopNotification(newItem.title, newItem.message, newItem.route);
  return next;
}

export const BUSINESS_PROFILE_STORAGE_KEY = 'h2_business_tenant_profile';
export const BUSINESS_PROFILE_NOTIF_ID = 'notif-business-profile-required';

export function isBusinessProfileComplete(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(BUSINESS_PROFILE_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(
      String(parsed?.businessName || '').trim() &&
      String(parsed?.brandName || '').trim() &&
      String(parsed?.taxCode || '').trim() &&
      String(parsed?.legalRepresentative || '').trim()
    );
  } catch {
    return false;
  }
}

export function ensureBusinessProfileNotification(): void {
  if (typeof window === 'undefined') return;
  if (isBusinessProfileComplete()) return;
  const current = getStoredNotifications();
  const alreadyExists = current.some((n) => n.id === BUSINESS_PROFILE_NOTIF_ID && n.unread);
  if (alreadyExists) return;

  const warningNotif: AppNotification = {
    id: BUSINESS_PROFILE_NOTIF_ID,
    title: 'Cảnh báo: Chưa điền Hồ sơ Doanh nghiệp',
    message: 'Tài khoản của bạn đang để trống thông tin Hồ sơ Doanh nghiệp & Mã số thuế. Vui lòng cập nhật đầy đủ để định danh CSDL và xuất hóa đơn.',
    time: 'Vừa xong',
    createdAt: new Date().toISOString(),
    type: 'warning',
    unread: true,
    route: '/profile',
    actionLabel: 'Điền Hồ sơ Doanh nghiệp',
    category: 'system',
  };

  const filtered = current.filter((n) => n.id !== BUSINESS_PROFILE_NOTIF_ID);
  saveNotifications([warningNotif, ...filtered]);
}

export function resolveBusinessProfileNotification(): void {
  if (typeof window === 'undefined') return;
  const current = getStoredNotifications();
  const hasNotif = current.some((n) => n.id === BUSINESS_PROFILE_NOTIF_ID);
  if (!hasNotif) return;
  const updated = current.map((n) =>
    n.id === BUSINESS_PROFILE_NOTIF_ID ? { ...n, unread: false } : n
  );
  saveNotifications(updated);
}

const INVENTORY_BOM_PATTERN = /\b(bom|định mức|nguyên liệu|tồn kho|nhập\/xuất kho|kiểm kê)\b/i;
const QR_ORDER_PATTERN = /\b(đơn qr|quét qr|mã qr)\b/i;

/**
 * Lọc danh sách thông báo theo cấu hình Feature Flags hiện tại.
 * Ẩn toàn bộ cảnh báo BOM/Kho khi `module_bom_recipe` hoặc `module_inventory` đang tắt,
 * và ẩn thông báo đơn QR khi `module_qr_order` đang tắt.
 */
export function filterNotificationsByFeatures(
  notifications: AppNotification[],
  isFeatureEnabled: (key: SystemFeatureKey) => boolean
): AppNotification[] {
  const isInventoryEnabled = isFeatureEnabled('module_inventory');
  const isBomEnabled = isInventoryEnabled && isFeatureEnabled('module_bom_recipe');
  const isQrEnabled = isFeatureEnabled('module_qr_order');
  const isKitchenEnabled = isFeatureEnabled('pos_kitchen_print');

  return notifications.filter((n) => {
    const route = String(n.route || '').trim();
    const title = String(n.title || '');
    const message = String(n.message || '');
    const category = String(n.category || '').toLowerCase();

    if (!isInventoryEnabled || !isBomEnabled) {
      if (category === 'inventory') return false;
      if (
        route.startsWith('/menu/cauhinhnguyenlieu') ||
        route.startsWith('/menu/nguyenlieu') ||
        route.startsWith('/inventory')
      ) {
        return false;
      }
      if (INVENTORY_BOM_PATTERN.test(title) || INVENTORY_BOM_PATTERN.test(message)) {
        return false;
      }
    }

    if (!isQrEnabled) {
      if (route.startsWith('/order') || QR_ORDER_PATTERN.test(title) || QR_ORDER_PATTERN.test(message)) {
        return false;
      }
    }

    if (!isKitchenEnabled && (category === 'kitchen' || route.startsWith('/kitchen'))) {
      return false;
    }

    return true;
  });
}
