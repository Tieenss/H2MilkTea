import { getLineItemKey } from '@/lib/cart/mergeCart';
import type { CartItem, Product, Table } from '@/app/(dashboard)/pos/types/pos';

export type PosCommandAction =
  | 'add'
  | 'remove'
  | 'select_table'
  | 'multi_op'
  | 'transfer_table'
  | 'send_kitchen'
  | 'checkout'
  | 'clear_cart'
  | 'print_labels'
  | 'print_receipt';

export type PosCommandErrorCode =
  | 'OK'
  | 'NO_LISTENER'
  | 'TIMEOUT'
  | 'NO_TABLE'
  | 'EMPTY_CART'
  | 'TABLE_NOT_FOUND'
  | 'PRODUCT_NOT_FOUND'
  | 'KDS_DISABLED'
  | 'EXECUTION_FAILED';

export interface PosAiOrderItemInput {
  productId: string;
  productName: string;
  quantity: number;
  size?: string;
  sugar?: string;
  ice?: string;
  toppings?: string[];
  note?: string;
}

export interface PosAiOperation {
  action: 'add' | 'remove' | 'select_table';
  targetTable?: { id: string; name: string } | null;
  items?: PosAiOrderItemInput[];
}

export interface PosAiCommand {
  action: PosCommandAction;
  targetTable?: { id: string; name: string } | null;
  sourceTable?: { id: string; name: string } | null;
  transferIntent?: 'transfer' | 'merge';
  items?: PosAiOrderItemInput[];
  operations?: PosAiOperation[];
  requestId?: string;
}

export interface PosCommandResult {
  ok: boolean;
  code: PosCommandErrorCode;
  message: string;
  requestId?: string;
  appliedCount?: number;
  targetTableName?: string;
  currentItemCount?: number;
}

export const POS_AI_APPLY_EVENT = 'h2_pos_ai_apply';
export const POS_AI_RESULT_EVENT = 'h2_pos_ai_result';
export const POS_GET_SNAPSHOT_EVENT = 'h2_pos_get_snapshot';
export const POS_PRINT_LABELS_EVENT = 'h2_pos_trigger_print_labels';
export const POS_PRINT_RECEIPT_EVENT = 'h2_pos_trigger_print_receipt';
export const POS_PRINT_RESULT_EVENT = 'h2_pos_print_result';

export interface PosLiveSnapshot {
  selectedTableId: string | null;
  selectedTableName: string;
  cart: CartItem[];
  activeOrders: Record<string, CartItem[]>;
}

/**
 * Đọc đồng bộ trạng thái giỏ hàng & bàn đang mở trực tiếp từ React state của POS (0ms).
 * Tránh đọc nhầm localStorage cũ khi đang thao tác trên /pos.
 */
export function requestPosSnapshot(): PosLiveSnapshot | null {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return null;
  }
  const holder: { snapshot: PosLiveSnapshot | null } = { snapshot: null };
  window.dispatchEvent(new CustomEvent(POS_GET_SNAPSHOT_EVENT, { detail: holder }));
  return holder.snapshot;
}

function createRequestId(prefix = 'poscmd'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Gửi lệnh từ AI Assistant tới màn hình POS và chờ ACK/Kết quả thật.
 * Không bao giờ báo thành công nếu không có listener POS phản hồi.
 */
export function dispatchPosCommand(
  command: PosAiCommand,
  timeoutMs = 2500
): Promise<PosCommandResult> {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return Promise.resolve({
      ok: false,
      code: 'NO_LISTENER',
      message: 'Môi trường hiện tại không hỗ trợ giao tiếp trực tiếp với màn hình POS.',
    });
  }

  const requestId = command.requestId || createRequestId('pos');

  return new Promise<PosCommandResult>((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      window.removeEventListener(POS_AI_RESULT_EVENT, handleResult as EventListener);
      resolve({
        ok: false,
        code: 'NO_LISTENER',
        requestId,
        message: 'Màn hình POS chưa sẵn sàng tiếp nhận lệnh hoặc không phản hồi.',
      });
    }, timeoutMs);

    const handleResult = (event: CustomEvent<PosCommandResult>) => {
      const detail = event?.detail;
      if (!detail || detail.requestId !== requestId || settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener(POS_AI_RESULT_EVENT, handleResult as EventListener);
      resolve(detail);
    };

    window.addEventListener(POS_AI_RESULT_EVENT, handleResult as EventListener);
    window.dispatchEvent(
      new CustomEvent(POS_AI_APPLY_EVENT, {
        detail: {
          ...command,
          requestId,
        },
      })
    );
  });
}

