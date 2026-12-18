
'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';

import type { Product, Table, CartItem, Category, POSState, ModalState } from '../types/pos';
import { useProducts } from './useProducts';
import { useTables } from './useTables';
import { useCart } from './useCart';
import { formatCurrency, generateId, formatDate } from '../utils/formatters';
import { printReceipt } from '../utils/receipt';
import authUtils from '@/utils/authUtils';
import { resolveCartConflict } from '@/lib/cart/mergeCart';
import { Customer } from '@/app/(dashboard)/khachhang/types/customer';
import { queueOfflineCheckout, initAutoOfflineSync } from '@/lib/offline/offlineSyncQueue';
import {
  applyOperationsToTableCarts,
  type PosAiOperation,
  type PosCommandResult,
} from '@/lib/pos/commandBus';

function playPosChimeSound() {
  try {
    const AudioContextClass = typeof window !== 'undefined' ? (window.AudioContext || (window as any).webkitAudioContext) : null;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;
    
    // Nốt 1 (880Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.frequency.setValueAtTime(880, now);
    gain1.gain.setValueAtTime(0.15, now);
    gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.3);

    // Nốt 2 (1320Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.frequency.setValueAtTime(1320, now + 0.12);
    gain2.gain.setValueAtTime(0.18, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.45);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.45);
  } catch {}
}

function playPaymentSuccessSound() {
  try {
    const AudioContextClass = typeof window !== 'undefined' ? (window.AudioContext || (window as any).webkitAudioContext) : null;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 (chord vui tươi tiền về)
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.2, startTime);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.35);
    });
  } catch {}
}
import { calculatePointsFromSpending } from '@/app/(dashboard)/khachhang/utils/customerFormatters';
import { useSharedCartDraft, type CartDraft } from './useSharedCartDraft';
import { useTablePresence } from '@/hooks/useTablePresence';
import { createClient } from '@/lib/supabase/client';
import { getVatSettings } from '@/lib/settings/vatSettings';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';
import { generateStandardInvoiceId } from '@/utils/invoiceId';

function resolveStaffDisplayName(user: any): string {
  if (!user || typeof user !== 'object') return 'Thu ngân';
  const fullName = String(user['Họ và Tên'] || user.fullName || user.name || '').trim();
  const username = String(user.username || '').trim();
  const email = String(user.email || user.Email || '').trim();
  return fullName || username || email || 'Thu ngân';
}

// Helper function to format date to Vietnamese format (DD/MM/YYYY HH:mm:ss)
const formatToVietnameseDateTime = (date: Date): string => {
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  const hour = date.getHours().toString().padStart(2, '0');
  const minute = date.getMinutes().toString().padStart(2, '0');
  const second = date.getSeconds().toString().padStart(2, '0');

  return `${day}/${month}/${year} ${hour}:${minute}:${second}`;
};

