'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Trash, User, Gift, Plus, Minus, ChefHat, Tag, QrCode, AlertTriangle, Receipt, CheckCircle2, Clock, Utensils } from 'lucide-react';
import { formatCurrency } from '../utils/formatters';
import type { CartItem } from '../types/pos';
import { Customer } from '@/app/(dashboard)/khachhang/types/customer';
import { getLabelSettings } from '@/lib/settings/labelSettings';
import { printOrderLabels } from '@/lib/printing/labelPrint';
import { PrintSelectionModal, PrintActionType } from './PrintSelectionModal';
import { printReceiptWithSettings } from '../utils/receiptPrint';
import toast from 'react-hot-toast';
import {
  POS_PRINT_LABELS_EVENT,
  POS_PRINT_RECEIPT_EVENT,
  respondPosPrintCommand,
} from '@/lib/pos/commandBus';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface CartSidebarProps {
  cart: CartItem[];
  subtotal: number;
  vat: number;
  total: number;
  customerDiscount: number;
  selectedTableId: string | null;
  selectedCustomer: Customer | null;
  selectedTableName?: string;
  employee?: string;
  sharedCartStatus?: string;
  canCheckout?: boolean;
  canUseKitchenPrint?: boolean;
  showClearConfirmation?: boolean;
  activeCashiersOnTable?: string[];
  posViewersCount?: number;
  onOpenClearConfirmation?: (show: boolean) => void;
  onRemoveFromCart: (productId: string) => void;
  onAdjustQuantity: (productId: string, amount: number) => void;
  onClearCart: () => void;
  onCheckout: () => void;
  onShowTableModal: () => void;
  onShowCustomerModal: () => void;
  onShowQRModal?: () => void;
  onShowNoteModal: (item: CartItem) => void;
  onSendToKitchen?: () => Promise<void> | void;
  onUpdateCartItemPrintStatus?: (itemIds: string[], status: 'printed' | 'new' | 'modified') => void;
  onUpdateCartItemKitchenStatus?: (itemIds: string[], status: 'sent' | 'new') => void;
}