export function respondPosCommand(
  requestId: string | undefined,
  result: Omit<PosCommandResult, 'requestId'>
): void {
  if (!requestId || typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<PosCommandResult>(POS_AI_RESULT_EVENT, {
      detail: {
        ...result,
        requestId,
      },
    })
  );
}

/**
 * Gửi lệnh in tem / in hóa đơn tới CartSidebar và chờ kết quả thực tế (giỏ trống hay mở được modal/in thành công).
 */
export function dispatchPosPrintCommand(
  kind: 'labels' | 'receipt',
  timeoutMs = 3000
): Promise<PosCommandResult> {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return Promise.resolve({
      ok: false,
      code: 'NO_LISTENER',
      message: 'Không thể gửi lệnh in vì trình duyệt chưa sẵn sàng.',
    });
  }

  const requestId = createRequestId('print');
  const eventName = kind === 'labels' ? POS_PRINT_LABELS_EVENT : POS_PRINT_RECEIPT_EVENT;

  return new Promise<PosCommandResult>((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      window.removeEventListener(POS_PRINT_RESULT_EVENT, handleResult as EventListener);
      resolve({
        ok: false,
        code: 'NO_LISTENER',
        requestId,
        message: 'Khung giỏ hàng POS chưa sẵn sàng để thực hiện lệnh in (hãy kiểm tra lại màn hình POS).',
      });
    }, timeoutMs);

    const handleResult = (event: CustomEvent<PosCommandResult>) => {
      const detail = event?.detail;
      if (!detail || detail.requestId !== requestId || settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener(POS_PRINT_RESULT_EVENT, handleResult as EventListener);
      resolve(detail);
    };

    window.addEventListener(POS_PRINT_RESULT_EVENT, handleResult as EventListener);
    window.dispatchEvent(
      new CustomEvent(eventName, {
        detail: { requestId },
      })
    );
  });
}

export function respondPosPrintCommand(
  requestId: string | undefined,
  result: Omit<PosCommandResult, 'requestId'>
): void {
  if (!requestId || typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<PosCommandResult>(POS_PRINT_RESULT_EVENT, {
      detail: {
        ...result,
        requestId,
      },
    })
  );
}

function normalizeSugarForKey(sugar?: string): string {
  const s = (sugar || '').trim().toLowerCase();
  if (!s || s === '100%' || s === '100% đường' || s === '100% duong' || s === 'bình thường') {
    return '';
  }
  return s;
}

function normalizeIceForKey(ice?: string): string {
  const i = (ice || '').trim().toLowerCase();
  if (!i || i === '100%' || i === '100% đá' || i === '100% da' || i === 'bình thường') {
    return '';
  }
  return i;
}

function normalizeSizeForKey(size?: string, isFood = false): string {
  if (isFood) return '';
  const raw = (size || '').trim().toUpperCase();
  return raw === 'L' ? 'L' : raw === 'S' ? 'S' : 'M';
}

export function buildCartVariantKey(
  item: {
    id: string;
    category?: string;
    size?: string;
    sugar?: string;
    ice?: string;
    toppings?: string[];
    note?: string;
  },
  forceIsFood?: boolean
): string {
  const isFood =
    forceIsFood !== undefined
      ? forceIsFood
      : ['Ăn vặt', 'Bánh ngọt'].includes(item.category || '');
  return getLineItemKey({
    id: String(item.id || '').trim(),
    note: isFood ? (item.note || '').trim() : (item.note || '').trim(),
    size: normalizeSizeForKey(item.size, isFood),
    sugar: isFood ? '' : normalizeSugarForKey(item.sugar),
    ice: isFood ? '' : normalizeIceForKey(item.ice),
    toppings: isFood ? [] : item.toppings,
  });
}

export interface VariantMatchOptions {
  size?: string;
  sugar?: string;
  ice?: string;
  toppings?: string[];
  note?: string;
}

/**
 * Tìm chỉ số dòng món cần bớt/sửa trong giỏ, ưu tiên khớp biến thể (Size / Đường / Đá / Topping)
 * trước khi fallback theo IDSP nếu không có ràng buộc biến thể.
 */
