'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartItem } from '../types/pos';
import { createClient } from '@/lib/supabase/client';
import { diffCartItems, resolveCartConflict, type ConflictingItem } from '@/lib/cart/mergeCart';
import type { Customer } from '@/app/(dashboard)/khachhang/types/customer';

export interface CartDraft {
  table_id: string;
  cart: CartItem[];
  selected_customer?: Customer | null;
  version: number;
  device_id?: string;
  updated_by_device?: string;
  updated_at?: string;
}

export type SharedCartStatus =
  | 'disabled'
  | 'loading'
  | 'connected'
  | 'syncing'
  | 'offline'
  | 'conflict';

export type RealtimeStatus =
  | 'CONNECTING'
  | 'SUBSCRIBED'
  | 'CHANNEL_ERROR'
  | 'TIMED_OUT'
  | 'CLOSED';

export interface ConflictData {
  remoteDraft: CartDraft;
  conflictingItems: ConflictingItem[];
}

interface UseSharedCartDraftOptions {
  tableId: string | null;
  cart: CartItem[];
  setCart: (cart: CartItem[]) => void;
  selectedCustomer?: Customer | null;
  onRemoteCart?: (tableId: string, cart: CartItem[]) => void;
  onRemoteCustomer?: (tableId: string, customer: Customer | null) => void;
  onBroadcastTableStatus?: (tableId: string, cart: CartItem[], version: number) => void;
  onBroadcastTableCleared?: (tableId: string) => void;
}

function getDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let tabId = window.sessionStorage.getItem('h2_pos_tab_id');
    if (!tabId) {
      tabId = 'tab_' + Math.random().toString(36).slice(2, 10);
      window.sessionStorage.setItem('h2_pos_tab_id', tabId);
    }
    return tabId;
  } catch {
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
}

function serializeCart(items: CartItem[]): string {
  return JSON.stringify(items || []);
}

function buildSyncKey(targetTableId: string | null, items: CartItem[], cust?: Customer | null): string {
  if (!targetTableId) return '';
  return `${targetTableId}::${serializeCart(items)}::${JSON.stringify(cust ?? null)}`;
}