export const CartSidebar: React.FC<CartSidebarProps> = ({
  cart,
  subtotal,
  vat,
  total,
  customerDiscount,
  selectedTableId,
  selectedCustomer,
  selectedTableName,
  employee = 'Thu ngân',
  sharedCartStatus = 'connected',
  canCheckout = true,
  canUseKitchenPrint = true,
  showClearConfirmation: controlledShowClearConfirmation,
  activeCashiersOnTable = [],
  posViewersCount = 0,
  onOpenClearConfirmation,
  onRemoveFromCart,
  onAdjustQuantity,
  onClearCart,
  onCheckout,
  onShowTableModal,
  onShowCustomerModal,
  onShowQRModal,
  onShowNoteModal,
  onSendToKitchen,
  onUpdateCartItemPrintStatus,
  onUpdateCartItemKitchenStatus
}) => {
  const [isSendingKitchen, setIsSendingKitchen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPrintingModal, setIsPrintingModal] = useState(false);
  const [internalShowClearConfirmation, setInternalShowClearConfirmation] = useState(false);
  const isClearConfirmationOpen = controlledShowClearConfirmation !== undefined
    ? controlledShowClearConfirmation
    : internalShowClearConfirmation;
  const setClearConfirmationOpen = useCallback((show: boolean) => {
    if (onOpenClearConfirmation) {
      onOpenClearConfirmation(show);
    } else {
      setInternalShowClearConfirmation(show);
    }
  }, [onOpenClearConfirmation]);

  const [sentKitchenSignature, setSentKitchenSignature] = useState<string | null>(null);
  const cartSignature = JSON.stringify(cart.map((item) => [item.id, item.quantity, item.note]));
  const isKitchenSent = sentKitchenSignature === cartSignature;
  const previousCartSignature = useRef(cartSignature);

  useEffect(() => {
    if (previousCartSignature.current !== cartSignature) {
      previousCartSignature.current = cartSignature;
      setSentKitchenSignature(null);
    }
  }, [cartSignature]);

  // Mở popup lựa chọn các món cần in tem / in hóa đơn (Mục #6)
  const handlePrintAllLabels = () => {
    if (cart.length === 0) return;
    setIsPrintModalOpen(true);
  };

  // Lắng nghe lệnh in từ Trợ lý AI Copilot (có trả ACK kết quả thật)
  useEffect(() => {
    const handleTriggerLabels = (e: Event) => {
      const requestId = (e as CustomEvent<{ requestId?: string }>)?.detail?.requestId;
      if (cart.length === 0) {
        const msg = 'Giỏ hàng trống, chưa có món để in tem!';
        toast.error(msg);
        respondPosPrintCommand(requestId, { ok: false, code: 'EMPTY_CART', message: msg });
        return;
      }
      setIsPrintModalOpen(true);
      respondPosPrintCommand(requestId, {
        ok: true,
        code: 'OK',
        message: 'Đã mở hộp thoại in tem nhãn ly cho các món trong giỏ.',
        currentItemCount: cart.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0),
      });
    };

    const handleTriggerReceipt = (e: Event) => {
      const requestId = (e as CustomEvent<{ requestId?: string }>)?.detail?.requestId;
      if (cart.length === 0) {
        const msg = 'Giỏ hàng trống, chưa có món để in hóa đơn!';
        toast.error(msg);
        respondPosPrintCommand(requestId, { ok: false, code: 'EMPTY_CART', message: msg });
        return;
      }
      void handleConfirmPrintFromModal('receipt', cart)
        .then(() => {
          respondPosPrintCommand(requestId, {
            ok: true,
            code: 'OK',
            message: 'Đã gửi lệnh in hóa đơn thanh toán.',
          });
        })
        .catch((err) => {
          respondPosPrintCommand(requestId, {
            ok: false,
            code: 'EXECUTION_FAILED',
            message: err instanceof Error ? err.message : 'Không thể in hóa đơn lúc này.',
          });
        });
    };

    window.addEventListener(POS_PRINT_LABELS_EVENT, handleTriggerLabels);
    window.addEventListener(POS_PRINT_RECEIPT_EVENT, handleTriggerReceipt);

    return () => {
      window.removeEventListener(POS_PRINT_LABELS_EVENT, handleTriggerLabels);
      window.removeEventListener(POS_PRINT_RECEIPT_EVENT, handleTriggerReceipt);
    };
  }, [cart, selectedTableName, employee]);

  // Xử lý in từ Modal lựa chọn (Chỉ in tem, Chỉ in hóa đơn, hoặc In cả hai)
  const handleConfirmPrintFromModal = async (action: PrintActionType, selectedItems: CartItem[]) => {
    setIsPrintingModal(true);
    try {
      const orderInfo = {
        tableName: selectedTableName || 'Khách mang về',
        cashierName: employee,
        createdAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      };

      // 1. In tem nhãn dán ly cho các món được tích chọn
      if (action === 'labels' || action === 'both') {
        const res = await printOrderLabels(selectedItems, orderInfo, { forceAll: true });
        if (res.success) {
          toast.success(res.message);
          onUpdateCartItemPrintStatus?.(selectedItems.map((i) => i.id), 'printed');
        } else {
          toast.error(res.message);
        }
      }

      // 2. In hóa đơn bán hàng
      if (action === 'receipt' || action === 'both') {
        try {
          const receiptData = {
            receiptNumber: `H2-${Date.now().toString().slice(-6)}`,
            date: new Date(),
            cashier: employee || 'Thu ngân',
            customer: selectedCustomer ? selectedCustomer['Tên khách hàng'] : 'Khách lẻ',
            table: selectedTableName || 'Mang về',
            items: cart.map((i) => ({
              name: `${i.name}${i.size ? ` (${i.size})` : ''}`,
              quantity: i.quantity,
              price: i.price,
              total: i.price * i.quantity,
              notes: i.note,
            })),
            subtotal,
            discount: customerDiscount,
            total,
            paid: total,
            change: 0,
            notes: selectedCustomer ? `SĐT: ${selectedCustomer['Số điện thoại']}` : undefined,
          };
          await printReceiptWithSettings(receiptData, 'pos');
          toast.success('Đã gửi lệnh in hóa đơn thành công.');
        } catch (receiptErr) {
          console.error('Lỗi in hóa đơn từ popup:', receiptErr);
          toast.error('Không thể in hóa đơn.');
        }
      }

      setIsPrintModalOpen(false);
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi thực hiện in');
    } finally {
      setIsPrintingModal(false);
    }
  };

  // In riêng 1 con tem khi bấm vào icon Tag trên dòng sản phẩm (Mục #6)
  const handlePrintSingleItemLabel = async (item: CartItem) => {
    try {
      const res = await printOrderLabels(
        [item],
        {
          tableName: selectedTableName || 'Khách mang về',
          cashierName: employee,
          createdAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        },
        { forceAll: true }
      );
      if (res.success) {
        toast.success(res.message);
        onUpdateCartItemPrintStatus?.([item.id], 'printed');
      } else {
        toast.error(res.message);
      }
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi in tem');
    }
  };

  // Gửi order sang khu bếp / quầy pha chế (Mục #1)
  const handleSendKitchen = async () => {
    if (!onSendToKitchen) return;
    setIsSendingKitchen(true);
    try {
      await onSendToKitchen();
      setSentKitchenSignature(cartSignature);
      onUpdateCartItemKitchenStatus?.(cart.map((i) => i.id), 'sent');
      toast.success(`Đã gửi ${cart.length} món bàn ${selectedTableName || ''} đến quầy pha chế!`);

      // Tự động in tem nhãn nếu cấu hình autoPrintOnKitchenSend đang bật
      const labelSettings = getLabelSettings();
      if (labelSettings.enabled && labelSettings.autoPrintOnKitchenSend && cart.length > 0) {
        void printOrderLabels(
          cart,
          {
            tableName: selectedTableName || 'Bàn',
            cashierName: employee,
            createdAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          },
          { customSettings: labelSettings, forceAll: false }
        ).then((res) => {
          if (res.success) {
            onUpdateCartItemPrintStatus?.(cart.map((i) => i.id), 'printed');
          }
        });
      }
    } catch {
      // The POS hook already displays the server error to the cashier.
    } finally {
      setIsSendingKitchen(false);
    }
  };

  const handleClearCart = () => {
    if (cart.length === 0) return;
    setClearConfirmationOpen(true);
  };

  return (
    <div className="w-full h-full bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 flex flex-col min-h-0 overflow-hidden">
      {/* Cart Header - Khóa cứng ở đỉnh (shrink-0) */}
      <div className="p-2 sm:p-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between gap-1.5 mb-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-gray-800 dark:text-slate-100 flex items-center whitespace-nowrap">
              Giỏ hàng
              {cart.length > 0 && (
                <span className="ml-1.5 bg-blue-600 text-white text-xs px-1.5 py-0.5 rounded-full font-extrabold">
                  {cart.reduce((sum, item) => sum + item.quantity, 0)}
                </span>
              )}
            </h3>

            {/* Chỉ báo trạng thái kết nối realtime cố định kích thước chống nhảy layout */}
            <span
              className={`inline-flex items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 transition-colors duration-200 ${
                sharedCartStatus === 'conflict'
                  ? 'text-rose-700 bg-rose-50 border-rose-300'
                  : sharedCartStatus === 'offline'
                    ? 'text-gray-600 bg-gray-100 border-gray-300'
                    : sharedCartStatus === 'syncing' || sharedCartStatus === 'loading'
                      ? 'text-blue-700 bg-blue-50 border-blue-200'
                      : 'text-emerald-700 bg-emerald-50 border-emerald-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  sharedCartStatus === 'conflict'
                    ? 'bg-rose-600 animate-ping'
                    : sharedCartStatus === 'offline'
                      ? 'bg-gray-400'
                      : sharedCartStatus === 'syncing' || sharedCartStatus === 'loading'
                        ? 'bg-blue-500 animate-pulse'
                        : 'bg-emerald-500'
                }`}
              />
              <span>
                {sharedCartStatus === 'conflict'
                  ? 'Xung đột'
                  : sharedCartStatus === 'offline'
                    ? 'Ngoại tuyến'
                    : sharedCartStatus === 'syncing'
                      ? 'Đang lưu...'
                      : sharedCartStatus === 'loading'
                        ? 'Đang tải...'
                        : 'Trực tuyến'}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
            {/* Nút xem mã QR của bàn (Mục #11) */}
            {selectedTableId && selectedTableName !== 'Khách mua về' && onShowQRModal && (
              <button
                type="button"
                onClick={onShowQRModal}
                className="h-7 px-1.5 sm:px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 shadow-2xs"
                title="Xem và in mã QR bàn này"
              >
                <QrCode className="w-3 h-3 shrink-0" />
                <span>QR</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintAllLabels}
              disabled={cart.length === 0}
              className={`h-7 px-1.5 sm:px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                cart.length === 0
                  ? 'bg-gray-200 cursor-not-allowed text-gray-400'
                  : 'bg-purple-600 text-white hover:bg-purple-700 shadow-2xs'
              }`}
              title="In tem nhãn dán ly cho tất cả món"
            >
              <Tag className="w-3 h-3 shrink-0" />
              <span>In tem</span>
            </button>

            <button
              type="button"
              onClick={handleClearCart}
              disabled={cart.length === 0}
              className={`h-7 px-1.5 sm:px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                cart.length === 0
                  ? 'text-gray-300 bg-gray-100 cursor-not-allowed'
                  : 'text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-rose-200 active:scale-95'
              }`}
              title="Xóa toàn bộ món trong giỏ hàng"
            >
              <Trash className="w-3 h-3 shrink-0" />
              <span>Xóa</span>
            </button>
          </div>
        </div>

        {/* Table & Customer Quick Selector Row - Compact for Mobile & Tablet */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onShowTableModal}
            className="h-8 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[#9A3412] dark:text-amber-300 text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
            title="Chọn hoặc đổi bàn phục vụ"
          >
            <Utensils className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate max-w-[100px]">{selectedTableName || 'Chọn bàn'}</span>
          </button>

          <div className="flex-1 min-w-0">
            {selectedCustomer ? (
              <div className="h-8 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-lg px-2 flex items-center justify-between gap-1 text-xs">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span className="font-bold text-blue-800 dark:text-blue-200 truncate">
                    {selectedCustomer['Tên khách hàng']}
                  </span>
                  {customerDiscount > 0 && (
                    <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold shrink-0">
                      -{((customerDiscount / subtotal) * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onShowCustomerModal}
                  className="text-[11px] font-semibold text-blue-600 hover:underline shrink-0"
                >
                  Đổi
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onShowCustomerModal}
                className="w-full h-8 bg-gray-50 hover:bg-gray-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 flex items-center justify-between text-xs text-gray-600 dark:text-slate-300 transition-colors"
              >
                <span className="truncate">Khách lẻ</span>
                <span className="text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 shrink-0">
                  <User className="w-3 h-3" />
                  <span>Chọn KH</span>
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      <AlertDialog open={isClearConfirmationOpen} onOpenChange={setClearConfirmationOpen}>
        <AlertDialogContent>
          {(() => {
            const otherCashiers = activeCashiersOnTable.filter((name) => !employee || name !== employee);
            const hasOtherViewers = otherCashiers.length > 0 || posViewersCount > 1;

            return (
              <>
                <AlertDialogHeader>
                  <AlertDialogTitle className="flex items-center gap-2">
                    <Trash className="w-5 h-5 text-red-600" />
                    <span>Xóa toàn bộ giỏ hàng?</span>
                  </AlertDialogTitle>
                  <AlertDialogDescription className="space-y-3">
                    <p>
                      Bạn có chắc chắn muốn xóa {cart.reduce((sum, item) => sum + item.quantity, 0)} món
                      {selectedTableName ? ` của ${selectedTableName}` : ''}? Thao tác này sẽ đồng bộ và cập nhật tất cả thiết bị đang mở bàn.
                    </p>
                    {hasOtherViewers && (
                      <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 text-xs flex items-start gap-2.5 text-left">
                        <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-amber-950">Cảnh báo: Có thiết bị khác đang cùng mở bàn này!</p>
                          <p className="mt-1 text-amber-800">
                            {otherCashiers.length > 0
                              ? `Thu ngân đang cùng mở: ${otherCashiers.join(', ')}.`
                              : `Có ${posViewersCount} thiết bị POS đang cùng kết nối vào bàn này.`}
                            <br />
                            Nếu bạn xác nhận xóa, giỏ hàng của thiết bị còn lại cũng sẽ lập tức được dọn sạch về 0.
                          </p>
                        </div>
                      </div>
                    )}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Hủy</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-red-600 hover:bg-red-700"
                    onClick={() => {
                      onClearCart();
                      setClearConfirmationOpen(false);
                    }}
                  >
                    Xóa tất cả
                  </AlertDialogAction>
                </AlertDialogFooter>
              </>
            );
          })()}
        </AlertDialogContent>
      </AlertDialog>

      {/* Cart Items */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5 hide-scrollbar">
        {cart.length === 0 ? (
          <EmptyCart selectedTableName={selectedTableName} onShowTableModal={onShowTableModal} />
        ) : (
          cart.map((item) => (
            <CartItemCard
              key={item.id}
              item={item}
              isKitchenSent={isKitchenSent}
              onRemove={onRemoveFromCart}
              onAdjustQuantity={onAdjustQuantity}
              onShowNoteModal={onShowNoteModal}
              onPrintLabel={handlePrintSingleItemLabel}
            />
          ))
        )}
      </div>

      {/* Cart Summary - Khóa cứng ở đáy (shrink-0) */}
      {cart.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs p-2.5 sm:p-3 space-y-2 shrink-0">
          <CartSummary 
            subtotal={subtotal} 
            vat={vat} 
            total={total} 
            customerDiscount={customerDiscount}
          />

          <ActionButtons
            cart={cart}
            selectedTableId={selectedTableId}
            onCheckout={onCheckout}
            onShowTableModal={onShowTableModal}
            onSendToKitchen={handleSendKitchen}
            onPrintReceipt={() => void handleConfirmPrintFromModal('receipt', cart)}
            isSendingKitchen={isSendingKitchen}
            isKitchenSent={sentKitchenSignature === cartSignature}
            canCheckout={canCheckout}
            canUseKitchenPrint={canUseKitchenPrint}
            sharedCartStatus={sharedCartStatus}
          />
        </div>
      )}

      {/* Modal Xác nhận in tem & hóa đơn trước khi thực hiện (Mục #6) */}
      <PrintSelectionModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        cart={cart}
        tableName={selectedTableName}
        isPrinting={isPrintingModal}
        onConfirmPrint={handleConfirmPrintFromModal}
      />
    </div>
  );
};

const EmptyCart: React.FC<{ selectedTableName?: string; onShowTableModal: () => void }> = ({
  selectedTableName,
  onShowTableModal,
}) => (
  <div className="text-center py-8 lg:py-10 px-3">
    <div className="text-gray-400 mb-4">
      <svg className="w-12 h-12 lg:w-16 lg:h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1"
          d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
      </svg>
    </div>
    <p className="text-gray-500 mb-1.5 text-sm lg:text-base font-medium">Giỏ hàng đang trống</p>
    {selectedTableName && (
      <p className="text-xs text-slate-400 mb-4">
        Đang chọn <strong className="text-slate-600">{selectedTableName}</strong> — chọn món ở thực đơn để thêm
      </p>
    )}
    <Button
      onClick={onShowTableModal}
      variant="outline"
      className="text-sm touch-target"
    >
      {selectedTableName ? 'Đổi bàn phục vụ' : 'Chọn bàn để bắt đầu'}
    </Button>
  </div>
);

interface CartItemCardProps {
  item: CartItem;
  isKitchenSent?: boolean;
  onRemove: (productId: string) => void;
  onAdjustQuantity: (productId: string, amount: number) => void;
  onShowNoteModal: (item: CartItem) => void;
  onPrintLabel?: (item: CartItem) => void;
}

const CartItemCard: React.FC<CartItemCardProps> = ({
  item,
  isKitchenSent = false,
  onRemove,
  onAdjustQuantity,
  onShowNoteModal,
  onPrintLabel
}) => {
  const [localQuantity, setLocalQuantity] = React.useState(item.quantity);

  React.useEffect(() => {
    setLocalQuantity(item.quantity);
  }, [item.quantity]);

  const handleQuantityChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      setLocalQuantity(1);
      return;
    }
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setLocalQuantity(1);
      if (item.quantity !== 1) {
        onAdjustQuantity(item.id, 1 - item.quantity);
      }
      return;
    }
    const clamped = Math.min(99, parsed);
    setLocalQuantity(clamped);
    if (clamped !== item.quantity) {
      onAdjustQuantity(item.id, clamped - item.quantity);
    }
  };

  const handleQuantityBlur = () => {
    const safeQty = Math.max(1, Math.min(99, Number(localQuantity) || 1));
    if (safeQty !== localQuantity) {
      setLocalQuantity(safeQty);
    }
    if (safeQty !== item.quantity) {
      onAdjustQuantity(item.id, safeQty - item.quantity);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 p-2 sm:p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-all shadow-2xs">
      <div className="flex items-start gap-2">
        <div className="w-10 h-10 bg-slate-100 rounded-lg flex items-center justify-center shrink-0 overflow-hidden border border-slate-200/60">
          <img
            src={item.image || "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop&crop=center"}
            alt={item.name}
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.src = "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop&crop=center";
            }}
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-1 mb-1">
            <h4 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm line-clamp-2 break-words leading-tight flex-1">
              {item.name}
              {item.size && (
                <span className="ml-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 inline-block align-middle">
                  Size {item.size}
                </span>
              )}
            </h4>
            <span className="text-xs sm:text-sm font-bold text-theme-primary dark:text-amber-400 shrink-0 whitespace-nowrap ml-1.5 num-tabular">
              {formatCurrency(item.price * item.quantity)}
            </span>
          </div>

          {item.note && (
            <p className="text-[11px] text-stone-700 dark:text-slate-300 italic mb-1.5 break-words leading-tight bg-amber-50/70 dark:bg-slate-800 p-1.5 rounded-lg border border-amber-200/70 dark:border-slate-700">
              {item.note}
            </p>
          )}

          {/* Status Badges: Chỉ hiện badge "Đã in nhãn" khi đã in (ẩn badge xám "Chưa in tem" gây nhiễu) & trạng thái Gửi bếp */}
          <div className="flex flex-wrap items-center gap-1.5 my-1">
            {item.printStatus === 'printed' && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-[#9A3412] border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                <Tag className="w-2.5 h-2.5" />
                <span>Đã in nhãn</span>
              </span>
            )}

            {(isKitchenSent || item.kitchenStatus === 'sent' || item.isSentToKitchen) ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                <CheckCircle2 className="w-2.5 h-2.5" />
                <span>Đã gửi bếp</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                <Clock className="w-2.5 h-2.5" />
                <span>Chờ gửi bếp</span>
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-1 pt-0.5">
            <div className="text-[11px] text-slate-500 font-medium shrink-0 num-tabular">
              {formatCurrency(item.price)} × {item.quantity}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label={`Giảm số lượng ${item.name}`}
                onClick={() => onAdjustQuantity(item.id, -1)}
                className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors active:scale-95"
                title="Giảm 1"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>

              <input
                type="number"
                aria-label={`Số lượng ${item.name}`}
                value={localQuantity}
                onChange={handleQuantityChange}
                onBlur={handleQuantityBlur}
                className="w-9 h-7 sm:h-8 text-center text-xs font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-500 select-all num-tabular"
                min="1"
              />

              <button
                type="button"
                aria-label={`Tăng số lượng ${item.name}`}
                onClick={() => onAdjustQuantity(item.id, 1)}
                className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors active:scale-95"
                title="Tăng 1"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {onPrintLabel && (
                <button
                  type="button"
                  aria-label={`In tem cho ${item.name}`}
                  onClick={() => onPrintLabel(item)}
                  className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-amber-50 hover:bg-amber-100 text-[#9A3412] border border-amber-200 rounded-lg transition-colors active:scale-95"
                  title="In tem món này"
                >
                  <Tag className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                aria-label={`Ghi chú cho ${item.name}`}
                onClick={() => onShowNoteModal(item)}
                className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg transition-colors active:scale-95"
                title="Ghi chú topping"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>

              <button
                type="button"
                aria-label={`Xóa ${item.name} khỏi giỏ`}
                onClick={() => onRemove(item.id)}
                className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg transition-colors active:scale-95"
                title="Xóa món"
              >
                <Trash className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const CartSummary: React.FC<{
  subtotal: number;
  vat: number;
  total: number;
  customerDiscount: number;
}> = ({ subtotal, vat, total, customerDiscount }) => (
  <div className="space-y-1 sm:space-y-1.5 text-xs sm:text-sm num-tabular">
    <div className="flex justify-between items-center text-gray-600 dark:text-slate-400">
      <span className="truncate">Tạm tính:</span>
      <span className="font-medium shrink-0 ml-2">{formatCurrency(subtotal)}</span>
    </div>

    <div className="flex justify-between items-center text-gray-600 dark:text-slate-400">
      <span className="truncate">VAT ({subtotal > 0 ? Math.round((vat / subtotal) * 100) : 10}%):</span>
      <span className="font-medium shrink-0 ml-2">{formatCurrency(vat)}</span>
    </div>

    {customerDiscount > 0 && (
      <div className="flex justify-between items-center text-emerald-800 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200 text-xs">
        <div className="flex items-center min-w-0">
          <Gift className="w-3.5 h-3.5 mr-1 shrink-0 text-emerald-600" />
          <span className="font-semibold truncate">Ưu đãi:</span>
        </div>
        <div className="text-right shrink-0 ml-2 font-bold">
          -{formatCurrency(customerDiscount)}
        </div>
      </div>
    )}

    <div className="border-t border-gray-200 dark:border-slate-800 my-1"></div>

    <div className="flex justify-between items-center pt-0.5">
      <span className="font-bold text-sm sm:text-base text-gray-800 dark:text-slate-100">Tổng tiền:</span>
      <span className="font-black text-base sm:text-lg text-theme-primary dark:text-amber-400 tracking-tight">{formatCurrency(total)}</span>
    </div>
  </div>
);

const ActionButtons: React.FC<{
  cart: CartItem[];
  selectedTableId: string | null;
  onCheckout: () => void;
  onShowTableModal: () => void;
  onSendToKitchen?: () => Promise<void>;
  onPrintReceipt: () => void;
  isSendingKitchen: boolean;
  isKitchenSent: boolean;
  canCheckout?: boolean;
  canUseKitchenPrint?: boolean;
  sharedCartStatus?: string;
}> = ({
  cart,
  selectedTableId,
  onCheckout,
  onShowTableModal,
  onSendToKitchen,
  onPrintReceipt,
  isSendingKitchen,
  isKitchenSent,
  canCheckout = true,
  canUseKitchenPrint = true,
  sharedCartStatus = 'synced',
}) => {
  const handleCheckoutClick = () => {
    if (cart.length === 0 || !canCheckout) {
      return;
    } else if (!selectedTableId) {
      onShowTableModal();
    } else {
      onCheckout();
    }
  };

  const handleKitchenClick = () => {
    if (cart.length === 0) {
      return;
    } else if (!selectedTableId) {
      onShowTableModal();
    } else if (onSendToKitchen) {
      void onSendToKitchen();
    }
  };

  const isDisabled = cart.length === 0;
  const isCheckoutDisabled = isDisabled || !canCheckout;
  const needTable = !selectedTableId;

  const checkoutText = !canCheckout
    ? sharedCartStatus === 'conflict'
      ? 'Đang giải quyết xung đột...'
      : 'Đang mất kết nối...'
    : needTable
    ? 'Chọn bàn'
    : 'Thanh toán';

  return (
    <div className="space-y-1.5">
      {/* Cụm nút phụ: Gửi bếp & In hóa đơn tạm tính */}
      <div className={`grid ${canUseKitchenPrint && onSendToKitchen ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
        {canUseKitchenPrint && onSendToKitchen && (
          <Button
            type="button"
            onClick={handleKitchenClick}
            disabled={isDisabled || isSendingKitchen || isKitchenSent}
            className={`h-9 px-2 rounded-xl flex items-center justify-center gap-1.5 transition-all text-xs font-bold whitespace-nowrap min-w-0 ${
              isDisabled
                ? 'bg-gray-200 cursor-not-allowed text-gray-400'
                : isKitchenSent
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                : 'bg-orange-500 hover:bg-orange-600 text-white shadow-xs active:scale-[0.98]'
            }`}
            title={needTable ? 'Chọn bàn trước khi gửi bếp' : 'Gửi đơn xuống quầy pha chế'}
          >
            <ChefHat className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate whitespace-nowrap">
              {needTable
                ? 'Chọn bàn'
                : isSendingKitchen
                ? 'Đang gửi...'
                : isKitchenSent
                ? '✓ Đã gửi bếp'
                : 'Gửi bếp'}
            </span>
          </Button>
        )}

        <Button
          type="button"
          onClick={onPrintReceipt}
          disabled={isDisabled}
          variant="outline"
          className="h-9 px-2 rounded-xl flex items-center justify-center gap-1.5 border-purple-200 text-purple-700 hover:bg-purple-50 transition-all text-xs font-bold whitespace-nowrap min-w-0 shadow-2xs active:scale-[0.98]"
          title="In hóa đơn tạm tính cho khách"
        >
          <Receipt className="w-3.5 h-3.5 shrink-0 text-purple-600" />
          <span className="truncate whitespace-nowrap">In tạm tính</span>
        </Button>
      </div>

      {/* Nút Thanh toán chính */}
      <Button
        type="button"
        onClick={handleCheckoutClick}
        disabled={isCheckoutDisabled}
        title={!canCheckout ? 'Không thể thanh toán khi giỏ hàng chưa đồng bộ hoặc đang xung đột' : undefined}
        className={`w-full h-10 sm:h-11 px-3 rounded-xl flex items-center justify-center gap-2 transition-all font-bold text-xs sm:text-sm whitespace-nowrap min-w-0 shadow-md ${
          isCheckoutDisabled
            ? 'bg-blue-300 cursor-not-allowed text-gray-100'
            : 'bg-blue-600 hover:bg-blue-700 text-white active:scale-[0.99]'
        }`}
      >
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
            d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
        <span className="truncate whitespace-nowrap">{checkoutText}</span>
      </Button>
    </div>
  );
};