export function findMatchingCartItemIndex(
  cart: CartItem[],
  productIdOrKey: string,
  matchOptions?: VariantMatchOptions
): number {
  const exactKeyIdx = cart.findIndex((item) => getLineItemKey(item) === productIdOrKey);
  if (exactKeyIdx >= 0) return exactKeyIdx;

  if (matchOptions) {
    const hasExplicitSize = Boolean(matchOptions.size && matchOptions.size.trim());
    const hasExplicitSugar = Boolean(normalizeSugarForKey(matchOptions.sugar));
    const hasExplicitIce = Boolean(normalizeIceForKey(matchOptions.ice));
    const hasExplicitToppings = Array.isArray(matchOptions.toppings) && matchOptions.toppings.length > 0;

    if (hasExplicitSize || hasExplicitSugar || hasExplicitIce || hasExplicitToppings) {
      let bestIdx = -1;
      let bestScore = -1;

      cart.forEach((item, idx) => {
        if (item.id !== productIdOrKey) return;
        let score = 0;

        if (hasExplicitSize) {
          const itemSize = (item.size || 'M').trim().toUpperCase();
          const targetSize = matchOptions.size!.trim().toUpperCase();
          if (itemSize === targetSize) score += 4;
          else score -= 4;
        }
        if (hasExplicitSugar) {
          const itemSugar = normalizeSugarForKey(item.sugar) || '100%';
          const targetSugar = normalizeSugarForKey(matchOptions.sugar);
          if (itemSugar === targetSugar) score += 2;
          else score -= 2;
        }
        if (hasExplicitIce) {
          const itemIce = normalizeIceForKey(item.ice) || '100% đá';
          const targetIce = normalizeIceForKey(matchOptions.ice);
          const itemNoteLower = (item.note || '').toLowerCase();
          if (itemIce === targetIce || itemNoteLower.includes(targetIce)) score += 3;
          else score -= 3;
        }
        if (hasExplicitToppings) {
          const itemTops = new Set((item.toppings || []).map((t) => t.trim().toLowerCase()));
          const targetTops = matchOptions.toppings!.map((t) => t.trim().toLowerCase());
          const allMatch = targetTops.every((t) => itemTops.has(t));
          if (allMatch) score += 3;
          else score -= 3;
        }

        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      });

      if (bestIdx >= 0 && bestScore > 0) {
        return bestIdx;
      }
    }
  }

  return cart.findIndex((item) => item.id === productIdOrKey);
}

export interface AtomicApplyInput {
  currentTableId: string | null;
  currentCart: CartItem[];
  activeOrders: Map<string, CartItem[]>;
  products: Product[];
  tables: Table[];
  operations: PosAiOperation[];
}

export interface AtomicApplyOutput {
  ok: boolean;
  code: PosCommandErrorCode;
  message: string;
  nextTableId: string | null;
  nextTableName: string;
  nextCart: CartItem[];
  nextActiveOrders: Map<string, CartItem[]>;
  appliedCount: number;
}

/**
 * Thực thi nguyên tử (atomic) việc chuyển bàn + thêm/bớt nhiều món trên state POS.
 * Không phụ thuộc React async state nên loại bỏ hoàn toàn race condition khi chuyển bàn + add món.
 */
