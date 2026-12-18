import type { CartItem } from '../types/pos';

export function resolveStaffDisplayName(user: Record<string, unknown> | null | undefined): string {
  if (!user || typeof user !== 'object') return 'Thu ngân';
  const fullName = String(user['Họ và Tên'] || user.fullName || user.name || '').trim();
  const username = String(user.username || '').trim();
  const email = String(user.email || user.Email || '').trim();
  return fullName || username || email || 'Thu ngân';
}

export function formatToVietnameseDateTime(date: Date): string {
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  const hour = date.getHours().toString().padStart(2, '0');
  const minute = date.getMinutes().toString().padStart(2, '0');
  const second = date.getSeconds().toString().padStart(2, '0');

  return `${day}/${month}/${year} ${hour}:${minute}:${second}`;
}

export function getDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let id = window.localStorage.getItem('pos_device_id');
    if (!id) {
      id = 'dev_' + Math.random().toString(36).slice(2, 10);
      window.localStorage.setItem('pos_device_id', id);
    }
    return id;
  } catch {
    return 'dev_unknown';
  }
}

export function isMatchingTable(tableA?: string | null, tableB?: string | null): boolean {
  if (!tableA || !tableB) return false;
  if (tableA === tableB) return true;
  const normA = String(tableA).trim().toLowerCase();
  const normB = String(tableB).trim().toLowerCase();
  if (normA === normB) return true;
  const numA = normA.replace(/\D/g, '');
  const numB = normB.replace(/\D/g, '');
  return Boolean(numA && numB && numA === numB);
}

interface RemovableItemInput {
  id?: string;
  productId?: string;
  name?: string;
  productName?: string;
  quantity?: number | string;
}

export function subtractItemsFromCart(
  currentCart: CartItem[],
  itemsToRemove: RemovableItemInput[]
): CartItem[] {
  if (!Array.isArray(currentCart) || currentCart.length === 0) return [];
  if (!Array.isArray(itemsToRemove) || itemsToRemove.length === 0) return [...currentCart];

  let remaining = [...currentCart];
  for (const toRemove of itemsToRemove) {
    const removeId = toRemove.productId || toRemove.id;
    const removeName = toRemove.productName || toRemove.name;
    let qtyToRemove = Number(toRemove.quantity || 1);

    remaining = remaining
      .map((item) => {
        if (qtyToRemove <= 0) return item;
        const itemExt = item as CartItem & { productId?: string; productName?: string };
        const isMatch =
          (removeId && (item.id === removeId || itemExt.productId === removeId)) ||
          (removeName && (item.name === removeName || itemExt.productName === removeName));
        if (isMatch) {
          const itemQty = Number(item.quantity || 1);
          const take = Math.min(itemQty, qtyToRemove);
          qtyToRemove -= take;
          const newQty = itemQty - take;
          return newQty > 0 ? { ...item, quantity: newQty } : null;
        }
        return item;
      })
      .filter(Boolean) as CartItem[];
  }
  return remaining;
}

export function toComparableCartSignature(
  items: Array<{ id?: string; quantity?: number; note?: string }>
): string {
  return JSON.stringify(
    items.map((i) => [String(i.id || ''), Number(i.quantity || 1), String(i.note || '')])
  );
}