function getDeviceId(): string {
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

function isMatchingTable(tableA?: string | null, tableB?: string | null): boolean {
  if (!tableA || !tableB) return false;
  if (tableA === tableB) return true;
  const normA = String(tableA).trim().toLowerCase();
  const normB = String(tableB).trim().toLowerCase();
  if (normA === normB) return true;
  const numA = normA.replace(/\D/g, '');
  const numB = normB.replace(/\D/g, '');
  return Boolean(numA && numB && numA === numB);
}

function subtractItemsFromCart(currentCart: CartItem[], itemsToRemove: any[]): CartItem[] {
  if (!Array.isArray(currentCart) || currentCart.length === 0) return [];
  if (!Array.isArray(itemsToRemove) || itemsToRemove.length === 0) return [...currentCart];

  let remaining = [...currentCart];
  for (const toRemove of itemsToRemove) {
    const removeId = toRemove.productId || toRemove.id;
    const removeName = toRemove.productName || toRemove.name;
    let qtyToRemove = Number(toRemove.quantity || 1);

    remaining = remaining.map((item) => {
      if (qtyToRemove <= 0) return item;
      const isMatch = (removeId && (item.id === removeId || (item as any).productId === removeId)) ||
                      (removeName && (item.name === removeName || (item as any).productName === removeName));
      if (isMatch) {
        const itemQty = Number(item.quantity || 1);
        const take = Math.min(itemQty, qtyToRemove);
        qtyToRemove -= take;
        const newQty = itemQty - take;
        return newQty > 0 ? { ...item, quantity: newQty } : null;
      }
      return item;
    }).filter(Boolean) as CartItem[];
  }
  return remaining;
}

// Import customer types và utils
export const usePOS = () => {
  // Đọc động thông tin nhân viên từ phiên đăng nhập hiện tại (tránh dính tên Admin cũ khi đổi tài khoản)
  const [nhanvien, setNhanvien] = useState<string>(() => resolveStaffDisplayName(authUtils.getUserData()));
  const { isFeatureEnabled } = useFeatureFlags();
  const [vatSettings, setVatSettings] = useState(() => getVatSettings());
  const isVatFeatureEnabled = isFeatureEnabled('enableVat');
  const isBomFeatureEnabled =
    isFeatureEnabled('module_inventory') && isFeatureEnabled('module_bom_recipe');

  useEffect(() => {
    const syncAuthAndSettings = () => {
      setNhanvien(resolveStaffDisplayName(authUtils.getUserData()));
      setVatSettings(getVatSettings());
    };

    syncAuthAndSettings();

    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'userData' || e.key === 'h2_vat_settings') {
        syncAuthAndSettings();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', syncAuthAndSettings);
    window.addEventListener('h2_auth_changed', syncAuthAndSettings);
    window.addEventListener('h2_vat_settings_changed', syncAuthAndSettings);

    let subscription: { unsubscribe: () => void } | null = null;
    try {
      const supabase = createClient();
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        const storedUser = authUtils.getUserData();
        if (session?.user) {
          const sessionEmail = String(session.user.email || '').toLowerCase().trim();
          const sessionPrefix = sessionEmail.includes('@') ? sessionEmail.split('@')[0] : sessionEmail;
          const storedUsername = String(storedUser?.username || '').toLowerCase().trim();
          const storedEmail = String(storedUser?.Email || storedUser?.email || '').toLowerCase().trim();
          const isStoredMatching = Boolean(
            storedUser &&
              ((storedUsername && storedUsername === sessionPrefix) ||
                (storedEmail && storedEmail === sessionEmail))
          );

          if (isStoredMatching) {
            setNhanvien(resolveStaffDisplayName(storedUser));
          } else {
            setNhanvien(
              resolveStaffDisplayName({
                name: session.user.user_metadata?.name || session.user.user_metadata?.full_name,
                username: session.user.user_metadata?.username || sessionPrefix,
                email: session.user.email,
              })
            );
          }
        } else if (storedUser) {
          setNhanvien(resolveStaffDisplayName(storedUser));
        } else {
          setNhanvien('Thu ngân');
        }
      });
      subscription = data.subscription;
    } catch {
      // Bỏ qua nếu chưa khởi tạo Supabase client
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', syncAuthAndSettings);
      window.removeEventListener('h2_auth_changed', syncAuthAndSettings);
      window.removeEventListener('h2_vat_settings_changed', syncAuthAndSettings);
      subscription?.unsubscribe();
    };
  }, []);

  // Customer state & per-table customer map
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showTableQRModal, setShowTableQRModal] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const tableCustomersRef = useRef<Map<string, Customer | null>>(new Map());
  const globalChannelRef = useRef<any>(null);

  const broadcastTableStatus = useCallback((tblId: string, tblCart: CartItem[], tblVersion: number) => {
    try {
      void globalChannelRef.current?.send({
        type: 'broadcast',
        event: 'table_status_sync',
        payload: {
          tableId: tblId,
          cart: tblCart,
          version: tblVersion,
          deviceId: getDeviceId(),
        },
      });
    } catch {
      // Bỏ qua lỗi gửi broadcast
    }
  }, []);

  const broadcastTableCleared = useCallback((tblId: string) => {
    try {
      void globalChannelRef.current?.send({
        type: 'broadcast',
        event: 'table_cleared',
        payload: {
          tableId: tblId,
          deviceId: getDeviceId(),
        },
      });
    } catch {
      // Bỏ qua lỗi gửi broadcast
    }
  }, []);

  // Custom hooks
  const {
    products,
    filteredProducts,
    categories,
    searchTerm,
    categoryFilter,
    priceFilter,
    isLoading: productsLoading,
    setSearchTerm,
    setCategoryFilter,
    setPriceFilter,
    fetchProducts,
    resetFilters
  } = useProducts();

  const {
    tables,
    isLoading: tablesLoading,
    fetchTables,
    updateTableStatus,
    updateTableStatusInDB
  } = useTables();

  const {
    cart,
    activeOrders,
    selectedTableId,
    addToCart: addItemToCart,
    removeFromCart,
    adjustQuantity,
    clearCart: clearLocalCart,
    setCart,
    setActiveOrders,
    setSelectedTableId,
    updateCartItemNote,
    updateItemsPrintStatus,
    updateItemsKitchenStatus,
  } = useCart();

  const selectedTableName = selectedTableId
    ? tables.find(t => t.IDBAN === selectedTableId)?.['Tên bàn'] || 'Đang chọn bàn...'
    : 'Chưa chọn';

  const applyRemoteCart = useCallback((tableId: string, nextCart: CartItem[]) => {
    setActiveOrders((current) => {
      const next = new Map(current);
      if (nextCart.length === 0) next.delete(tableId);
      else next.set(tableId, nextCart);
      return next;
    });
  }, [setActiveOrders]);

  const handleRemoteCustomer = useCallback((tblId: string, cust: Customer | null) => {
    tableCustomersRef.current.set(tblId, cust);
    if (tblId === selectedTableId) {
      setSelectedCustomer(cust);
    }
  }, [selectedTableId]);

  const {
    status: sharedCartStatus,
    realtimeStatus,
    lastSyncAt,
    conflictData,
    resolveConflict,
    canCheckout,
    clearDraft: clearSharedCartDraft,
    cancelPendingAutosave,
    primeTableDraft,
    syncTableVersion,
  } = useSharedCartDraft({
    tableId: selectedTableId,
    cart,
    setCart,
    selectedCustomer,
    onRemoteCart: applyRemoteCart,
    onRemoteCustomer: handleRemoteCustomer,
    onBroadcastTableStatus: broadcastTableStatus,
    onBroadcastTableCleared: broadcastTableCleared,
  });

  // Realtime Presence: Theo dõi ai đang xem/chọn món ở từng bàn
  const { presenceByTable } = useTablePresence({
    role: 'pos',
    tableId: selectedTableId,
    actorName: nhanvien,
    itemCount: cart.length,
  });

  const clearCart = useCallback(() => {
    cancelPendingAutosave();
    clearLocalCart();
    if (selectedTableId) {
      tableCustomersRef.current.delete(selectedTableId);
      updateTableStatus(selectedTableId, 'Trống');
      setActiveOrders((prev) => {
        const next = new Map(prev);
        next.delete(selectedTableId);
        return next;
      });
    }
    setSelectedCustomer(null);
    void clearSharedCartDraft().catch((error) => {
      console.error('Không thể xóa giỏ hàng dùng chung:', error);
    });
  }, [cancelPendingAutosave, clearLocalCart, clearSharedCartDraft, selectedTableId, updateTableStatus, setActiveOrders]);

  // Lắng nghe sự kiện hủy đơn QR từ quầy POS để trừ món hoặc làm sạch giỏ hàng bàn lập tức
  useEffect(() => {
    const handleOrderCancelled = (e: any) => {
      const cancelledTableId = e.detail?.tableId;
      const cancelledItems = e.detail?.items || [];
      const cancelledOrderId = e.detail?.orderId;
      if (!cancelledTableId) return;

      // Cập nhật activeOrders cho bàn tương ứng
      setActiveOrders((prev) => {
        const next = new Map(prev);
        let targetKey = cancelledTableId;
        for (const k of next.keys()) {
          if (isMatchingTable(k, cancelledTableId)) {
            targetKey = k;
            break;
          }
        }
        const currentTableCart = next.get(targetKey) || [];
        const newTableCart = subtractItemsFromCart(currentTableCart, cancelledItems);
        if (newTableCart.length === 0) {
          next.delete(targetKey);
          updateTableStatus(targetKey, 'Trống');
          tableCustomersRef.current.delete(targetKey);
        } else {
          next.set(targetKey, newTableCart);
        }
        return next;
      });

      // Nếu quầy POS hiện tại đang mở bàn này: Trừ trực tiếp trong giỏ hàng hiển thị
      if (selectedTableId && isMatchingTable(selectedTableId, cancelledTableId)) {
        setCart((currentCart) => {
          const newCart = subtractItemsFromCart(currentCart, cancelledItems);
          if (newCart.length === 0) {
            clearLocalCart();
            cancelPendingAutosave();
            setActivePOSOrderIds([]);
            updateTableStatus(selectedTableId, 'Trống');
            tableCustomersRef.current.delete(selectedTableId);
            return [];
          }
          if (cancelledOrderId) {
            setActivePOSOrderIds((prev) => prev.filter((id) => id !== cancelledOrderId));
          }
          return newCart;
        });
      }
    };

    window.addEventListener('pos_order_cancelled', handleOrderCancelled);
    return () => {
      window.removeEventListener('pos_order_cancelled', handleOrderCancelled);
    };
  }, [selectedTableId, clearLocalCart, cancelPendingAutosave, setActiveOrders, updateTableStatus, setCart]);

  // Modal state
  const [modalState, setModalState] = useState<ModalState>({
    showTableModal: false,
    showCheckoutModal: false,
    showTransferModal: false,
    showNoteModal: false,
    showClearConfirmation: false,
    selectedItemForNote: null,
    noteInput: ''
  });

  // Loading state
  const [loadingText, setLoadingText] = useState('Đang tải dữ liệu...');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [activePOSOrderIds, setActivePOSOrderIds] = useState<string[]>([]);

  // Customer display reference
  const customerDisplayWindow = useRef<Window | null>(null);

  // Constants
  const CONFIG = {
    timeouts: {
      notification: 2000,
      barcodeBuffer: 100
    },
    customerDisplayUrl: 'customer-display.html'
  };

  // Loading states
  const isLoading = productsLoading || tablesLoading;

  const showNotification = useCallback((message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    if (type === 'success') {
      toast.success(message, {
        position: "bottom-left",
        duration: CONFIG.timeouts.notification,
      });
    } else if (type === 'error') {
      toast.error(message, {
        position: "bottom-left",
        duration: CONFIG.timeouts.notification,
      });
    } else if (type === 'warning' || type === 'info') {
      toast(message, {
        icon: type === 'info' ? 'ℹ️' : '⚠️',
        position: "bottom-left",
        duration: CONFIG.timeouts.notification,
        style: { background: '#fffbe6', color: '#ad8b00' }
      });
    }
  }, []);

  const showLoading = useCallback((message = 'Đang tải dữ liệu...') => {
    setLoadingText(message);
  }, []);

      // Khởi tạo trình lắng nghe tự động đồng bộ khi có kết nối Internet
  useEffect(() => {
    initAutoOfflineSync();
  }, []);

  // Nạp toàn bộ giỏ hàng nháp của tất cả các bàn ngay khi vào POS (Mục #18)
  const fetchAllCartDrafts = useCallback(async () => {
    if (!authUtils.isAuthenticated()) {
      return [];
    }
    try {
      const res = await fetch('/api/pos/cart-draft', { cache: 'no-store' });
      const result = await res.json();
      if (res.ok && result.success && Array.isArray(result.drafts)) {
        const validTableIds = new Set(tables.map(t => String(t.IDBAN || '')));
        const validTableNames = new Set(tables.map(t => String(t['Tên bàn'] || '')));

        setActiveOrders((current) => {
          // Khởi tạo Map sạch từ dữ liệu chuẩn của Server để loại bỏ triệt để các giỏ hàng rác/cũ từ localStorage
          const next = new Map<string, CartItem[]>();
          // Giữ lại giỏ hàng của bàn đang mở ở local nếu thu ngân đang chọn món
          if (selectedTableId && current.has(selectedTableId)) {
            const currentActiveCart = current.get(selectedTableId);
            if (Array.isArray(currentActiveCart) && currentActiveCart.length > 0) {
              next.set(selectedTableId, currentActiveCart);
            }
          }

          result.drafts.forEach((draft: CartDraft) => {
            const tableExists = validTableIds.size === 0 || validTableIds.has(draft.table_id) || validTableNames.has(draft.table_id);
            if (!tableExists) {
              // Bàn không còn tồn tại: Tự động dọn dẹp khỏi activeOrders và xóa nháp mồ côi trên Cloud
              next.delete(draft.table_id);
              fetch(`/api/pos/cart-draft?tableId=${encodeURIComponent(draft.table_id)}`, { method: 'DELETE' }).catch(() => {});
              return;
            }

            if (Array.isArray(draft.cart) && draft.cart.length > 0) {
              next.set(draft.table_id, draft.cart);
              updateTableStatus(draft.table_id, 'Đang sử dụng');
            } else {
              next.delete(draft.table_id);
            }
            if (draft.selected_customer) {
              tableCustomersRef.current.set(draft.table_id, draft.selected_customer);
            }
          });
          return next;
        });
        return result.drafts;
      }
      return [];
    } catch (err) {
      console.error('Lỗi tải toàn bộ giỏ hàng nháp các bàn:', err);
      return [];
    }
  }, [tables, selectedTableId, setActiveOrders, updateTableStatus]);

  // Tự động dọn dẹp đơn nháp mồ côi khỏi activeOrders mỗi khi danh sách bàn thay đổi
  useEffect(() => {
    if (!tables || tables.length === 0) return;
    const validTableIds = new Set(tables.map(t => String(t.IDBAN || '')));
    const validTableNames = new Set(tables.map(t => String(t['Tên bàn'] || '')));

    setActiveOrders((current) => {
      let changed = false;
      const next = new Map(current);
      for (const [tblKey] of next.entries()) {
        if (!validTableIds.has(tblKey) && !validTableNames.has(tblKey)) {
          next.delete(tblKey);
          changed = true;
          fetch(`/api/pos/cart-draft?tableId=${encodeURIComponent(tblKey)}`, { method: 'DELETE' }).catch(() => {});
        }
      }
      return changed ? next : current;
    });
  }, [tables, setActiveOrders]);

  // Lắng nghe Realtime toàn bảng pos_cart_drafts để cập nhật trạng thái mọi bàn tức thời
  useEffect(() => {
    let client: ReturnType<typeof createClient>;
    try {
      client = createClient();
    } catch {
      return;
    }

    let active = true;
    let channel: any = null;
    let serviceChannel: any = null;

    try {
      // Dọn dẹp an toàn channel cũ nếu có trước khi đăng ký
      const existingChannels = client.getChannels();
      for (const ch of existingChannels) {
        if (ch.topic === 'realtime:pos-all-cart-drafts-global' || ch.topic === 'pos-all-cart-drafts-global') {
          void client.removeChannel(ch);
        }
        if (ch.topic === 'realtime:staff-service-calls' || ch.topic === 'staff-service-calls') {
          void client.removeChannel(ch);
        }
      }

      channel = client
        .channel('pos-all-cart-drafts-global', {
          config: { broadcast: { self: false } },
        })
        .on('broadcast', { event: 'table_status_sync' }, (payload) => {
          if (!active) return;
          const data = payload.payload;
          if (!data || !data.tableId) return;
          const myDeviceId = getDeviceId();
          if (data.deviceId && data.deviceId === myDeviceId) return;

          setActiveOrders((current) => {
            const next = new Map(current);
            if (Array.isArray(data.cart) && data.cart.length > 0) {
              next.set(data.tableId, data.cart);
              updateTableStatus(data.tableId, 'Đang sử dụng');
            } else {
              next.delete(data.tableId);
              updateTableStatus(data.tableId, 'Trống');
            }
            return next;
          });

          if (Array.isArray(data.cart) && data.cart.length > 0) {
            playPosChimeSound();
          }
        })
        .on('broadcast', { event: 'table_cleared' }, (payload) => {
          if (!active) return;
          const tblId = payload.payload?.tableId;
          const myDeviceId = getDeviceId();
          if (tblId && payload.payload?.deviceId !== myDeviceId) {
            setActiveOrders((current) => {
              const next = new Map(current);
              next.delete(tblId);
              return next;
            });
            tableCustomersRef.current.delete(tblId);
            updateTableStatus(tblId, 'Trống');
          }
        })
        .on('broadcast', { event: 'sepay_payment_received' }, (payload) => {
          if (!active) return;
          const data = payload.payload;
          if (!data) return;

          playPaymentSuccessSound();

          const formattedAmount = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(data.amount || 0);
          toast.success(
            `💰 ĐÃ NHẬN ${formattedAmount} QUA SEPAY!\n` +
            `Ngân hàng: ${data.gateway || 'Ngân hàng'} • ${data.content || ''}`,
            {
              duration: 9000,
              icon: '💵',
              style: {
                background: '#ecfdf5',
                border: '1px solid #10b981',
                color: '#065f46',
                fontWeight: 600,
              }
            }
          );

          if (data.matchedTableId) {
            setActiveOrders((current) => {
              const next = new Map(current);
              next.delete(data.matchedTableId);
              return next;
            });
            tableCustomersRef.current.delete(data.matchedTableId);
            updateTableStatus(data.matchedTableId, 'Trống');

            if (selectedTableId === data.matchedTableId) {
              setCart([]);
              setShowCheckoutModal(false);
            }
          }

          // Làm mới dữ liệu hóa đơn và bàn
          syncData();
        })
        .subscribe();

      globalChannelRef.current = channel;

      // Lắng nghe Realtime yêu cầu Gọi phục vụ từ khách tại bàn
      serviceChannel = client
        .channel('staff-service-calls')
        .on('broadcast', { event: 'service-call' }, ({ payload }) => {
          if (!active) return;
          playPosChimeSound();
          toast(`🔔 ${payload.tableName || 'Bàn ' + payload.tableId} gọi phục vụ: ${payload.requestType}!`, {
            duration: 9000,
            icon: '🛎️',
            style: {
              background: '#fff7ed',
              color: '#c2410c',
              fontWeight: 'bold',
              border: '2px solid #f97316',
            },
          });
        })
        .subscribe();
    } catch (err) {
      console.error('Lỗi khởi tạo Realtime POS global:', err);
    }

    return () => {
      active = false;
      globalChannelRef.current = null;
      if (channel) void client.removeChannel(channel);
      if (serviceChannel) void client.removeChannel(serviceChannel);
    };
  }, [setActiveOrders, updateTableStatus]);

  const sendToKitchen = useCallback(async (orderData: {
    tableId: string;
    tableName: string;
    items: CartItem[];
    employee: string;
    notes?: string;
  }) => {
    if (!isFeatureEnabled('pos_kitchen_print')) {
      // Khi chức năng Bếp KDS đã tắt toàn hệ thống: bỏ qua việc đẩy đơn về bếp một cách an toàn
      return;
    }
    try {
      const idempotencyKey = crypto.randomUUID();
      const kitchenOrder = {
        source: 'POS_COUNTER',
        tableId: orderData.tableId,
        tableName: orderData.tableName,
        items: orderData.items.map(item => ({
          productId: item.id,
          productName: item.name,
          unitPrice: item.price,
          quantity: item.quantity,
          note: item.note,
          unit: item.unit
        })),
        employee: orderData.employee,
        note: orderData.notes,
        idempotencyKey,
      };

      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(kitchenOrder)
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Không lưu được đơn bếp.');
      setActivePOSOrderIds((current) => current.includes(result.orderId) ? current : [...current, result.orderId]);

      showNotification(`Đã gửi đơn ${String(result.orderId).slice(-6)} đến bếp!`);

      // Print kitchen receipt
      try {
        const { printReceiptWithSettings } = await import('../utils/receiptPrint');

        const kitchenReceiptData = {
          receiptNumber: result.orderId,
          date: new Date(),
          cashier: orderData.employee,
          customer: 'Đơn bếp',
          table: orderData.tableName,
          items: orderData.items.map(item => ({
            name: item.name,
            quantity: item.quantity,
            price: item.price,
            total: item.price * item.quantity,
            notes: item.note
          })),
          subtotal: 0,
          discount: 0,
          total: 0,
          paid: 0,
          change: 0,
          notes: orderData.notes
        };

        await printReceiptWithSettings(kitchenReceiptData, 'kitchen');
      } catch (printError) {
        console.error('Error printing kitchen receipt:', printError);
      }
    } catch (error: any) {
      console.error('Error sending to kitchen:', error);
      showNotification(error?.message || 'Lỗi gửi đơn hàng đến bếp!', 'error');
      throw error;
    }
  }, [showNotification, isFeatureEnabled]);

  const settleQrOrder = useCallback(async (order: {
    id: string;
    table_id: string;
    table_name?: string;
    items: Array<{ productId: string; productName: string; quantity: number; unitPrice: number; note?: string; size?: string; sugar?: string; ice?: string; unit?: string; image?: string }>;
  }) => {
    cancelPendingAutosave();
    const convertedIncomingItems: CartItem[] = order.items.map((item) => {
      const foundProduct = products.find(p => p.IDSP === item.productId || p['Tên sản phẩm'] === item.productName);
      const realImage = item.image || foundProduct?.['Hình ảnh'] || undefined;

      return {
        id: item.productId,
        name: item.productName,
        price: Number(item.unitPrice),
        quantity: Number(item.quantity),
        unit: item.unit || foundProduct?.['Đơn vị tính'] || 'Ly',
        image: realImage,
        note: [item.size && `Size ${item.size}`, item.sugar && `Đường ${item.sugar}`, item.ice && `Đá ${item.ice}`, item.note].filter(Boolean).join(' · '),
      };
    });

    // P0-BIZ-01: Gộp giỏ hàng đang có của bàn đó với món mới, không ghi đè mất món
    const currentTableCart = activeOrders.get(order.table_id) || (selectedTableId === order.table_id ? cart : []);
    const mergedCart = currentTableCart.length > 0
      ? resolveCartConflict(currentTableCart, convertedIncomingItems, 'merge_quantities')
      : convertedIncomingItems;

    const existingCustomer = tableCustomersRef.current.get(order.table_id) || null;
    primeTableDraft(order.table_id, mergedCart, undefined, existingCustomer);
    setSelectedTableId(order.table_id);
    setCart(mergedCart);
    setActiveOrders((prev) => new Map(prev).set(order.table_id, mergedCart));

    // Gom tất cả các orderId chưa thanh toán của bàn này
    try {
      const res = await fetch('/api/pos/orders?include_accepted=true', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success && Array.isArray(data.orders)) {
        const tableUnpaidIds = data.orders
          .filter((o: any) => o.table_id === order.table_id && o.payment_status === 'unpaid')
          .map((o: any) => o.id);
        const combinedIds = Array.from(new Set([...tableUnpaidIds, order.id, ...activePOSOrderIds]));
        setActivePOSOrderIds(combinedIds);
      } else {
        setActivePOSOrderIds((prev) => Array.from(new Set([...prev, order.id])));
      }
    } catch {
      setActivePOSOrderIds((prev) => Array.from(new Set([...prev, order.id])));
    }

    setSelectedCustomer(existingCustomer);
    setShowCheckoutModal(true);
  }, [setSelectedTableId, setCart, setActiveOrders, activeOrders, selectedTableId, cart, activePOSOrderIds, products, primeTableDraft, cancelPendingAutosave]);

  // Nhận đơn QR và nạp món vào giỏ hàng của bàn
  const acceptQrOrder = useCallback((order: {
    id: string;
    table_id: string;
    table_name?: string;
    items: Array<{ productId: string; productName: string; quantity: number; unitPrice: number; note?: string; size?: string; sugar?: string; ice?: string; unit?: string; image?: string }>;
  }, serverDraft?: { version?: number; cart?: CartItem[] } | null) => {
    cancelPendingAutosave();
    const convertedItems: CartItem[] = order.items.map((item) => {
      const foundProduct = products.find(p => p.IDSP === item.productId || p['Tên sản phẩm'] === item.productName);
      const realImage = item.image || foundProduct?.['Hình ảnh'] || undefined;

      return {
        id: item.productId,
        name: item.productName,
        price: Number(item.unitPrice),
        quantity: Number(item.quantity),
        unit: item.unit || foundProduct?.['Đơn vị tính'] || 'Ly',
        image: realImage,
        note: [item.size && `Size ${item.size}`, item.sugar && `Đường ${item.sugar}`, item.ice && `Đá ${item.ice}`, item.note].filter(Boolean).join(' · '),
      };
    });

    // P0-BIZ-01: Lấy giỏ hàng hiện có của bàn đó và gộp an toàn
    const existingCart = activeOrders.get(order.table_id) || (selectedTableId === order.table_id ? cart : []);
    const mergedCart = existingCart.length > 0
      ? resolveCartConflict(existingCart, convertedItems, 'merge_quantities')
      : convertedItems;

    const existingCustomer = tableCustomersRef.current.get(order.table_id) || null;
    const hasServerDraft = Boolean(serverDraft && typeof serverDraft.version === 'number');
    const serverCartItems = Array.isArray(serverDraft?.cart) ? serverDraft!.cart : [];

    // Kiểm tra xem server (/api/pos/orders/decision) đã gộp sẵn toàn bộ món khớp với local chưa
    const toComparableSig = (items: any[]) =>
      JSON.stringify(items.map((i) => [String(i.id || ''), Number(i.quantity || 1), String(i.note || '')]));
    const isServerAlreadySynced =
      hasServerDraft &&
      (existingCart.length === 0 || toComparableSig(serverCartItems) === toComparableSig(mergedCart));

    const targetCart = isServerAlreadySynced && serverCartItems.length > 0 ? serverCartItems : mergedCart;
    const initialVersion = hasServerDraft ? Number(serverDraft!.version) : 1;

    primeTableDraft(order.table_id, targetCart, initialVersion, existingCustomer);
    setSelectedTableId(order.table_id);
    setCart(targetCart);
    setSelectedCustomer(existingCustomer);
    setActiveOrders((prev) => new Map(prev).set(order.table_id, targetCart));

    // Chỉ gọi POST /api/pos/cart-draft khi cần đồng bộ thêm món cục bộ chưa có trên server,
    // và luôn cập nhật lại version thật từ server để tránh lệch version (HTTP 409)
    if (!isServerAlreadySynced) {
      void fetch('/api/pos/cart-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId: order.table_id,
          cart: mergedCart,
          selectedCustomer: existingCustomer,
        }),
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json();
          if (data?.success && data?.draft?.version) {
            syncTableVersion(order.table_id, data.draft.version);
          }
        })
        .catch((err) => console.warn('Lỗi lưu draft đơn QR:', err));
    }

    setActivePOSOrderIds((prev) => prev.includes(order.id) ? prev : [...prev, order.id]);
    updateTableStatus(order.table_id, 'Đang sử dụng');
    showNotification(`Đã nhận đơn và gộp các món vào ${order.table_name || 'bàn'}!`);
  }, [setSelectedTableId, setCart, setActiveOrders, activeOrders, selectedTableId, cart, products, updateTableStatus, showNotification, primeTableDraft, syncTableVersion, cancelPendingAutosave]);

  // Fetch customers
  const fetchCustomers = useCallback(async () => {
    try {
      const response = await authUtils.apiRequest('KHACHHANG', 'getall', {});
      const customerList = Array.isArray(response) ? response : [];
      const activeCustomers = customerList.filter(customer =>
        customer['Trạng thái'] === 'Hoạt động'
      );
      setCustomers(activeCustomers);
    } catch (error) {
      console.error('Error fetching customers:', error);
    }
  }, []);

  // Modal handlers
  const updateModalState = useCallback((updates: Partial<ModalState>) => {
    setModalState(prev => ({ ...prev, ...updates }));
  }, []);

  const setShowTableModal = useCallback((show: boolean) => {
    updateModalState({ showTableModal: show });
  }, [updateModalState]);

  const setShowCheckoutModal = useCallback((show: boolean) => {
    updateModalState({ showCheckoutModal: show });
  }, [updateModalState]);

  const setShowTransferModal = useCallback((show: boolean) => {
    updateModalState({ showTransferModal: show });
  }, [updateModalState]);

  const setShowNoteModal = useCallback((show: boolean) => {
    updateModalState({ showNoteModal: show });
  }, [updateModalState]);

  const setShowClearConfirmation = useCallback((show: boolean) => {
    updateModalState({ showClearConfirmation: show });
  }, [updateModalState]);

  const setSelectedItemForNote = useCallback((item: CartItem | null) => {
    updateModalState({ selectedItemForNote: item });
  }, [updateModalState]);

  const setNoteInput = useCallback((note: string) => {
    updateModalState({ noteInput: note });
  }, [updateModalState]);

  // Customer handlers (Mục #10: Đồng bộ khách hàng theo bàn)
  const handleSelectCustomer = useCallback((customer: Customer | null) => {
    setSelectedCustomer(customer);
    setShowCustomerModal(false);
    if (selectedTableId) {
      tableCustomersRef.current.set(selectedTableId, customer);
    }
    if (customer) {
      showNotification(`Đã chọn khách hàng: ${customer['Tên khách hàng']}`);
    } else {
      showNotification('Đã chọn khách lẻ');
    }
  }, [selectedTableId, showNotification]);

  const updateCustomerDisplay = useCallback((cartData = cart, tableInfo: Table | null = null) => {
    if (!customerDisplayWindow.current || customerDisplayWindow.current.closed) return;

    try {
      const total = cartData.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      const currentTable = tableInfo || tables.find(t => t.IDBAN === selectedTableId);
      const tableData = currentTable ? {
        id: currentTable.IDBAN,
        name: currentTable['Tên bàn'],
        capacity: currentTable['Sức chứa tối đa'],
        status: currentTable['Trạng thái']
      } : null;

      const vatRate = isVatFeatureEnabled
        ? ((vatSettings.enabled && vatSettings.ratePercent > 0 ? vatSettings.ratePercent : 10) / 100)
        : 0;
      const displayVat = total * vatRate;

      customerDisplayWindow.current.postMessage({
        type: 'updateCart',
        cart: cartData,
        totals: {
          subtotal: total,
          vat: displayVat,
          discount: 0,
          total: total + displayVat
        },
        tableInfo: tableData,
        customer: selectedCustomer
      }, window.location.origin);
    } catch (error) {
      console.error('Lỗi khi cập nhật màn hình phụ:', error);
    }
  }, [cart, tables, selectedTableId, selectedCustomer, isVatFeatureEnabled, vatSettings]);

  // Cart operations
  const addToCart = useCallback((
    productId: string,
    options?: {
      size?: string;
      sugar?: string;
      ice?: string;
      toppings?: string[];
      note?: string;
      quantity?: number;
      toppingPrice?: number;
      priceAdjust?: number;
    }
  ) => {
    if (!selectedTableId) {
      showNotification('Vui lòng chọn bàn trước khi gọi món!', 'error');
      setShowTableModal(true);
      return;
    }

    const product = products.find(p => p.IDSP === productId);
    if (!product) {
      showNotification('Không tìm thấy sản phẩm!', 'error');
      return;
    }

    addItemToCart(product, options);
    updateCustomerDisplay();
  }, [selectedTableId, products, addItemToCart, showNotification, setShowTableModal, updateCustomerDisplay]);

  // Atomic AI Order Operations: chuyển bàn + thêm/bớt nhiều món trong 1 lần cập nhật nhất quán
  const applyAiOrderOperations = useCallback((operations: PosAiOperation[]): PosCommandResult => {
    const applied = applyOperationsToTableCarts({
      currentTableId: selectedTableId,
      currentCart: cart,
      activeOrders,
      products,
      tables,
      operations,
    });

    if (!applied.ok) {
      showNotification(applied.message, 'error');
      return {
        ok: false,
        code: applied.code,
        message: applied.message,
      };
    }

    if (selectedTableId && applied.nextTableId !== selectedTableId) {
      tableCustomersRef.current.set(selectedTableId, selectedCustomer);
    }

    setActiveOrders(applied.nextActiveOrders);
    setCart(applied.nextCart);
    if (applied.nextTableId && applied.nextTableId !== selectedTableId) {
      setSelectedTableId(applied.nextTableId);
      const existingCustomer = tableCustomersRef.current.get(applied.nextTableId) || null;
      setSelectedCustomer(existingCustomer);
      setShowTableModal(false);
    }

    const nextTableObj = tables.find(t => t.IDBAN === applied.nextTableId);
    if (
      nextTableObj &&
      nextTableObj['Tên bàn'] !== 'Khách mua về' &&
      applied.nextCart.length > 0 &&
      nextTableObj['Trạng thái sử dụng'] !== 'Đang sử dụng'
    ) {
      updateTableStatus(nextTableObj.IDBAN, 'Đang sử dụng');
    }

    updateCustomerDisplay(applied.nextCart, nextTableObj);

    return {
      ok: true,
      code: 'OK',
      message: applied.message,
      appliedCount: applied.appliedCount,
      targetTableName: applied.nextTableName,
      currentItemCount: applied.nextCart.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0),
    };
  }, [
    selectedTableId,
    cart,
    activeOrders,
    products,
    tables,
    selectedCustomer,
    setActiveOrders,
    setCart,
    setSelectedTableId,
    setShowTableModal,
    updateTableStatus,
    updateCustomerDisplay,
    showNotification,
  ]);

  // Table operations
  const selectTable = useCallback((tableId: string) => {
    const table = tables.find(t => t.IDBAN === tableId);
    if (!table) return;

    // Save current cart & customer if exists
    if (selectedTableId) {
      const newActiveOrders = new Map(activeOrders);
      if (cart.length > 0) {
        newActiveOrders.set(selectedTableId, [...cart]);
      } else {
        newActiveOrders.delete(selectedTableId);
      }
      setActiveOrders(newActiveOrders);
      tableCustomersRef.current.set(selectedTableId, selectedCustomer);
    }

    // Load cart for this table
    const tableCart = activeOrders.get(tableId) || [];
    setCart(tableCart);

    // Update selected table
    setSelectedTableId(tableId);

    // Khôi phục khách hàng đã chọn của bàn này (Mục #10)
    const existingCustomer = tableCustomersRef.current.get(tableId) || null;
    setSelectedCustomer(existingCustomer);

    // Update table status if needed (chỉ cập nhật Đang sử dụng nếu bàn thực sự có món)
    if (table['Tên bàn'] !== 'Khách mua về' && tableCart.length > 0 && table['Trạng thái sử dụng'] !== 'Đang sử dụng') {
      updateTableStatus(tableId, 'Đang sử dụng');
    }

    // Update customer display
    updateCustomerDisplay(tableCart, table);

    showNotification(`Đã chuyển sang ${table['Tên bàn']}`);
    setShowTableModal(false);
  }, [tables, selectedTableId, cart, activeOrders, selectedCustomer, setActiveOrders, setSelectedTableId, setCart, updateTableStatus, updateCustomerDisplay, showNotification, setShowTableModal]);

  // Transfer table
  const transferTable = useCallback(async (targetTableId: string) => {
    try {
      showLoading('Đang chuyển bàn...');
      cancelPendingAutosave();

      const sourceTableId = selectedTableId;
      if (!sourceTableId || !targetTableId) {
        throw new Error('Vui lòng chọn bàn nguồn và bàn đích hợp lệ!');
      }

      const sourceTable = tables.find(t => t.IDBAN === sourceTableId);
      const targetTable = tables.find(t => t.IDBAN === targetTableId);

      const res = await fetch('/api/pos/transfer-table', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceTableId,
          targetTableId,
        }),
      });

      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || 'Có lỗi xảy ra khi chuyển bàn trên máy chủ!');
      }

      // P1-BIZ-02: Sử dụng giỏ hàng đã gộp từ server để cập nhật bàn đích
      const finalTargetCart = Array.isArray(result.mergedCart) && result.mergedCart.length > 0
        ? result.mergedCart
        : (Array.isArray(result.draft?.cart) && result.draft.cart.length > 0 ? result.draft.cart : [...cart]);

      // Prime trước dữ liệu bàn đích vào useSharedCartDraft để ngăn fetchDraft tải đè dữ liệu rác/cũ khi đổi selectedTableId
      primeTableDraft(targetTableId, finalTargetCart, result.draft?.version || 1);

      const newActiveOrders = new Map(activeOrders);
      newActiveOrders.set(targetTableId, finalTargetCart);
      newActiveOrders.delete(sourceTableId);
      setActiveOrders(newActiveOrders);
      setCart(finalTargetCart);

      const currentCust = tableCustomersRef.current.get(sourceTableId) || selectedCustomer;
      tableCustomersRef.current.set(targetTableId, currentCust);
      tableCustomersRef.current.delete(sourceTableId);

      // Cập nhật trạng thái hiển thị bàn
      if (sourceTable && sourceTable['Tên bàn'] !== 'Khách mua về') {
        updateTableStatus(sourceTableId, 'Trống');
      }
      if (targetTable && targetTable['Tên bàn'] !== 'Khách mua về') {
        updateTableStatus(targetTableId, 'Đang sử dụng');
      }

      // Update selected table
      setSelectedTableId(targetTableId);

      // Phát broadcast cho các thiết bị khác biết bàn nguồn đã trống và bàn đích đã nhận đơn
      broadcastTableCleared(sourceTableId);
      broadcastTableStatus(targetTableId, finalTargetCart, result.draft?.version || 1);

      // Update customer display
      updateCustomerDisplay(finalTargetCart, targetTable);

      showNotification(`Đã chuyển từ ${sourceTable?.['Tên bàn']} sang ${targetTable?.['Tên bàn']}`);
      setShowTransferModal(false);

    } catch (error: any) {
      console.error('Lỗi chuyển bàn:', error);
      showNotification(error.message || 'Có lỗi xảy ra khi chuyển bàn!', 'error');
    }
  }, [selectedTableId, tables, cart, activeOrders, selectedCustomer, setActiveOrders, setCart, setSelectedTableId, updateTableStatus, cancelPendingAutosave, primeTableDraft, broadcastTableCleared, broadcastTableStatus, updateCustomerDisplay, showNotification, setShowTransferModal, showLoading]);

  // Payment operations with customer integration
  const saveInvoice = useCallback(async (invoice: any, details: any[]) => {
    try {
      const invoiceResult = await authUtils.addHoaDon(invoice);
      if (Array.isArray(invoiceResult) || !invoiceResult.success) {
        const msg = !Array.isArray(invoiceResult) ? invoiceResult.message : 'Unknown error';
        throw new Error('Không thể lưu hóa đơn: ' + (msg || 'Unknown error'));
      }

      const detailPromises = details.map(async (detail, index) => {
        try {
          const detailResult = await authUtils.addHoaDonDetail(detail);
          if (Array.isArray(detailResult) || !detailResult.success) {
            const msg = !Array.isArray(detailResult) ? detailResult.message : 'Unknown error';
            throw new Error(`Lỗi lưu chi tiết ${index + 1}: ${msg || 'Unknown error'}`);
          }
          return detailResult;
        } catch (error) {
          console.error(`Error saving detail ${index}:`, error);
          throw error;
        }
      });

      await Promise.all(detailPromises);
      return { success: true };
    } catch (error) {
      console.error('Lỗi lưu hóa đơn:', error);
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`Lỗi lưu dữ liệu: ${msg}`);
    }
  }, []);

  // Đợt 2 (2.7): Đã gỡ cập nhật KHACHHANG rời rạc phía client — điểm tích lũy, hạng thẻ và công nợ
  // được xử lý nguyên tử trong 1 transaction DB tại RPC pos_pay_order (/api/pos/checkout).
  const notifyCustomerUpdateFromServer = useCallback((customerUpdate: any, customerName: string, debtAmount: number = 0) => {
    if (!customerUpdate) return;
    if (customerUpdate.tier_upgraded && customerUpdate.new_tier) {
      showNotification(`Khách hàng ${customerName} đã được nâng cấp lên ${customerUpdate.new_tier}!`, 'success');
    }
    if (debtAmount > 0) {
      showNotification(
        `Đã ghi nợ ${new Intl.NumberFormat('vi-VN').format(debtAmount)}đ cho khách ${customerName}. Tổng nợ: ${new Intl.NumberFormat('vi-VN').format(Number(customerUpdate.new_debt) || debtAmount)}đ`,
        'success'
      );
    } else if (Number(customerUpdate.points_added) > 0) {
      showNotification(`Khách hàng được tích lũy thêm ${customerUpdate.points_added} điểm!`);
    }
  }, [showNotification]);

  // Process payment
  const processPayment = useCallback(async (paymentData: any) => {
    try {
      setIsProcessingPayment(true);
      showLoading('Đang xử lý thanh toán...');
      cancelPendingAutosave();

      const freshUserData = authUtils.getUserData();
      const freshName = freshUserData ? resolveStaffDisplayName(freshUserData) : '';
      const activeCashier =
        freshUserData?.['Họ và Tên'] || freshUserData?.fullName || freshUserData?.name
          ? freshName
          : nhanvien && nhanvien !== 'Thu ngân'
            ? nhanvien
            : freshName || 'Thu ngân';
      if (activeCashier !== nhanvien) {
        setNhanvien(activeCashier);
      }

      const activeVatRate = isVatFeatureEnabled
        ? ((vatSettings.enabled && vatSettings.ratePercent > 0 ? vatSettings.ratePercent : 10) / 100)
        : 0;
      const computedSubtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      const resolvedSubtotal = Number(paymentData.subtotal ?? computedSubtotal) || 0;
      const resolvedVat = Number(paymentData.vat ?? (resolvedSubtotal * activeVatRate)) || 0;

      let computedCustomerDiscount = 0;
      if (selectedCustomer) {
        const customerType = selectedCustomer['Loại khách hàng'];
        if (customerType === 'Khách kim cương') computedCustomerDiscount = resolvedSubtotal * 0.2;
        else if (customerType === 'Khách VIP') computedCustomerDiscount = resolvedSubtotal * 0.1;
      }
      const resolvedCustomerDiscount = Number(paymentData.customerDiscount ?? computedCustomerDiscount) || 0;
      const extraDiscount = Math.max(0, Number(paymentData.discount) || 0);
      const totalDiscount = Math.min(
        resolvedSubtotal + resolvedVat,
        Number(paymentData.totalDiscount ?? (resolvedCustomerDiscount + extraDiscount)) || 0
      );
      const resolvedTotal = Math.max(0, Number(paymentData.total ?? (resolvedSubtotal + resolvedVat - totalDiscount)) || 0);

      const invoiceId = paymentData.id || generateStandardInvoiceId();
      const payType = paymentData.paymentType || paymentData.paymentMethod || 'Tiền mặt';
      const isDebt = payType === 'Ghi nợ' || (paymentData.debtAmount && paymentData.debtAmount > 0);
      const paidAmount = isDebt ? (Number(paymentData.paidAmount) || 0) : (Number(paymentData.paidAmount) || resolvedTotal);
      const debtAmount = isDebt ? Math.max(0, resolvedTotal - paidAmount) : 0;
      const resolvedChange = isDebt ? 0 : Math.max(0, Number(paymentData.change ?? (paidAmount - resolvedTotal)) || 0);
      const invoiceStatus = isDebt ? (debtAmount >= resolvedTotal ? 'Ghi nợ' : 'Nợ một phần') : 'Đã thanh toán';

      const invoice = {
        IDHD: invoiceId,
        IDHOADON: invoiceId,
        'Thời gian': formatToVietnameseDateTime(new Date()),
        'Tổng số lượng': cart.reduce((sum, item) => sum + item.quantity, 0),
        'Tổng tiền': resolvedSubtotal,
        'VAT': resolvedVat,
        'Giảm giá': totalDiscount,
        'Ghi chú': paymentData.note || '',
        'Mã bàn': selectedTableId || 'Khách mua về',
        'Thu ngân': activeCashier,
        'Nhân viên': activeCashier,
        'Trạng thái': invoiceStatus,
        'Hình thức thanh toán': payType,
        'Loại thanh toán': payType,
        'Mã khách hàng': selectedCustomer ? (selectedCustomer.IDKHACHHANG || selectedCustomer.IDKH || '') : '',
        'Tên khách hàng': selectedCustomer ? selectedCustomer['Tên khách hàng'] : 'Khách lẻ',
        'Số điện thoại': selectedCustomer ? selectedCustomer['Số điện thoại'] : '',
        'Ưu đãi': totalDiscount,
        'Tiền khách đưa': paidAmount,
        'Khách trả': paidAmount,
        'Tiền thối': resolvedChange,
        'Tiền thừa': resolvedChange,
        'Tiền nợ': debtAmount,
        'Đã thanh toán': paidAmount
      };

      const details = cart.map((item, idx) => ({
        IDHOADONDETAIL: `${invoiceId}_${item.id}_${idx + 1}`,
        IDHD: invoiceId,
        IDHOADON: invoiceId,
        IDSP: item.id,
        'Tên sản phẩm': item.name,
        'Đơn vị tính': item.unit || 'Ly',
        'Số lượng': item.quantity,
        'Đơn giá': item.price,
        'Thành tiền': item.price * item.quantity,
        'Ghi chú': item.note || ''
      }));

      const checkoutPayload = {
        invoiceId,
        tableId: selectedTableId,
        tableName: selectedTableName,
        cart,
        items: cart,
        invoice,
        details,
        linkedOrderIds: activePOSOrderIds,
        orderIds: activePOSOrderIds,
        totalAmount: resolvedSubtotal,
        employee: activeCashier,
        idempotencyKey: invoiceId,
        paymentForm: {
          customer: selectedCustomer ? selectedCustomer['Tên khách hàng'] : 'Khách lẻ',
          customerId: selectedCustomer ? (selectedCustomer.IDKHACHHANG || selectedCustomer.IDKH || '') : '',
          discount: totalDiscount,
          paidAmount,
          note: paymentData.note || '',
          paymentType: payType,
          debtAmount,
          totalAmount: resolvedSubtotal,
        },
      };

      let isOfflineTransaction = false;
      let latestBomWarnings: string[] = [];
      let serverCustomerUpdate: any = null;

      // P0-BIZ-04 & Offline Resilience: Lưu hóa đơn nguyên tử qua API Server hoặc xếp vào Offline Queue khi mất mạng
      try {
        const checkoutRes = await fetch('/api/pos/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(checkoutPayload),
        });

        const checkoutData = await checkoutRes.json();
        if (!checkoutRes.ok || !checkoutData.success) {
          throw new Error(checkoutData.error || 'Lỗi xử lý thanh toán trên máy chủ!');
        }
        if (checkoutData.customerUpdate) {
          serverCustomerUpdate = checkoutData.customerUpdate;
        }
        if (isBomFeatureEnabled && Array.isArray(checkoutData.bomWarnings) && checkoutData.bomWarnings.length > 0) {
          latestBomWarnings = checkoutData.bomWarnings;
        }
        if (typeof window !== 'undefined') {
          try {
            if (isBomFeatureEnabled) {
              localStorage.setItem(
                'h2_last_erp_bom_audit',
                JSON.stringify({
                  invoiceId,
                  timestamp: new Date().toISOString(),
                  fullyDeducted: latestBomWarnings.length === 0,
                  warnings: latestBomWarnings,
                  audit: checkoutData.bomAudit || null,
                })
              );
            } else {
              localStorage.removeItem('h2_last_erp_bom_audit');
            }
            window.dispatchEvent(new CustomEvent('h2_erp_audit_updated'));
          } catch {
            // ignore storage error
          }
        }
      } catch (checkoutErr: any) {
        const isNetworkFailure =
          (typeof navigator !== 'undefined' && !navigator.onLine) ||
          checkoutErr?.name === 'TypeError' ||
          String(checkoutErr?.message).includes('fetch') ||
          String(checkoutErr?.message).includes('Failed to fetch') ||
          String(checkoutErr?.message).includes('NetworkError');

        if (isNetworkFailure) {
          console.warn('[Offline Mode] Mất kết nối mạng, chuyển sang lưu hóa đơn ngoại tuyến:', checkoutErr);
          queueOfflineCheckout(checkoutPayload);
          isOfflineTransaction = true;
        } else {
          throw checkoutErr;
        }
      }

      // Chỉ lưu cục bộ qua saveInvoice khi giao dịch rơi vào chế độ ngoại tuyến (tránh nhân đôi HOADONDETAIL & trừ kho 2 lần)
      if (isOfflineTransaction) {
        try {
          await saveInvoice(invoice, details);
        } catch (cacheErr) {
          console.warn('Lỗi đồng bộ cache hóa đơn ngoại tuyến:', cacheErr);
        }
      }

      if (selectedCustomer && serverCustomerUpdate) {
        notifyCustomerUpdateFromServer(serverCustomerUpdate, selectedCustomer['Tên khách hàng'], debtAmount);
      }

      try {
        const receiptData = {
          receiptNumber: invoiceId,
          date: new Date(),
          cashier: activeCashier,
          customer: selectedCustomer ? selectedCustomer['Tên khách hàng'] : 'Khách lẻ',
          customerInfo: selectedCustomer ? {
            name: selectedCustomer['Tên khách hàng'],
            phone: selectedCustomer['Số điện thoại'],
            type: selectedCustomer['Loại khách hàng'],
            points: Number(selectedCustomer['Điểm tích lũy']) || 0
          } : null,
          table: selectedTableName,
          items: cart.map(item => ({
            name: item.name,
            quantity: item.quantity,
            price: item.price,
            total: item.price * item.quantity,
            notes: item.note
          })),
          subtotal: resolvedSubtotal,
          vat: resolvedVat,
          discount: totalDiscount,
          total: resolvedTotal,
          paid: paidAmount,
          change: resolvedChange,
          paymentType: payType,
          paymentMethod: payType,
          notes: paymentData.note
        };

        const { printReceiptWithSettings } = await import('../utils/receiptPrint');
        await printReceiptWithSettings(receiptData, 'pos');
      } catch (printError) {
        console.error('Error printing receipt:', printError);
      }

      // Xóa draft sau khi thanh toán thành công
      await clearSharedCartDraft();

      if (selectedTableId && selectedTableName !== 'Khách mua về') {
        const newActiveOrders = new Map(activeOrders);
        newActiveOrders.delete(selectedTableId);
        setActiveOrders(newActiveOrders);
        tableCustomersRef.current.delete(selectedTableId);
        updateTableStatus(selectedTableId, 'Trống');
      }

      clearLocalCart();
      setActivePOSOrderIds([]);
      setSelectedCustomer(null);
      setShowCheckoutModal(false);

      // Dọn dẹp đơn bếp của bàn này trong localStorage nếu có
      if (typeof window !== 'undefined') {
        try {
          const rawKds = localStorage.getItem('h2_kds_local_orders_v1');
          if (rawKds) {
            const list = JSON.parse(rawKds);
            const remaining = list.filter((o: any) => {
              // Giữ lại đơn mẫu KDS tạo thủ công
              if (o.id && (String(o.id).startsWith('KDS-') || String(o.id).startsWith('demo-kds-') || o.isSample)) {
                return true;
              }
              const isMatchTable = selectedTableId && (o.tableId === selectedTableId || o.tableName === selectedTableName);
              const isMatchOrder = activePOSOrderIds.includes(o.id);
              return !isMatchTable && !isMatchOrder;
            });
            localStorage.setItem('h2_kds_local_orders_v1', JSON.stringify(remaining));
          }
        } catch (e) {
          console.warn('Lỗi dọn đơn bếp local:', e);
        }

        // Phát event để QROrderInbox và KitchenDisplay dọn sạch đơn tức thì
        if (activePOSOrderIds.length > 0) {
          window.dispatchEvent(new CustomEvent('pos_order_settled', { detail: { orderIds: activePOSOrderIds } }));
        }
        window.dispatchEvent(new CustomEvent('pos_table_cleared', {
          detail: { tableId: selectedTableId, tableName: selectedTableName, orderIds: activePOSOrderIds }
        }));
      }
      if (isOfflineTransaction) {
        showNotification(
          'Đã lưu thanh toán ngoại tuyến thành công! Đơn sẽ tự động đồng bộ khi có kết nối mạng.',
          'info'
        );
      } else {
        showNotification(isDebt ? `Ghi nợ đơn hàng thành công! (Nợ: ${new Intl.NumberFormat('vi-VN').format(debtAmount)}đ)` : 'Thanh toán thành công!');
        if (isBomFeatureEnabled && latestBomWarnings.length > 0) {
          const warnSummary = latestBomWarnings.join(' | ');
          toast(
            `⚠️ Đơn ${invoiceId} đã thanh toán an toàn, nhưng lưu ý định mức kho BOM: ${warnSummary}`,
            {
              duration: 8500,
              style: {
                background: '#fffbeb',
                color: '#92400e',
                border: '1px solid #f59e0b',
                fontWeight: 600,
                fontSize: '12.5px',
              },
            }
          );
          try {
            const { pushAppNotification } = await import('@/utils/notificationStore');
            pushAppNotification({
              title: `Cảnh báo khấu trừ BOM (Đơn ${invoiceId})`,
              message: `${warnSummary}. Hóa đơn vẫn được ghi nhận doanh thu bình thường. Hãy kiểm tra tại Cấu hình nguyên liệu hoặc Nhập/Xuất kho.`,
              type: 'warning',
              category: 'inventory',
              route: '/menu/cauhinhnguyenlieu',
            });
          } catch {
            // ignore notification store error
          }
        }
      }
    } catch (error: any) {
      console.error('Lỗi thanh toán:', error);
      showNotification(error.message || 'Lỗi khi xử lý thanh toán!', 'error');
    } finally {
      setIsProcessingPayment(false);
    }
  }, [cart, selectedTableId, selectedTableName, nhanvien, selectedCustomer, activePOSOrderIds, saveInvoice, notifyCustomerUpdateFromServer, clearSharedCartDraft, activeOrders, setActiveOrders, updateTableStatus, clearLocalCart, showNotification, showLoading, cancelPendingAutosave, isVatFeatureEnabled, isBomFeatureEnabled, vatSettings]);

  // Data synchronization (Mục #18 & Tối ưu thông báo số lượng chi tiết)
  const syncData = useCallback(async () => {
    const startTime = performance.now();
    try {
      showLoading('Đang đồng bộ dữ liệu...');
      const [prods, tbls, custs, drafts] = await Promise.all([
        fetchProducts(),
        fetchTables(),
        fetchCustomers(),
        fetchAllCartDrafts(),
      ]);
      const elapsed = Math.round(performance.now() - startTime);

      const prodCount = Array.isArray(prods) ? prods.length : (products?.length || 0);
      const tblCount = Array.isArray(tbls) ? tbls.length : (tables?.length || 0);
      const custCount = Array.isArray(custs) ? custs.length : (customers?.length || 0);
      const draftList = Array.isArray(drafts) ? drafts : [];
      const draftCount = draftList.filter((d: any) => Array.isArray(d?.cart) && d.cart.length > 0).length;

      const summaryMsg = `Đã đồng bộ (${elapsed}ms): ${prodCount} món · ${tblCount} bàn · ${draftCount} bàn có giỏ · ${custCount} khách hàng`;
      showNotification(summaryMsg);
    } catch (error) {
      console.error('Lỗi đồng bộ:', error);
      showNotification('Lỗi đồng bộ dữ liệu. Vui lòng thử lại!', 'error');
    }
  }, [fetchProducts, fetchTables, fetchCustomers, fetchAllCartDrafts, products, tables, customers, showLoading, showNotification]);

  // Keyboard shortcuts
  const handleKeyboardShortcuts = useCallback((e: KeyboardEvent) => {
    switch (true) {
      case e.key === 'F4':
        e.preventDefault();
        if (cart.length > 0 && selectedTableId) {
          setShowCheckoutModal(true);
        } else if (cart.length === 0) {
          showNotification('Giỏ hàng trống!', 'error');
        } else if (!selectedTableId) {
          showNotification('Vui lòng chọn bàn trước khi thanh toán!', 'error');
        }
        break;

      case e.key === 'Escape':
        e.preventDefault();
        if (cart.length > 0) {
          setShowClearConfirmation(true);
        }
        break;

      case e.key === 'F1':
        e.preventDefault();
        resetFilters();
        break;

      case e.key === 'F5':
        e.preventDefault();
        syncData();
        break;

      case e.key === 'F3':
        e.preventDefault();
        setShowCustomerModal(true);
        break;
    }
  }, [cart.length, selectedTableId, setShowCheckoutModal, showNotification, setShowClearConfirmation, resetFilters, syncData]);

  // Initialize app (Mục #18)
  useEffect(() => {
    const initializeApp = async () => {
      try {
        showLoading('Đang tải...');

        // Restore saved state if exists
        const savedState = localStorage.getItem('posState');
        if (savedState) {
          try {
            const state = JSON.parse(savedState);
            setActiveOrders(new Map(state.activeOrders));
            setSelectedTableId(state.selectedTableId);
          } catch (parseError) {
            console.error('Lỗi khôi phục trạng thái:', parseError);
          }
        }

        // Fetch initial data & all cart drafts
        await Promise.all([
          fetchProducts(),
          fetchTables(),
          fetchCustomers(),
          fetchAllCartDrafts(),
        ]);

        showNotification('Khởi tạo POS thành công!');
      } catch (error) {
        console.error('Lỗi khởi tạo:', error);
        showNotification('Không thể khởi tạo POS. Vui lòng thử lại!', 'error');
      }
    };

    initializeApp();

    window.addEventListener('keydown', handleKeyboardShortcuts);

    const handleBeforeUnload = () => {
      const state = {
        activeOrders: Array.from(activeOrders.entries()),
        selectedTableId,
      };
      localStorage.setItem('posState', JSON.stringify(state));
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('keydown', handleKeyboardShortcuts);
      window.removeEventListener('beforeunload', handleBeforeUnload);

      if (customerDisplayWindow.current && !customerDisplayWindow.current.closed) {
        customerDisplayWindow.current.close();
      }
    };
  }, []);

  // Calculate totals (Mặc định VAT = 0% trừ khi bật công tắc enableVat trong Feature Flags)
  const vatRate = isVatFeatureEnabled
    ? ((vatSettings.enabled && vatSettings.ratePercent > 0 ? vatSettings.ratePercent : 10) / 100)
    : 0;
  const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const vat = subtotal * vatRate;
  const total = subtotal + vat;

  let customerDiscount = 0;
  if (selectedCustomer) {
    const customerType = selectedCustomer['Loại khách hàng'];
    if (customerType === 'Khách kim cương') {
      customerDiscount = subtotal * 0.2;
    } else if (customerType === 'Khách VIP') {
      customerDiscount = subtotal * 0.1;
    }
  }

  const finalTotal = total - customerDiscount;

  return {
    // State
    products,
    filteredProducts,
    tables,
    cart,
    selectedTableId,
    activeOrders,
    isLoading,
    loadingText,
    categories,
    searchTerm,
    categoryFilter,
    priceFilter,
    isProcessingPayment,
    sharedCartStatus,
    realtimeStatus,
    lastSyncAt,
    conflictData,
    resolveConflict,
    canCheckout,
    presenceByTable,

    // Customer state
    customers,
    selectedCustomer,
    showCustomerModal,
    setShowCustomerModal,
    handleSelectCustomer,

    // Modal state
    ...modalState,
    showTableQRModal,
    setShowTableQRModal,

    // Modal setters
    setShowTableModal,
    setShowCheckoutModal,
    setShowTransferModal,
    setShowNoteModal,
    setShowClearConfirmation,
    setSelectedItemForNote,
    setNoteInput,

    // Filter setters
    setSearchTerm,
    setCategoryFilter,
    setPriceFilter,

    // Operations
    addToCart,
    removeFromCart,
    adjustQuantity,
    applyAiOrderOperations,
    clearCart,
    selectTable,
    transferTable,
    processPayment,
    syncData,
    resetFilters,
    updateCartItemNote,
    updateItemsPrintStatus,
    updateItemsKitchenStatus,
    sendToKitchen,
    settleQrOrder,
    acceptQrOrder,

    // Calculations
    subtotal,
    vat,
    total: finalTotal,
    customerDiscount,
    selectedTableName,
    nhanvien,

    // Utilities
    showNotification
  };
};