export function applyOperationsToTableCarts(input: AtomicApplyInput): AtomicApplyOutput {
  const { currentTableId, currentCart, activeOrders, products, tables, operations } = input;

  const nextActiveOrders = new Map<string, CartItem[]>();
  activeOrders.forEach((items, key) => {
    nextActiveOrders.set(key, items.map((it) => ({ ...it })));
  });

  if (currentTableId) {
    if (currentCart.length > 0) {
      nextActiveOrders.set(currentTableId, currentCart.map((it) => ({ ...it })));
    } else {
      nextActiveOrders.delete(currentTableId);
    }
  }

  let workingTableId = currentTableId;
  let workingCart: CartItem[] = workingTableId
    ? (nextActiveOrders.get(workingTableId) || []).map((it) => ({ ...it }))
    : currentCart.map((it) => ({ ...it }));

  const findTableByRef = (ref?: { id?: string; name?: string } | null): Table | undefined => {
    if (!ref) return undefined;
    return tables.find(
      (t) =>
        (ref.id && t.IDBAN === ref.id) ||
        (ref.name && String(t['Tên bàn'] || '').toLowerCase() === ref.name.toLowerCase())
    );
  };

  let appliedCount = 0;

  for (const op of operations) {
    if (op.targetTable) {
      const resolvedTbl = findTableByRef(op.targetTable);
      if (!resolvedTbl) {
        return {
          ok: false,
          code: 'TABLE_NOT_FOUND',
          message: `Không tìm thấy "${op.targetTable.name || op.targetTable.id}" trong danh sách bàn POS.`,
          nextTableId: currentTableId,
          nextTableName: '',
          nextCart: currentCart,
          nextActiveOrders: activeOrders,
          appliedCount: 0,
        };
      }

      if (resolvedTbl.IDBAN !== workingTableId) {
        if (workingTableId) {
          if (workingCart.length > 0) {
            nextActiveOrders.set(workingTableId, workingCart);
          } else {
            nextActiveOrders.delete(workingTableId);
          }
        }
        workingTableId = resolvedTbl.IDBAN;
        workingCart = (nextActiveOrders.get(workingTableId) || []).map((it) => ({ ...it }));
      }
    }

    if (op.action === 'select_table') {
      if (!workingTableId) {
        return {
          ok: false,
          code: 'NO_TABLE',
          message: 'Chưa xác định được bàn cần chuyển sang.',
          nextTableId: currentTableId,
          nextTableName: '',
          nextCart: currentCart,
          nextActiveOrders: activeOrders,
          appliedCount: 0,
        };
      }
      appliedCount += 1;
      continue;
    }

    if (!workingTableId) {
      return {
        ok: false,
        code: 'NO_TABLE',
        message: 'Vui lòng chọn bàn trước khi thêm hoặc bớt món!',
        nextTableId: currentTableId,
        nextTableName: '',
        nextCart: currentCart,
        nextActiveOrders: activeOrders,
        appliedCount: 0,
      };
    }

    const opItems = Array.isArray(op.items) ? op.items : [];
    for (const item of opItems) {
      const qty = Math.max(1, Math.round(Number(item.quantity) || 1));

      if (op.action === 'add') {
        const product = products.find((p) => p.IDSP === item.productId);
        if (!product) {
          return {
            ok: false,
            code: 'PRODUCT_NOT_FOUND',
            message: `Không tìm thấy món "${item.productName || item.productId}" trong thực đơn POS.`,
            nextTableId: currentTableId,
            nextTableName: '',
            nextCart: currentCart,
            nextActiveOrders: activeOrders,
            appliedCount: 0,
          };
        }

        const category = product['Loại sản phẩm'] || '';
        const isFood = ['Ăn vặt', 'Bánh ngọt'].includes(category);
        const normalizedSize = isFood
          ? undefined
          : item.size?.trim().toUpperCase() === 'L'
          ? 'L'
          : 'M';
        const sizeAdjust = !isFood && normalizedSize === 'L' ? 5000 : 0;
        const basePrice = Number(product['Đơn giá']) || 0;

        const candidate: CartItem = {
          id: product.IDSP,
          name: product['Tên sản phẩm'],
          note: (item.note || '').trim(),
          image: product['Hình ảnh'] || '',
          price: basePrice + sizeAdjust,
          quantity: qty,
          unit: product['Đơn vị tính'] || 'Cái',
          category,
          size: normalizedSize,
          sugar: isFood ? undefined : item.sugar,
          ice: isFood ? undefined : item.ice,
          toppings: isFood ? undefined : item.toppings,
          printStatus: 'new',
          kitchenStatus: 'new',
          isSentToKitchen: false,
        };

        const newKey = buildCartVariantKey(candidate, isFood);
        const existingIdx = workingCart.findIndex(
          (c) => buildCartVariantKey(c, !c.category ? isFood : undefined) === newKey
        );

        if (existingIdx >= 0) {
          const existing = workingCart[existingIdx];
          workingCart[existingIdx] = {
            ...existing,
            quantity: (Number(existing.quantity) || 0) + qty,
            printStatus:
              existing.printStatus === 'printed' ? 'modified' : existing.printStatus || 'new',
          };
        } else {
          workingCart.push(candidate);
        }
        appliedCount += 1;
      } else if (op.action === 'remove') {
        const matchIdx = findMatchingCartItemIndex(workingCart, item.productId, {
          size: item.size,
          sugar: item.sugar,
          ice: item.ice,
          toppings: item.toppings,
          note: item.note,
        });

        if (matchIdx >= 0) {
          const currentQty = Number(workingCart[matchIdx].quantity) || 0;
          const nextQty = currentQty - qty;
          if (nextQty <= 0) {
            workingCart.splice(matchIdx, 1);
          } else {
            workingCart[matchIdx] = {
              ...workingCart[matchIdx],
              quantity: nextQty,
              printStatus:
                workingCart[matchIdx].printStatus === 'printed'
                  ? 'modified'
                  : workingCart[matchIdx].printStatus || 'new',
            };
          }
          appliedCount += 1;
        }
      }
    }
  }

  if (workingTableId) {
    if (workingCart.length > 0) {
      nextActiveOrders.set(workingTableId, workingCart);
    } else {
      nextActiveOrders.delete(workingTableId);
    }
  }

  const finalTableObj = tables.find((t) => t.IDBAN === workingTableId);

  return {
    ok: true,
    code: 'OK',
    message: 'Đã cập nhật đơn hàng thành công.',
    nextTableId: workingTableId,
    nextTableName: finalTableObj?.['Tên bàn'] || workingTableId || '',
    nextCart: workingCart,
    nextActiveOrders,
    appliedCount,
  };
}