export function useSharedCartDraft({
  tableId,
  cart,
  setCart,
  selectedCustomer,
  onRemoteCart,
  onRemoteCustomer,
  onBroadcastTableStatus,
  onBroadcastTableCleared,
}: UseSharedCartDraftOptions) {
  const [status, setStatus] = useState<SharedCartStatus>('disabled');
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('CLOSED');
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const [conflictData, setConflictData] = useState<ConflictData | null>(null);
  const [draftMeta, setDraftMeta] = useState<{ version: number; updatedAt: string | null }>({
    version: 0,
    updatedAt: null,
  });

  const versionRef = useRef(0);
  const draftUpdatedAtRef = useRef<string | null>(null);
  const updateDraftMeta = useCallback((version: number, updatedAt?: string | null) => {
    const safeVersion = Number.isFinite(version) ? version : 0;
    const nextUpdatedAt = updatedAt !== undefined ? updatedAt : draftUpdatedAtRef.current;
    versionRef.current = safeVersion;
    draftUpdatedAtRef.current = nextUpdatedAt;
    setDraftMeta({ version: safeVersion, updatedAt: nextUpdatedAt });
  }, []);
  const initializedTableRef = useRef<string | null>(null);
  const pendingRemoteCartRef = useRef<string | null>(null);
  const cartRef = useRef(cart);
  const customerRef = useRef(selectedCustomer);
  const statusRef = useRef<SharedCartStatus>(status);
  const writeInFlightRef = useRef(false);
  const isClearingRef = useRef(false);
  const pollIntervalRef = useRef<number | null>(null);
  const pollDelayRef = useRef(3500); // 3.5s base delay để đồng bộ dự phòng cực nhanh
  const debounceTimerRef = useRef<number | null>(null);
  const fetchRequestIdRef = useRef(0);
  const lastLocalMutationAtRef = useRef<number>(0);
  const localMutationSeqRef = useRef<number>(0);
  const lastSyncedKeyRef = useRef<string>('');

  // Kênh Realtime channel Ref để gửi broadcast tức thời của riêng bàn này
  const channelRef = useRef<any>(null);

  // Lưu trữ callback dạng Ref để tránh thay đổi tham chiếu làm trigger lại useEffect kết nối
  const onRemoteCartRef = useRef(onRemoteCart);
  const onRemoteCustomerRef = useRef(onRemoteCustomer);
  const onBroadcastTableStatusRef = useRef(onBroadcastTableStatus);
  const onBroadcastTableClearedRef = useRef(onBroadcastTableCleared);

  onRemoteCartRef.current = onRemoteCart;
  onRemoteCustomerRef.current = onRemoteCustomer;
  onBroadcastTableStatusRef.current = onBroadcastTableStatus;
  onBroadcastTableClearedRef.current = onBroadcastTableCleared;

  cartRef.current = cart;
  customerRef.current = selectedCustomer;
  statusRef.current = status;

  const cancelPendingAutosave = useCallback(() => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  // Prime dữ liệu bàn đích trước khi chuyển bàn để ngăn hiện tượng nháy đơn cũ/rác
  const primeTableDraft = useCallback((
    targetTableId: string,
    cartItems: CartItem[],
    version?: number,
    customer?: Customer | null
  ) => {
    cancelPendingAutosave();
    const isSameTable = initializedTableRef.current === targetTableId;
    initializedTableRef.current = targetTableId;
    pendingRemoteCartRef.current = serializeCart(cartItems);
    lastSyncedKeyRef.current = buildSyncKey(
      targetTableId,
      cartItems,
      customer !== undefined ? customer : (customerRef.current ?? null)
    );
    cartRef.current = cartItems;
    updateDraftMeta(version ?? (isSameTable && versionRef.current > 0 ? versionRef.current : 1), null);
    lastLocalMutationAtRef.current = Date.now();
    fetchRequestIdRef.current += 1;
    setConflictData(null);
    setStatus('connected');
    setLastSyncAt(new Date());
  }, [cancelPendingAutosave, updateDraftMeta]);

  const syncTableVersion = useCallback((targetTableId: string, version: number) => {
    if (initializedTableRef.current === targetTableId && Number.isFinite(version) && version > versionRef.current) {
      updateDraftMeta(version);
    }
  }, [updateDraftMeta]);

  const saveMergedDraft = useCallback(async (mergedCart: CartItem[], mergedCustomer: Customer | null, targetVersion: number) => {
    if (!tableId) return;
    try {
      const response = await fetch('/api/pos/cart-draft', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId,
          cart: mergedCart,
          selectedCustomer: mergedCustomer,
          expectedVersion: targetVersion,
        }),
      });
      const result = await response.json();
      if (response.ok && result.success) {
        updateDraftMeta(result.draft.version, result.draft.updated_at ?? null);
        lastSyncedKeyRef.current = buildSyncKey(tableId, result.draft.cart, result.draft.selected_customer ?? null);
        setLastSyncAt(new Date());
        try {
          void channelRef.current?.send({
            type: 'broadcast',
            event: 'cart_sync',
            payload: {
              table_id: tableId,
              cart: result.draft.cart,
              selected_customer: result.draft.selected_customer,
              version: result.draft.version,
              device_id: getDeviceId(),
            },
          });
        } catch {
          // Bỏ qua lỗi gửi broadcast
        }
        onBroadcastTableStatusRef.current?.(tableId, result.draft.cart, result.draft.version);
      }
    } catch (e) {
      console.warn('Lỗi lưu bản gộp giỏ hàng:', e);
    }
  }, [tableId]);

  const applyDraft = useCallback((draft: CartDraft | null, force = false) => {
    const remoteVersion = draft?.version || 0;
    const remoteCart = draft?.cart || [];

    if (isClearingRef.current) {
      if (!draft || remoteCart.length === 0) {
        isClearingRef.current = false;
      }
      return;
    }
    const remoteCustomer = draft?.selected_customer ?? null;

    // Lần đầu mở bàn (force)
    if (force) {
      updateDraftMeta(remoteVersion, draft?.updated_at ?? null);
      // Nếu local có món và server có món -> tự động gộp (diffCartItems)
      if (cartRef.current.length > 0 && remoteCart.length > 0) {
        const diff = diffCartItems(cartRef.current, remoteCart);
        const targetCart = diff.canAutoMerge ? diff.mergedCart : remoteCart;
        pendingRemoteCartRef.current = serializeCart(targetCart);
        lastSyncedKeyRef.current = buildSyncKey(tableId, targetCart, remoteCustomer);
        setCart(targetCart);
        if (tableId) onRemoteCartRef.current?.(tableId, targetCart);
        setLastSyncAt(new Date());
        setStatus(diff.hasConflict ? 'conflict' : 'connected');
        if (diff.canAutoMerge && diff.mergedCart.length > remoteCart.length) {
          void saveMergedDraft(diff.mergedCart, remoteCustomer, remoteVersion);
        }
        return;
      }
      // Nếu thu ngân đã bấm món trong lúc tải bản nháp rỗng từ server, giữ lại và lưu lên server
      if (!isClearingRef.current && remoteCart.length === 0 && cartRef.current.length > 0) {
        setLastSyncAt(new Date());
        setStatus('connected');
        setConflictData(null);
        void saveMergedDraft(cartRef.current, customerRef.current ?? null, 0);
        return;
      }
      pendingRemoteCartRef.current = serializeCart(remoteCart);
      lastSyncedKeyRef.current = buildSyncKey(tableId, remoteCart, remoteCustomer);
      setCart(remoteCart);
      if (tableId) {
        onRemoteCartRef.current?.(tableId, remoteCart);
        if (draft && draft.selected_customer !== undefined) {
          onRemoteCustomerRef.current?.(tableId, remoteCustomer);
        }
      }
      setLastSyncAt(new Date());
      setStatus('connected');
      setConflictData(null);
      return;
    }

    // Bảo vệ thao tác local: nếu đang có request ghi hoặc người dùng vừa thao tác bấm món trong 1.5s qua, không cho phép dữ liệu cũ ghi đè
    if (
      writeInFlightRef.current ||
      debounceTimerRef.current !== null ||
      Date.now() - lastLocalMutationAtRef.current < 1500
    ) {
      return;
    }

    // Với broadcast/poll thông thường:
    const myDevId = getDeviceId();
    const isSelfDevice = draft?.updated_by_device === myDevId;

    // 1. Nếu bản draft dội về do chính thiết bị này vừa gửi lên -> Tuyệt đối không coi là xung đột
    if (isSelfDevice) {
      updateDraftMeta(Math.max(versionRef.current, remoteVersion), draft?.updated_at ?? draftUpdatedAtRef.current);
      setConflictData(null);
      setStatus('connected');
      return;
    }

    // 2. Bảo vệ thao tác click nhanh cục bộ (In-flight / Debounce Protection)
    // Nếu thu ngân đang bấm chọn món liên tục, ưu tiên tuyệt đối thao tác cục bộ
    if (writeInFlightRef.current || debounceTimerRef.current) {
      return;
    }

    // Chỉ bỏ qua nếu remoteVersion <= version hiện tại VÀ nội dung giỏ hàng giống hệt nhau
    const currentLocalCart = cartRef.current;
    const currentSnapshot = serializeCart(currentLocalCart);
    const remoteSnapshot = serializeCart(remoteCart);
    if (remoteVersion <= versionRef.current && currentSnapshot === remoteSnapshot) {
      return;
    }

    // Nếu remoteVersion < version hiện tại của máy này, tuyệt đối không áp dụng bản cũ
    if (remoteVersion > 0 && remoteVersion < versionRef.current) {
      return;
    }

    // Đồng bộ khách hàng nếu có cập nhật từ thiết bị khác
    if (tableId && draft && draft.selected_customer !== undefined) {
      onRemoteCustomerRef.current?.(tableId, remoteCustomer);
    }

    // So sánh xung đột giữa localCart và remoteCart theo lineItemKey
    const diff = diffCartItems(currentLocalCart, remoteCart);

    if (diff.canAutoMerge) {
      // Tự động gộp hai bên an toàn (không ghi đè âm thầm)
      updateDraftMeta(Math.max(versionRef.current, remoteVersion), draft?.updated_at ?? draftUpdatedAtRef.current);
      pendingRemoteCartRef.current = serializeCart(diff.mergedCart);
      lastSyncedKeyRef.current = buildSyncKey(tableId, diff.mergedCart, remoteCustomer);
      setCart(diff.mergedCart);
      if (tableId) onRemoteCartRef.current?.(tableId, diff.mergedCart);
      setLastSyncAt(new Date());
      setStatus('connected');
      setConflictData(null);

      // Nếu sau khi gộp có món mới từ local mà remote chưa có -> lưu bản gộp lên server
      if (diff.mergedCart.length > remoteCart.length) {
        void saveMergedDraft(diff.mergedCart, remoteCustomer, remoteVersion);
      }
    } else {
      // Có xung đột thực sự trên cùng 1 món -> Mở hộp thoại giải quyết xung đột
      console.warn('[POS Sync Conflict] Phát hiện xung đột giỏ hàng tại bàn:', tableId, diff.conflictingItems);
      setStatus('conflict');
      if (draft) {
        setConflictData({
          remoteDraft: draft,
          conflictingItems: diff.conflictingItems,
        });
      }
    }
  }, [saveMergedDraft, setCart, tableId]);

  const fetchDraft = useCallback(async (currentTableId: string, isInitialLoad = false) => {
    // Nếu không phải lần tải đầu tiên mà thu ngân đang thao tác hoặc đang lưu, bỏ qua ngay để không đè thao tác local
    if (
      !isInitialLoad &&
      (writeInFlightRef.current ||
        debounceTimerRef.current !== null ||
        Date.now() - lastLocalMutationAtRef.current < 1500)
    ) {
      return;
    }

    const currentRequestId = ++fetchRequestIdRef.current;
    try {
      const response = await fetch(`/api/pos/cart-draft?tableId=${encodeURIComponent(currentTableId)}`, { cache: 'no-store' });
      const result = await response.json();

      // Nếu người dùng đã chuyển sang bàn khác hoặc có request mới hơn trong lúc fetch thì bỏ qua response cũ
      if (currentRequestId !== fetchRequestIdRef.current) return;
      if (!response.ok || !result.success) throw new Error(result.error || 'Không tải được giỏ hàng dùng chung.');

      // Kiểm tra lại sau khi await: nếu trong lúc chờ response mà thu ngân vừa bấm thêm món ở local thì bỏ qua kết quả poll cũ
      if (
        !isInitialLoad &&
        (writeInFlightRef.current ||
          debounceTimerRef.current !== null ||
          Date.now() - lastLocalMutationAtRef.current < 1500)
      ) {
        return;
      }

      const shouldForce = isInitialLoad && initializedTableRef.current !== currentTableId;
      initializedTableRef.current = currentTableId;
      applyDraft(result.draft, shouldForce);
      pollDelayRef.current = 3500; // Reset về 3.5s
      setStatus((prev) => (prev === 'offline' || prev === 'loading' ? 'connected' : prev));
    } catch (err) {
      if (currentRequestId !== fetchRequestIdRef.current) return;
      console.error('Fetch shared cart draft failed:', err);
      // Backoff tối đa 10s
      pollDelayRef.current = Math.min(pollDelayRef.current * 1.5, 10000);
      setStatus((prev) => (prev === 'loading' ? 'connected' : 'offline'));
    }
  }, [applyDraft]);

  // Realtime Broadcast & Visibility-aware fallback polling
  useEffect(() => {
    if (!tableId) {
      setStatus('disabled');
      versionRef.current = 0;
      initializedTableRef.current = null;
      pendingRemoteCartRef.current = null;
      lastSyncedKeyRef.current = '';
      setConflictData(null);
      return;
    }

    let active = true;
    const isAlreadyPrimed = initializedTableRef.current === tableId;
    if (!isAlreadyPrimed) {
      versionRef.current = 0;
    }

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('h2_shared_cart_channel');
        bc.onmessage = (event) => {
          if (!active) return;
          if (event.data?.type === 'FORCE_CLEAR' && event.data?.tableId === tableId) {
            cancelPendingAutosave();
            versionRef.current = 0;
            pendingRemoteCartRef.current = '[]';
            setCart([]);
            if (tableId) {
              onRemoteCartRef.current?.(tableId, []);
              onRemoteCustomerRef.current?.(tableId, null);
            }
            setConflictData(null);
            setStatus('connected');
          }
        };
      }
    } catch (bcError) {
      console.warn('BroadcastChannel not supported:', bcError);
    }

    const client = createClient();
    const myDevId = getDeviceId();
    const topicName = `pos-cart-draft:${tableId}`;

    // Dọn dẹp bất kỳ channel nào đang kẹt trước khi tạo mới để tránh lỗi `cannot add callbacks after subscribe()`
    try {
      const existing = client.getChannels().find(
        (ch) => ch.topic === `realtime:${topicName}` || ch.topic === topicName
      );
      if (existing) {
        void client.removeChannel(existing);
      }
    } catch (e) {
      console.warn('Lỗi dọn channel cũ:', e);
    }

    let channel: any = null;
    try {
      channel = client
        .channel(topicName, {
          config: { broadcast: { self: false } },
        })
        // Lắng nghe Broadcast thời gian thực giữa các thiết bị (< 50ms)
        .on('broadcast', { event: 'cart_sync' }, (payload) => {
          if (!active) return;
          const remote = payload.payload as (CartDraft & { device_id?: string });
          if (!remote || remote.table_id !== tableId) return;
          if (remote.device_id && remote.device_id === myDevId) return;
          applyDraft(remote, false);
        })
        .on('broadcast', { event: 'cart_cleared' }, (payload) => {
          if (!active) return;
          if (payload.payload?.device_id && payload.payload.device_id === myDevId) return;
          cancelPendingAutosave();
          versionRef.current = 0;
          pendingRemoteCartRef.current = '[]';
          setCart([]);
          if (tableId) {
            onRemoteCartRef.current?.(tableId, []);
            onRemoteCustomerRef.current?.(tableId, null);
          }
          setConflictData(null);
          setStatus('connected');
        })
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'pos_cart_drafts',
          filter: `table_id=eq.${tableId}`,
        }, (payload) => {
          if (!active) return;
          if (payload.eventType === 'DELETE') {
            cancelPendingAutosave();
            versionRef.current = 0;
            pendingRemoteCartRef.current = '[]';
            setCart([]);
            if (tableId) {
              onRemoteCartRef.current?.(tableId, []);
              onRemoteCustomerRef.current?.(tableId, null);
            }
            setConflictData(null);
            setStatus('connected');
            return;
          }
          const newDraft = payload.new as (CartDraft & { updated_by_device?: string });
          // Bỏ qua sự kiện tự dội ngược từ chính thiết bị này vừa cập nhật lên database
          if (newDraft?.updated_by_device && newDraft.updated_by_device === myDevId) {
            if (newDraft.version) {
              versionRef.current = Math.max(versionRef.current, newDraft.version);
            }
            setConflictData(null);
            return;
          }

          applyDraft(newDraft, false);
        })
        .subscribe((connectionStatus) => {
          if (!active) return;
          setRealtimeStatus(connectionStatus as RealtimeStatus);
          if (connectionStatus === 'SUBSCRIBED') {
            setStatus((prev) => (prev === 'conflict' ? 'conflict' : 'connected'));
          } else if (connectionStatus === 'CHANNEL_ERROR' || connectionStatus === 'TIMED_OUT') {
            setStatus('offline');
          }
        });

      channelRef.current = channel;
    } catch (channelErr) {
      console.error('Lỗi khởi tạo Realtime channel bàn:', channelErr);
      setStatus('connected');
    }

    if (isAlreadyPrimed) {
      // Bàn đã được prime sẵn từ kết quả chuyển bàn: giữ nguyên giỏ hàng mượt mà, không fetch đè dữ liệu cũ
      setStatus('connected');
    } else {
      setStatus('loading');
      void fetchDraft(tableId, true);
    }

    // Watchdog an toàn: nếu mạng chập chờn kẹt status 'loading' quá 3.5 giây, tự phục hồi về 'connected'
    const loadingWatchdog = window.setTimeout(() => {
      if (active) {
        setStatus((prev) => (prev === 'loading' ? 'connected' : prev));
      }
    }, 3500);

    // Polling dự phòng 3.5s
    const scheduleNextPoll = () => {
      if (!active) return;
      pollIntervalRef.current = window.setTimeout(async () => {
        if (typeof document === 'undefined' || !document.hidden) {
          await fetchDraft(tableId, false);
        }
        scheduleNextPoll();
      }, pollDelayRef.current);
    };

    scheduleNextPoll();

    const handleVisibilityChange = () => {
      if (!document.hidden && active) {
        void fetchDraft(tableId, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      bc?.close();
      channelRef.current = null;
      window.clearTimeout(loadingWatchdog);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (pollIntervalRef.current) window.clearTimeout(pollIntervalRef.current);
      if (channel) {
        void client.removeChannel(channel);
      }
    };
  }, [applyDraft, cancelPendingAutosave, fetchDraft, setCart, tableId]);

  // Hàm thực thi PUT autosave có hỗ trợ tự động retry khi 409 và kiểm tra chuỗi mutation liên tiếp
  const executeAutosavePut = useCallback(async (targetTableId: string) => {
    const seqBeforeSend = localMutationSeqRef.current;
    const payloadCart = cartRef.current;
    const payloadCustomer = customerRef.current;

    writeInFlightRef.current = true;
    setStatus((prev) => (prev === 'connected' ? 'syncing' : prev));

    try {
      const response = await fetch('/api/pos/cart-draft', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId: targetTableId,
          cart: payloadCart,
          selectedCustomer: payloadCustomer,
          expectedVersion: versionRef.current,
          tabId: getDeviceId(),
          deviceId: getDeviceId(),
        }),
      });
      const result = await response.json();

      if (response.status === 409) {
        if (result.draft) {
          versionRef.current = result.draft.version;
          if (localMutationSeqRef.current === seqBeforeSend) {
            // Cùng máy vừa cập nhật làm lệch version -> giữ nguyên cartRef.current và tự động retry PUT 1 lần
            const retryRes = await fetch('/api/pos/cart-draft', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tableId: targetTableId,
                cart: cartRef.current,
                selectedCustomer: customerRef.current,
                expectedVersion: result.draft.version,
                tabId: getDeviceId(),
                deviceId: getDeviceId(),
              }),
            });
            const retryResult = await retryRes.json();
            if (retryRes.ok && retryResult.success) {
              updateDraftMeta(retryResult.draft.version, retryResult.draft.updated_at ?? null);
              lastSyncedKeyRef.current = buildSyncKey(targetTableId, retryResult.draft.cart, retryResult.draft.selected_customer ?? null);
              setLastSyncAt(new Date());
              setStatus('connected');

              const myDevId = getDeviceId();
              try {
                void channelRef.current?.send({
                  type: 'broadcast',
                  event: 'cart_sync',
                  payload: {
                    table_id: targetTableId,
                    cart: retryResult.draft.cart,
                    selected_customer: retryResult.draft.selected_customer,
                    version: retryResult.draft.version,
                    device_id: myDevId,
                  },
                });
              } catch {}
              onBroadcastTableStatusRef.current?.(targetTableId, retryResult.draft.cart, retryResult.draft.version);
            }
          } else {
            // Trong lúc chờ PUT, thu ngân đã bấm thêm món mới -> giữ nguyên cartRef.current và đặt lịch autosave mới
            if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = window.setTimeout(() => {
              debounceTimerRef.current = null;
              void executeAutosavePut(targetTableId);
            }, 150);
          }
        } else {
          await fetchDraft(targetTableId, false);
        }
        return;
      }

      if (!response.ok || !result.success) throw new Error(result.error || 'Không lưu được giỏ hàng.');
      updateDraftMeta(result.draft.version, result.draft.updated_at ?? null);
      lastSyncedKeyRef.current = buildSyncKey(targetTableId, result.draft.cart, result.draft.selected_customer ?? null);
      setLastSyncAt(new Date());
      setStatus('connected');

      // Nếu trong lúc chờ PUT, thu ngân đã bấm thêm món lần 2 làm cartRef.current mới hơn payloadCart:
      // Tuyệt đối không đè cartRef.current, và đảm bảo đặt lịch autosave tiếp theo để lưu trạng thái mới nhất!
      if (localMutationSeqRef.current !== seqBeforeSend) {
        if (!debounceTimerRef.current) {
          debounceTimerRef.current = window.setTimeout(() => {
            debounceTimerRef.current = null;
            void executeAutosavePut(targetTableId);
          }, 150);
        }
        return;
      }

      // Bắn broadcast tức thời cho các máy cùng bàn (< 50ms)
      const myDevId = getDeviceId();
      try {
        void channelRef.current?.send({
          type: 'broadcast',
          event: 'cart_sync',
          payload: {
            table_id: targetTableId,
            cart: result.draft.cart,
            selected_customer: result.draft.selected_customer,
            version: result.draft.version,
            device_id: myDevId,
          },
        });
      } catch {
        // Bỏ qua lỗi gửi
      }

      // Báo cho usePOS phát broadcast toàn hệ thống
      onBroadcastTableStatusRef.current?.(targetTableId, result.draft.cart, result.draft.version);
    } catch (error) {
      console.error('Save shared cart draft failed:', error);
      setStatus('offline');
    } finally {
      writeInFlightRef.current = false;
    }
  }, [fetchDraft]);

  // Debounce Autosave (lưu cả cart và selectedCustomer)
  useEffect(() => {
    if (!tableId || statusRef.current === 'conflict' || isClearingRef.current) return;
    const cartSnapshot = serializeCart(cart);
    const currentSyncKey = buildSyncKey(tableId, cart, selectedCustomer ?? null);

    // Nếu giỏ hàng vừa được nhận từ server / vừa prime / đã đồng bộ hoặc đã xóa sạch (cart=[] và version=0), không trigger autosave đè
    if (lastSyncedKeyRef.current === currentSyncKey) {
      pendingRemoteCartRef.current = null;
      return;
    }
    if (pendingRemoteCartRef.current === cartSnapshot) {
      pendingRemoteCartRef.current = null;
      lastSyncedKeyRef.current = currentSyncKey;
      return;
    }
    if (cart.length === 0 && versionRef.current === 0) {
      return;
    }

    // Ghi nhận thời điểm và số thứ tự thao tác ở local của thu ngân
    lastLocalMutationAtRef.current = Date.now();
    localMutationSeqRef.current += 1;

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void executeAutosavePut(tableId);
    }, 300);

    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [cart, selectedCustomer, tableId, executeAutosavePut]);

  // Giải quyết xung đột theo lựa chọn của thu ngân
  const resolveConflict = useCallback(async (strategy: 'keep_local' | 'take_remote' | 'merge_quantities') => {
    if (!conflictData || !tableId) return;

    cancelPendingAutosave();
    const finalCart = resolveCartConflict(cartRef.current, conflictData.remoteDraft.cart, strategy);
    const targetVersion = conflictData.remoteDraft.version;

    pendingRemoteCartRef.current = serializeCart(finalCart);
    lastLocalMutationAtRef.current = Date.now();
    setCart(finalCart);
    setConflictData(null);
    setStatus('syncing');

    try {
      const response = await fetch('/api/pos/cart-draft', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId,
          cart: finalCart,
          selectedCustomer: customerRef.current,
          expectedVersion: targetVersion,
        }),
      });
      const result = await response.json();
      if (response.ok && result.success) {
        updateDraftMeta(result.draft.version, result.draft.updated_at ?? null);
        lastSyncedKeyRef.current = buildSyncKey(tableId, result.draft.cart, result.draft.selected_customer ?? null);
        setLastSyncAt(new Date());
        setStatus('connected');

        const myDevId = getDeviceId();
        try {
          void channelRef.current?.send({
            type: 'broadcast',
            event: 'cart_sync',
            payload: {
              table_id: tableId,
              cart: result.draft.cart,
              selected_customer: result.draft.selected_customer,
              version: result.draft.version,
              device_id: myDevId,
            },
          });
        } catch {
          // Bỏ qua lỗi gửi
        }
        onBroadcastTableStatusRef.current?.(tableId, result.draft.cart, result.draft.version);
      } else {
        await fetchDraft(tableId);
      }
    } catch (err) {
      console.error('Lỗi khi lưu giỏ hàng sau khi giải quyết xung đột:', err);
      setStatus('offline');
    }
  }, [cancelPendingAutosave, conflictData, fetchDraft, setCart, tableId]);

  // Xóa giỏ hàng nháp sạch sẽ, chống race condition với autosave
  const clearDraft = useCallback(async () => {
    cancelPendingAutosave();
    if (!tableId) return;
    isClearingRef.current = true;
    pendingRemoteCartRef.current = '[]';
    lastSyncedKeyRef.current = '';
    versionRef.current = 0;
    setConflictData(null);

    // Bắn broadcast tức thì cho các tab cùng trình duyệt
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const localBc = new BroadcastChannel('h2_shared_cart_channel');
        localBc.postMessage({ type: 'FORCE_CLEAR', tableId });
        localBc.close();
      }
    } catch {}

    try {
      const response = await fetch(`/api/pos/cart-draft?tableId=${encodeURIComponent(tableId)}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Không xóa được giỏ hàng dùng chung.');
      setStatus('connected');

      const myDevId = getDeviceId();
      try {
        void channelRef.current?.send({
          type: 'broadcast',
          event: 'cart_cleared',
          payload: { tableId, device_id: myDevId },
        });
      } catch {
        // Bỏ qua lỗi gửi
      }
      onBroadcastTableClearedRef.current?.(tableId);
    } catch (err) {
      console.error('Error clearing shared cart draft:', err);
    } finally {
      isClearingRef.current = false;
    }
  }, [cancelPendingAutosave, tableId]);

  // Chặn thanh toán khi trạng thái chưa chắc chắn (đang xung đột hoặc mất kết nối)
  const canCheckout = status === 'connected' || status === 'syncing';

  return {
    status,
    realtimeStatus,
    lastSyncAt,
    conflictData,
    resolveConflict,
    canCheckout,
    clearDraft,
    cancelPendingAutosave,
    primeTableDraft,
    syncTableVersion,
    draftVersion: draftMeta.version,
    draftUpdatedAt: draftMeta.updatedAt,
  };
}
