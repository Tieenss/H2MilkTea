'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { X, Gift, ChevronDown, ChevronUp, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import authUtils from '@/utils/authUtils';
import { playDesktopChime } from '@/utils/notificationStore';
import { formatCurrency, formatInputCurrency, formatPoints, getNumericValue } from '../utils/formatters';
import { PAYMENT_TYPES } from '../utils/constants';
import { QRBankSelector, DEFAULT_STORE_BANK, DEFAULT_STORE_ACCOUNT_NUMBER, DEFAULT_STORE_ACCOUNT_NAME, type Bank } from './QRBankSelector';
import type { CartItem } from '../types/pos';
import { Customer } from '@/app/(dashboard)/khachhang/types/customer';
import { getCustomerTypeColor } from '@/app/(dashboard)/khachhang/utils/customerFormatters';
import { validateDiscountInput } from '@/utils/numberValidation';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';

interface CheckoutModalProps {
  cart: CartItem[];
  subtotal: number;
  vat: number;
  total: number;
  customerDiscount: number;
  selectedTableName: string;
  employee: string;
  selectedCustomer: Customer | null;
  onProcessPayment: (paymentData: any) => void;
  onSelectCustomer?: () => void;
  onClose: () => void;
}

const generateVietQRUrl = (bankCode: string, accountNumber: string, accountName: string, amount: number, description: string) => {
  const cleanBank = bankCode.replace(/\s+/g, '');
  const cleanDes = encodeURIComponent(description.slice(0, 50));
  // Sử dụng SePay VietQR Image Gateway với độ phân giải cao và tự động đối soát
  return `https://qr.sepay.vn/img?acc=${encodeURIComponent(accountNumber)}&bank=${encodeURIComponent(cleanBank)}&amount=${amount}&des=${cleanDes}`;
};

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  cart,
  subtotal,
  vat,
  total,
  customerDiscount,
  selectedTableName,
  employee,
  selectedCustomer,
  onProcessPayment,
  onSelectCustomer,
  onClose
}) => {
  const [formData, setFormData] = useState({
    customer: selectedCustomer ? selectedCustomer['Tên khách hàng'] : 'Khách lẻ',
    discount: 0,
    paidAmount: total,
    note: '',
    paymentType: 'Tiền mặt'
  });

  const [finalTotal, setFinalTotal] = useState(total);
  const [change, setChange] = useState(0);
  const [discountInputStr, setDiscountInputStr] = useState('0');
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showQRCode, setShowQRCode] = useState(false);
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [showOrderDetails, setShowOrderDetails] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const { isFeatureEnabled } = useFeatureFlags();
  const isCrmEnabled = isFeatureEnabled('module_crm') && isFeatureEnabled('pos_customer_Create');
  const availablePaymentTypes = isCrmEnabled
    ? PAYMENT_TYPES
    : PAYMENT_TYPES.filter((t) => t.value !== 'Ghi nợ');

  useEffect(() => {
    try {
      const userData = authUtils.getUserData();
      setIsAdminUser(userData?.['Phân quyền'] === 'Admin');
    } catch {
      setIsAdminUser(false);
    }
  }, []);

  // QR Code configuration (mặc định tài khoản quán để tab VietQR luôn hiển thị QR ngay lập tức)
  const [selectedBank, setSelectedBank] = useState<Bank | null>(DEFAULT_STORE_BANK);
  const [accountNumber, setAccountNumber] = useState(DEFAULT_STORE_ACCOUNT_NUMBER);
  const [accountName, setAccountName] = useState(DEFAULT_STORE_ACCOUNT_NAME);

  const paidAmountRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);

  // Check if device is mobile
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Update customer info when selectedCustomer changes
  useEffect(() => {
    if (selectedCustomer) {
      setFormData(prev => ({
        ...prev,
        customer: selectedCustomer['Tên khách hàng']
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        customer: 'Khách lẻ'
      }));
    }
  }, [selectedCustomer]);

  // Calculate final totals when discount changes
  useEffect(() => {
    const safeDiscount = Math.min(Math.max(0, total), Math.max(0, formData.discount));
    const newFinalTotal = Math.max(0, total - safeDiscount);
    setFinalTotal(newFinalTotal);

    if (['Chuyển khoản', 'VietQR', 'Thẻ'].includes(formData.paymentType)) {
      if (formData.paidAmount !== newFinalTotal) {
        setFormData(prev => ({ ...prev, paidAmount: newFinalTotal }));
      }
      if (paidAmountRef.current) {
        paidAmountRef.current.value = new Intl.NumberFormat('vi-VN').format(newFinalTotal);
        paidAmountRef.current.dataset.value = newFinalTotal.toString();
      }
      setChange(0);
    } else {
      const newChange = Math.max(0, formData.paidAmount - newFinalTotal);
      setChange(newChange);
    }
  }, [total, formData.discount, formData.paidAmount, formData.paymentType]);

  // Tự động nạp thông tin tài khoản ngân hàng quán từ cấu hình savedBankInfo hoặc CompanyInfo
  useEffect(() => {
    try {
      const savedBankStr = localStorage.getItem('savedBankInfo');
      if (savedBankStr) {
        const parsed = JSON.parse(savedBankStr);
        if (parsed?.bank && parsed?.accountNumber && parsed?.accountName) {
          setSelectedBank(parsed.bank);
          setAccountNumber(parsed.accountNumber);
          setAccountName(parsed.accountName);
          return;
        }
      }

      const savedInfoStr = localStorage.getItem('gigapos-company-info');
      if (savedInfoStr) {
        const savedInfo = JSON.parse(savedInfoStr);
        if (savedInfo.bankAccount && savedInfo.bankAccountHolder && savedInfo.bankName) {
          setAccountNumber(savedInfo.bankAccount);
          setAccountName(savedInfo.bankAccountHolder);
          setSelectedBank({
            id: 'saved-bank',
            name: savedInfo.bankName,
            code: savedInfo.bankName,
            bin: '',
            shortName: savedInfo.bankName,
            logo: '',
            transferSupported: 1,
            lookupSupported: 1,
          });
        }
      }
    } catch {}
  }, []);

  // Generate QR code when payment type changes to banking methods
  useEffect(() => {
    if (['Chuyển khoản', 'VietQR'].includes(formData.paymentType)) {
      if (selectedBank && accountNumber && accountName) {
        // Cú pháp chuẩn nhận diện tự động cho SePay Webhook: H2 <TênBàn>
        const cleanTable = selectedTableName.replace(/\s+/g, '');
        const description = `H2 ${cleanTable}`;
        const url = generateVietQRUrl(selectedBank.code, accountNumber, accountName, finalTotal, description);
        setQrCodeUrl(url);
        setShowQRCode(true);
      } else {
        setShowQRCode(false);
      }
    } else {
      setShowQRCode(false);
    }
  }, [formData.paymentType, finalTotal, selectedTableName, selectedBank, accountNumber, accountName]);

  const handleInputChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleDiscountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    setDiscountInputStr(rawValue);

    const validation = validateDiscountInput(rawValue, total);
    if (!validation.valid) {
      setDiscountError(validation.error || 'Giảm giá không hợp lệ!');
    } else {
      setDiscountError(null);
    }
    handleInputChange('discount', validation.value);
  };

  const handlePaidAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const amount = formatInputCurrency(e.target);
    handleInputChange('paidAmount', amount);
  };

  // Lắng nghe phím Escape để đóng modal thanh toán nhanh (web-design-guidelines)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProcessing, onClose]);

  const handleSetExactPaidAmount = (amount: number) => {
    const safeAmount = Math.max(0, Math.round(amount));
    if (paidAmountRef.current) {
      paidAmountRef.current.value = new Intl.NumberFormat('vi-VN').format(safeAmount);
      paidAmountRef.current.dataset.value = safeAmount.toString();
    }
    handleInputChange('paidAmount', safeAmount);
  };

  // Tính toán các mệnh giá tiền mặt VNĐ thực tế dựa trên finalTotal (Vừa đủ + 50k/100k/200k/500k)
  const smartVndDenominations = React.useMemo(() => {
    const base = Math.max(0, Math.ceil(finalTotal / 1000) * 1000);
    const candidates = [
      Math.ceil(base / 10000) * 10000,
      Math.ceil(base / 20000) * 20000,
      Math.ceil(base / 50000) * 50000,
      Math.ceil(base / 100000) * 100000,
      50000,
      100000,
      200000,
      500000,
    ];
    const uniqueAbove = Array.from(new Set(candidates.filter((v) => v > base))).sort((a, b) => a - b);
    return uniqueAbove.slice(0, 3);
  }, [finalTotal]);

  const handleQuickAmount = (percentage: number) => {
    const amount = Math.ceil(finalTotal * percentage / 1000) * 1000;
    handleSetExactPaidAmount(amount);
  };

  const handlePaymentTypeChange = (paymentType: string) => {
    handleInputChange('paymentType', paymentType);

    // Auto-set paid amount for non-cash payments
    if (['Chuyển khoản', 'VietQR', 'Thẻ'].includes(paymentType)) {
      handleInputChange('paidAmount', finalTotal);
      if (paidAmountRef.current) {
        paidAmountRef.current.value = new Intl.NumberFormat('vi-VN').format(finalTotal);
        paidAmountRef.current.dataset.value = finalTotal.toString();
      }
    } else if (paymentType === 'Ghi nợ') {
      // Mặc định khách nợ toàn bộ (0đ trả trước), thu ngân có thể nhập tiền cọc/trả trước nếu có
      handleInputChange('paidAmount', 0);
      if (paidAmountRef.current) {
        paidAmountRef.current.value = '0';
        paidAmountRef.current.dataset.value = '0';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isProcessing) return;

    const isDebt = formData.paymentType === 'Ghi nợ';

    // Validation (Non-blocking toast feedback instead of browser alert())
    if (isDebt) {
      if (!selectedCustomer || formData.customer === 'Khách lẻ') {
        toast.error('Vui lòng chọn khách hàng cụ thể trước khi thực hiện ghi nợ!');
        return;
      }
      if (formData.paidAmount > finalTotal) {
        toast.error('Số tiền trả trước không được vượt quá tổng hóa đơn khi ghi nợ!');
        return;
      }
      if (formData.paidAmount < 0) {
        toast.error('Số tiền trả trước không hợp lệ!');
        return;
      }
    } else if (formData.paidAmount < finalTotal) {
      toast.error('Số tiền khách trả không đủ so với tổng thanh toán!');
      paidAmountRef.current?.focus();
      return;
    }

    const discountCheck = validateDiscountInput(discountInputStr, total);
    if (!discountCheck.valid) {
      setDiscountError(discountCheck.error || 'Giảm giá không hợp lệ!');
      discountRef.current?.focus();
      return;
    }

    if (formData.discount < 0 || formData.discount > total) {
      setDiscountError('Giảm giá không hợp lệ!');
      return;
    }

    // Validation cho VietQR
    if (['Chuyển khoản', 'VietQR'].includes(formData.paymentType)) {
      if (!selectedBank || !accountNumber || !accountName) {
        toast.error('Vui lòng chọn ngân hàng và nhập đầy đủ thông tin tài khoản!');
        return;
      }
    }

    setIsProcessing(true);

    try {
      await onProcessPayment({
        customer: formData.customer,
        discount: formData.discount,
        customerDiscount,
        totalDiscount: customerDiscount + formData.discount,
        subtotal,
        vat,
        total: finalTotal,
        paidAmount: formData.paidAmount,
        change,
        note: formData.note,
        paymentType: formData.paymentType,
        debtAmount: isDebt ? Math.max(0, finalTotal - formData.paidAmount) : 0,
        isDebt,
        qrCodeUrl: showQRCode ? qrCodeUrl : null,
        bankInfo: selectedBank ? {
          bank: selectedBank,
          accountNumber,
          accountName
        } : null
      });
    } catch (error) {
      console.error('Payment error:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const vatPercent = subtotal > 0 ? Math.round((vat / subtotal) * 100) : 0;

  // Giả lập nhận Webhook chuyển khoản VietQR từ SePay (Độc quyền Admin khi Demo Bảo vệ Đồ án)
  const handleSimulateSePayWebhook = async () => {
    if (!isAdminUser || isProcessing) return;
    setIsProcessing(true);
    try {
      playDesktopChime();
      toast.success(
        `🎉 [SePay Webhook] Đã nhận chuyển khoản VietQR +${formatCurrency(finalTotal)} khớp tự động cho ${selectedTableName}!`,
        {
          duration: 5000,
          style: {
            background: '#ecfdf5',
            color: '#065f46',
            border: '2px solid #10b981',
            fontWeight: 'bold',
          },
        }
      );

      await onProcessPayment({
        customer: formData.customer,
        discount: formData.discount,
        customerDiscount,
        totalDiscount: customerDiscount + formData.discount,
        subtotal,
        vat,
        total: finalTotal,
        paidAmount: finalTotal,
        change: 0,
        note: formData.note ? `${formData.note} · [SePay Webhook Auto-Matched]` : '[SePay Webhook Auto-Matched]',
        paymentType: 'VietQR',
        debtAmount: 0,
        isDebt: false,
        qrCodeUrl: qrCodeUrl || null,
        bankInfo: selectedBank
          ? {
              bank: selectedBank,
              accountNumber,
              accountName,
            }
          : null,
      });
    } catch (err) {
      console.error('Lỗi giả lập SePay Webhook:', err);
    } finally {
      setIsProcessing(false);
    }
  };

  // Mobile Layout
  if (isMobile) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-end justify-center">
        <div className="bg-white rounded-t-2xl shadow-xl w-full max-h-[90vh] overflow-hidden mobile-modal animate-slide-in-bottom">
          {/* Mobile Header */}
          <div className="flex justify-between items-center p-4 border-b border-gray-200 bg-white sticky top-0 z-10">
            <div>
              <h2 className="text-lg font-bold text-gray-800">Thanh toán</h2>
              <p className="text-sm text-gray-600">
                {selectedTableName} • {employee}
              </p>
            </div>
            <Button
              onClick={onClose}
              variant="ghost"
              size="sm"
              className="text-gray-500 hover:text-gray-700 touch-target"
            >
              <X className="w-6 h-6" />
            </Button>
          </div>

          {/* Mobile Content */}
          <div className="overflow-y-auto max-h-[calc(90vh-80px)] pb-20">
            <form id="checkout-form-mobile" onSubmit={handleSubmit} className="space-y-4 p-4">
              {/* Order Summary - Collapsible */}
              <div className="bg-gray-50 rounded-lg border">
                <button
                  type="button"
                  onClick={() => setShowOrderDetails(!showOrderDetails)}
                  className="w-full p-3 flex justify-between items-center text-left"
                >
                  <span className="font-medium text-gray-800">
                    Chi tiết đơn hàng ({cart.length} món)
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-blue-600 font-semibold">
                      {formatCurrency(finalTotal)}
                    </span>
                    {showOrderDetails ? (
                      <ChevronUp className="w-4 h-4 text-gray-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-gray-500" />
                    )}
                  </div>
                </button>
                
                {showOrderDetails && (
                  <div className="p-3 pt-0 space-y-2 max-h-48 overflow-y-auto border-t border-gray-200">
                    {cart.map((item, index) => (
                      <div key={`${item.id}-${index}`} className="flex justify-between items-start py-2 text-sm">
                        <div className="flex-1 mr-2">
                          <p className="font-medium text-gray-800 break-words leading-tight">{item.name}</p>
                          {item.note && (
                            <p className="text-xs text-blue-600 italic break-words leading-tight">{item.note}</p>
                          )}
                          <p className="text-xs text-gray-500">
                            {formatCurrency(item.price)} × {item.quantity}
                          </p>
                        </div>
                        <p className="font-semibold text-gray-800 text-right">
                          {formatCurrency(item.price * item.quantity)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Customer Info */}
              {selectedCustomer && (
                <div className="bg-blue-50 p-3 rounded-lg border">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-blue-800 truncate">
                          {selectedCustomer['Tên khách hàng']}
                        </span>
                        <Badge className={`${getCustomerTypeColor(selectedCustomer['Loại khách hàng'])} text-xs flex-shrink-0`}>
                          {selectedCustomer['Loại khách hàng']}
                        </Badge>
                      </div>
                      <div className="text-xs text-blue-700 space-y-1">
                        <div>SĐT: {selectedCustomer['Số điện thoại']}</div>
                        <div>Điểm: {formatPoints(selectedCustomer['Điểm tích lũy'])}</div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={onSelectCustomer}
                      className="text-blue-600 hover:text-blue-700 h-8 w-8 p-0 touch-target flex-shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                  
                  {customerDiscount > 0 && (
                    <div className="mt-2 p-3 bg-gradient-to-r from-green-100 to-emerald-100 border border-green-200 rounded-lg">
                      <div className="flex items-center justify-between text-green-800">
                        <div className="flex items-center">
                          <Gift className="w-4 h-4 mr-2 text-green-600" />
                          <span className="font-medium">Ưu đãi {selectedCustomer?.['Loại khách hàng']}</span>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-green-700">-{formatCurrency(customerDiscount)}</div>
                          <div className="text-xs text-green-600">({((customerDiscount / subtotal) * 100).toFixed(0)}% giảm giá)</div>
                        </div>
                      </div>
                      {selectedCustomer?.['Ưu đãi hiện tại'] && (
                        <div className="mt-1 text-xs text-green-700 border-t border-green-200 pt-1">
                          <span className="font-medium">Ghi chú ưu đãi:</span> {selectedCustomer['Ưu đãi hiện tại']}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Totals Summary - Always visible */}
              <div className="bg-gray-50 p-3 rounded-lg space-y-2 border">
                <div className="flex justify-between text-gray-700 text-sm">
                  <span>Tổng tiền hàng:</span>
                  <span className="font-medium">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-gray-700 text-sm">
                  <span>VAT ({vatPercent}%):</span>
                  <span className="font-medium">{formatCurrency(vat)}</span>
                </div>
                {customerDiscount > 0 && (
                  <div className="flex justify-between text-green-600 text-sm">
                    <span>Ưu đãi khách hàng:</span>
                    <span className="font-medium">-{formatCurrency(customerDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-gray-700 text-sm">
                  <span>Giảm giá khác:</span>
                  <span className="font-medium text-red-600">
                    -{formatCurrency(formData.discount)}
                  </span>
                </div>
                <div className="border-t border-gray-200 pt-2">
                  <div className="flex justify-between font-bold text-lg text-gray-800">
                    <span>Tổng cộng:</span>
                    <span className="text-blue-600">
                      {formatCurrency(finalTotal)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Form */}
              <div className="space-y-4">
                {/* Customer Selection */}
                {isCrmEnabled && (
                  <div>
                    <Label className="text-sm font-medium text-gray-700 mb-2 block">
                      Khách hàng
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        value={formData.customer}
                        readOnly
                        className="flex-1 bg-gray-50 text-sm touch-target"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={onSelectCustomer}
                        className="px-3 touch-target flex-shrink-0"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" />
                        </svg>
                      </Button>
                    </div>
                  </div>
                )}

                {/* Payment Type */}
                <div>
                  <Label htmlFor="paymentType" className="text-sm font-medium text-gray-700">
                    Loại thanh toán
                  </Label>
                  <select
                    id="paymentType"
                    value={formData.paymentType}
                    onChange={(e) => handlePaymentTypeChange(e.target.value)}
                    className="mt-1 w-full px-3 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-900 touch-target"
                  >
                    {availablePaymentTypes.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                    <option value="VietQR">VietQR</option>
                  </select>
                </div>

                {/* Bank Selector */}
                {['Chuyển khoản', 'VietQR'].includes(formData.paymentType) && (
                  <div className="bg-blue-50 p-3 rounded-lg">
                    <QRBankSelector
                      selectedBank={selectedBank}
                      accountNumber={accountNumber}
                      accountName={accountName}
                      onBankChange={setSelectedBank}
                      onAccountNumberChange={setAccountNumber}
                      onAccountNameChange={setAccountName}
                    />
                  </div>
                )}

                {/* Additional Discount */}
                <div>
                  <Label htmlFor="discount" className="text-sm font-medium text-gray-700">
                    Giảm giá thêm (VNĐ)
                  </Label>
                  <Input
                    ref={discountRef}
                    id="discount"
                    type="text"
                    inputMode="decimal"
                    value={discountInputStr}
                    onChange={handleDiscountChange}
                    placeholder="0"
                    className={`mt-1 touch-target ${discountError ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                  />
                  {discountError && (
                    <p role="alert" className="text-xs text-red-600 mt-1 font-medium">
                      {discountError}
                    </p>
                  )}
                </div>

                {/* Paid Amount */}
                <div>
                  <Label htmlFor="paidAmount" className="text-sm font-medium text-gray-700">
                    {formData.paymentType === 'Ghi nợ' ? 'Khách trả trước (VNĐ)' : 'Khách trả (VNĐ)'}
                  </Label>
                  <Input
                    ref={paidAmountRef}
                    id="paidAmount"
                    type="text"
                    defaultValue={formData.paymentType === 'Ghi nợ' ? '0' : new Intl.NumberFormat('vi-VN').format(total)}
                    onChange={handlePaidAmountChange}
                    className="mt-1 touch-target"
                    data-value={formData.paymentType === 'Ghi nợ' ? 0 : total}
                    disabled={['Chuyển khoản', 'VietQR', 'Thẻ'].includes(formData.paymentType)}
                  />

                  {/* Quick Amount Buttons for Debt */}
                  {formData.paymentType === 'Ghi nợ' && (
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          handleInputChange('paidAmount', 0);
                          if (paidAmountRef.current) {
                            paidAmountRef.current.value = '0';
                            paidAmountRef.current.dataset.value = '0';
                          }
                        }}
                        className="text-xs touch-target bg-amber-50 text-amber-800 border-amber-300"
                      >
                        Nợ 100% (0đ)
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const half = Math.round(finalTotal / 2000) * 1000;
                          handleInputChange('paidAmount', half);
                          if (paidAmountRef.current) {
                            paidAmountRef.current.value = new Intl.NumberFormat('vi-VN').format(half);
                            paidAmountRef.current.dataset.value = half.toString();
                          }
                        }}
                        className="text-xs touch-target"
                      >
                        Trả 50%
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          handleInputChange('paidAmount', finalTotal);
                          if (paidAmountRef.current) {
                            paidAmountRef.current.value = new Intl.NumberFormat('vi-VN').format(finalTotal);
                            paidAmountRef.current.dataset.value = finalTotal.toString();
                          }
                        }}
                        className="text-xs touch-target"
                      >
                        Trả đủ
                      </Button>
                    </div>
                  )}

                  {/* Smart Vietnamese Cash Denomination Buttons (Mobile) */}
                  {formData.paymentType === 'Tiền mặt' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 num-tabular">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleSetExactPaidAmount(finalTotal)}
                        className="text-xs font-bold touch-target border-amber-300 bg-amber-50/70 text-[#9A3412]"
                      >
                        Vừa đủ ({Math.round(finalTotal / 1000)}k)
                      </Button>
                      {smartVndDenominations.map((denom) => (
                        <Button
                          key={denom}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleSetExactPaidAmount(denom)}
                          className="text-xs font-semibold touch-target"
                        >
                          {denom.toLocaleString('vi-VN')}đ
                        </Button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Debt Summary Box */}
                {formData.paymentType === 'Ghi nợ' && (
                  <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg space-y-2">
                    <div className="flex justify-between items-center text-sm font-medium text-amber-900">
                      <span>Số tiền ghi nợ cho đơn:</span>
                      <span className="text-base font-bold text-amber-700">
                        {formatCurrency(Math.max(0, finalTotal - formData.paidAmount))}
                      </span>
                    </div>
                    {(!selectedCustomer || formData.customer === 'Khách lẻ') ? (
                      <div className="text-xs text-red-600 bg-red-50 p-2 rounded border border-red-200 flex items-center justify-between">
                        <span>⚠️ Cần chọn khách hàng để ghi nợ</span>
                        <Button type="button" size="sm" variant="outline" className="h-6 text-xs bg-white text-red-700 border-red-300 px-2" onClick={onSelectCustomer}>
                          Chọn khách
                        </Button>
                      </div>
                    ) : (
                      <div className="text-xs text-amber-800 pt-1 border-t border-amber-200 flex justify-between">
                        <span>Khách: <strong>{selectedCustomer['Tên khách hàng']}</strong></span>
                        <span>Nợ cũ: <strong>{formatCurrency(Number(selectedCustomer['Công nợ']) || 0)}</strong></span>
                      </div>
                    )}
                  </div>
                )}

                {/* Change Amount */}
                {formData.paymentType === 'Tiền mặt' && (
                  <div className="bg-blue-50 p-3 rounded-lg">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-medium text-gray-700">
                        Tiền thừa:
                      </span>
                      <span className="text-lg font-bold text-blue-600">
                        {formatCurrency(change)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <Label htmlFor="note" className="text-sm font-medium text-gray-700">
                    Ghi chú
                  </Label>
                  <Textarea
                    id="note"
                    value={formData.note}
                    onChange={(e) => handleInputChange('note', e.target.value)}
                    rows={3}
                    className="mt-1 touch-target resize-none"
                    placeholder="Nhập ghi chú..."
                  />
                </div>

                {/* QR Code - Collapsible */}
                {showQRCode && (
                  <details className="bg-white border border-gray-200 rounded-lg">
                    <summary className="p-3 cursor-pointer font-medium text-gray-800 flex justify-between items-center touch-target">
                      <span className="flex items-center gap-2">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                            d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" />
                        </svg>
                        Mã QR thanh toán
                      </span>
                      <ChevronDown className="w-4 h-4 text-gray-500" />
                    </summary>
                    
                    <div className="p-3 text-center border-t">
                      <div className="mb-4">
                        <img
                          src={qrCodeUrl}
                          alt="VietQR Code"
                          className="mx-auto max-w-full h-auto rounded"
                          style={{ maxHeight: '250px' }}
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            e.currentTarget.nextElementSibling?.classList.remove('hidden');
                          }}
                        />
                        <div className="hidden">
                          <div className="text-red-500 mb-2">
                            <svg className="w-8 h-8 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.5 0L4.268 18.5c-.77.833.192 2.5 1.732 2.5z" />
                            </svg>
                            Không thể tải mã QR
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 text-sm">
                        <div className="bg-gray-50 p-2 rounded text-xs">
                          <p className="font-medium text-gray-800">
                            Số tiền: <span className="text-blue-600">{formatCurrency(finalTotal)}</span>
                          </p>
                          {selectedBank && (
                            <>
                              <div className="flex items-center justify-center gap-2 mt-1">
                                <img
                                  src={selectedBank.logo}
                                  alt={selectedBank.shortName}
                                  className="w-4 h-4 object-contain"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                                <span className="font-medium">{selectedBank.shortName}</span>
                              </div>
                              <p className="text-gray-600 text-xs">STK: {accountNumber}</p>
                              <p className="text-gray-600 text-xs">Tên TK: {accountName}</p>
                            </>
                          )}
                        </div>

                        <div className="text-xs text-gray-500 space-y-1">
                          <p>• Quét mã QR bằng app ngân hàng</p>
                          <p>• Kiểm tra thông tin và xác nhận</p>
                          <p>• Thông báo cho nhân viên sau khi chuyển khoản</p>
                        </div>
                      </div>

                      {/* Refresh QR Button & Admin SePay Simulation */}
                      <div className="mt-3 flex flex-col gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (selectedBank && accountNumber && accountName) {
                              const description = `Thanh toan ban ${selectedTableName} - ${new Date().toLocaleString('vi-VN')}`;
                              const url = generateVietQRUrl(selectedBank.code, accountNumber, accountName, finalTotal, description);
                              setQrCodeUrl(url);
                            }
                          }}
                          className="text-xs touch-target"
                        >
                          <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                          </svg>
                          Làm mới QR
                        </Button>

                        {isAdminUser && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isProcessing}
                            onClick={handleSimulateSePayWebhook}
                            className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold touch-target"
                          >
                            <Zap className="w-3.5 h-3.5 mr-1 fill-current" />
                            Giả lập nhận tiền SePay (Demo Admin)
                          </Button>
                        )}
                      </div>
                    </div>
                  </details>
                )}
              </div>
            </form>
          </div>

          {/* Fixed Action Buttons at bottom */}
          <div className="fixed bottom-0 left-0 right-0 bg-white p-4 border-t flex gap-3 safe-area-bottom">
            <Button
              type="button"
              onClick={onClose}
              variant="outline"
              disabled={isProcessing}
              className="flex-1 touch-target"
            >
              Hủy
            </Button>
            <Button
              type="submit"
              form="checkout-form-mobile"
              disabled={
                isProcessing ||
                Boolean(discountError) ||
                (formData.paymentType === 'Ghi nợ'
                  ? (!selectedCustomer || formData.customer === 'Khách lẻ' || formData.paidAmount > finalTotal)
                  : formData.paidAmount < finalTotal)
              }
              className={`flex-2 flex items-center justify-center gap-2 touch-target ${isProcessing
                ? 'bg-blue-400 cursor-not-allowed'
                : formData.paymentType === 'Ghi nợ'
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
            >
              {isProcessing ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  <span>Đang xử lý...</span>
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                      d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                  <span>
                    {formData.paymentType === 'Ghi nợ'
                      ? `Xác nhận ghi nợ (${formatCurrency(Math.max(0, finalTotal - formData.paidAmount))})`
                      : 'Xác nhận thanh toán'}
                  </span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Desktop Layout
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-6xl max-h-[95vh] overflow-hidden">
        {/* Header */}
        <div className="flex justify-between items-center p-6 border-b border-gray-200">
          <div>
            <h2 className="text-2xl font-bold text-gray-800">Thanh toán</h2>
            <p className="text-gray-600 mt-1">
              Bàn: <span className="font-semibold">{selectedTableName}</span> |
              Nhân viên: <span className="font-semibold">{employee}</span>
            </p>
          </div>
          <Button
            onClick={onClose}
            variant="ghost"
            size="sm"
            className="text-gray-500 hover:text-gray-700"
          >
            <X className="w-6 h-6" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col xl:flex-row max-h-[calc(92vh-85px)] overflow-y-auto">
          {/* Left: Order Summary */}
          <div className="xl:w-1/3 p-6 border-r border-gray-200">
            <h3 className="font-semibold text-gray-800 mb-4">Chi tiết đơn hàng</h3>

           {/* Items List */}
           <div className="space-y-2 max-h-64 overflow-y-auto mb-4">
             {cart.map((item, index) => (
               <div key={`${item.id}-${index}`} className="flex justify-between items-center py-2 border-b border-gray-100">
                 <div className="flex-1">
                   <p className="font-medium text-gray-800 text-sm">
                     {item.name}
                   </p>
                   {item.note && (
                     <p className="text-xs text-blue-600 italic">
                       {item.note}
                     </p>
                   )}
                   <p className="text-xs text-gray-500">
                     {formatCurrency(item.price)} × {item.quantity}
                   </p>
                 </div>
                 <div className="text-right">
                   <p className="font-semibold text-gray-800">
                     {formatCurrency(item.price * item.quantity)}
                   </p>
                 </div>
               </div>
             ))}
           </div>

           {/* Customer Info */}
           {selectedCustomer && (
             <div className="mb-4 p-3 bg-blue-50 rounded-lg border">
               <div className="flex items-center justify-between mb-2">
                 <div className="flex items-center gap-2">
                   <span className="font-medium text-blue-800">
                     {selectedCustomer['Tên khách hàng']}
                   </span>
                   <Badge className={getCustomerTypeColor(selectedCustomer['Loại khách hàng'])}>
                     {selectedCustomer['Loại khách hàng']}
                   </Badge>
                 </div>
                 <Button
                   type="button"
                   variant="ghost"
                   size="sm"
                   onClick={onSelectCustomer}
                   className="text-blue-600 hover:text-blue-700 h-6 w-6 p-0"
                 >
                   <X className="w-4 h-4" />
                 </Button>
               </div>
               
               <div className="grid grid-cols-2 gap-2 text-xs text-blue-700">
                 <div>
                   <span>SĐT: {selectedCustomer['Số điện thoại']}</span>
                 </div>
                 <div>
                   <span>Điểm: {formatPoints(selectedCustomer['Điểm tích lũy'])}</span>
                 </div>
               </div>

               {customerDiscount > 0 && (
                 <div className="mt-2 p-2 bg-green-100 rounded text-sm">
                   <div className="flex items-center text-green-800">
                     <Gift className="w-4 h-4 mr-1" />
                     <span>Ưu đãi: -{formatCurrency(customerDiscount)} ({((customerDiscount / subtotal) * 100).toFixed(0)}%)</span>
                   </div>
                 </div>
               )}
             </div>
           )}

           {/* Totals Summary */}
           <div className="bg-gray-50 p-4 rounded-lg space-y-3">
             <div className="flex justify-between text-gray-700">
               <span>Tổng tiền hàng:</span>
               <span className="font-medium">{formatCurrency(subtotal)}</span>
             </div>
             <div className="flex justify-between text-gray-700">
               <span>VAT ({vatPercent}%):</span>
               <span className="font-medium">{formatCurrency(vat)}</span>
             </div>
             {customerDiscount > 0 && (
               <div className="flex justify-between text-green-600">
                 <span>Ưu đãi khách hàng:</span>
                 <span className="font-medium">-{formatCurrency(customerDiscount)}</span>
               </div>
             )}
             <div className="flex justify-between text-gray-700">
               <span>Giảm giá khác:</span>
               <span className="font-medium text-red-600">
                 -{formatCurrency(formData.discount)}
               </span>
             </div>
             <div className="border-t border-gray-200 pt-3">
               <div className="flex justify-between font-bold text-lg text-gray-800">
                 <span>Tổng cộng:</span>
                 <span className="text-blue-600">
                   {formatCurrency(finalTotal)}
                 </span>
               </div>
             </div>
           </div>
         </div>

         {/* Middle: Payment Form */}
         <div className="xl:w-1/3 p-6 border-r border-gray-200">
           <h3 className="font-semibold text-gray-800 mb-4">Thông tin thanh toán</h3>

           <div className="space-y-4">
             {/* Customer Selection */}
             {isCrmEnabled && (
               <div>
                 <Label className="text-sm font-medium text-gray-700 mb-2 block">
                   Khách hàng
                 </Label>
                 <div className="flex gap-2">
                   <Input
                     type="text"
                     value={formData.customer}
                     readOnly
                     className="flex-1 bg-gray-50"
                   />
                   <Button
                     type="button"
                     variant="outline"
                     onClick={onSelectCustomer}
                     className="px-3"
                   >
                     <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" />
                     </svg>
                   </Button>
                 </div>
               </div>
             )}

             {/* Payment Type */}
             <div>
               <Label htmlFor="paymentType" className="text-sm font-medium text-gray-700">
                 Loại thanh toán
               </Label>
               <select
                 id="paymentType"
                 value={formData.paymentType}
                 onChange={(e) => handlePaymentTypeChange(e.target.value)}
                 className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-900"
               >
                 {availablePaymentTypes.map((type) => (
                   <option key={type.value} value={type.value}>
                     {type.label}
                   </option>
                 ))}
                 <option value="VietQR">VietQR</option>
               </select>
             </div>

             {/* Bank Selector - Chỉ hiển thị khi chọn VietQR hoặc Chuyển khoản */}
             {['Chuyển khoản', 'VietQR'].includes(formData.paymentType) && (
               <div className="bg-blue-50 p-4 rounded-lg">
                 <QRBankSelector
                   selectedBank={selectedBank}
                   accountNumber={accountNumber}
                   accountName={accountName}
                   onBankChange={setSelectedBank}
                   onAccountNumberChange={setAccountNumber}
                   onAccountNameChange={setAccountName}
                 />
               </div>
             )}

             {/* Additional Discount */}
             <div>
               <Label htmlFor="discount" className="text-sm font-medium text-gray-700">
                 Giảm giá thêm (VNĐ)
               </Label>
               <Input
                 ref={discountRef}
                 id="discount"
                 type="text"
                 inputMode="decimal"
                 value={discountInputStr}
                 onChange={handleDiscountChange}
                 placeholder="0"
                 className={`mt-1 ${discountError ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
               />
               {discountError && (
                 <p role="alert" className="text-xs text-red-600 mt-1 font-medium">
                   {discountError}
                 </p>
               )}
             </div>

             {/* Paid Amount */}
             <div>
               <Label htmlFor="paidAmount" className="text-sm font-medium text-gray-700">
                 {formData.paymentType === 'Ghi nợ' ? 'Khách trả trước (VNĐ)' : 'Khách trả (VNĐ)'}
               </Label>
               <Input
                 ref={paidAmountRef}
                 id="paidAmount"
                 type="text"
                 defaultValue={formData.paymentType === 'Ghi nợ' ? '0' : new Intl.NumberFormat('vi-VN').format(total)}
                 onChange={handlePaidAmountChange}
                 className="mt-1"
                 data-value={formData.paymentType === 'Ghi nợ' ? 0 : total}
                 disabled={['Chuyển khoản', 'VietQR', 'Thẻ'].includes(formData.paymentType)}
               />

               {/* Quick Amount Buttons for Debt */}
               {formData.paymentType === 'Ghi nợ' && (
                 <div className="flex gap-2 mt-2">
                   <Button
                     type="button"
                     variant="outline"
                     size="sm"
                     onClick={() => {
                       handleInputChange('paidAmount', 0);
                       if (paidAmountRef.current) {
                         paidAmountRef.current.value = '0';
                         paidAmountRef.current.dataset.value = '0';
                       }
                     }}
                     className="flex-1 text-xs bg-amber-50 text-amber-800 border-amber-300"
                   >
                     Nợ 100% (0đ)
                   </Button>
                   <Button
                     type="button"
                     variant="outline"
                     size="sm"
                     onClick={() => {
                       const half = Math.round(finalTotal / 2000) * 1000;
                       handleInputChange('paidAmount', half);
                       if (paidAmountRef.current) {
                         paidAmountRef.current.value = new Intl.NumberFormat('vi-VN').format(half);
                         paidAmountRef.current.dataset.value = half.toString();
                       }
                     }}
                     className="flex-1 text-xs"
                   >
                     Trả 50%
                   </Button>
                   <Button
                     type="button"
                     variant="outline"
                     size="sm"
                     onClick={() => {
                       handleInputChange('paidAmount', finalTotal);
                       if (paidAmountRef.current) {
                         paidAmountRef.current.value = new Intl.NumberFormat('vi-VN').format(finalTotal);
                         paidAmountRef.current.dataset.value = finalTotal.toString();
                       }
                     }}
                     className="flex-1 text-xs"
                   >
                     Trả đủ
                   </Button>
                 </div>
               )}

               {/* Smart Vietnamese Cash Denomination Buttons (Desktop) */}
               {formData.paymentType === 'Tiền mặt' && (
                 <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 num-tabular">
                   <Button
                     type="button"
                     variant="outline"
                     size="sm"
                     onClick={() => handleSetExactPaidAmount(finalTotal)}
                     className="text-xs font-bold border-amber-300 bg-amber-50/70 text-[#9A3412] hover:bg-amber-100"
                   >
                     Vừa đủ ({Math.round(finalTotal / 1000)}k)
                   </Button>
                   {smartVndDenominations.map((denom) => (
                     <Button
                       key={denom}
                       type="button"
                       variant="outline"
                       size="sm"
                       onClick={() => handleSetExactPaidAmount(denom)}
                       className="text-xs font-semibold"
                     >
                       {denom.toLocaleString('vi-VN')}đ
                     </Button>
                   ))}
                 </div>
               )}
             </div>

             {/* Change Amount - Only show for cash payments */}
             {formData.paymentType === 'Tiền mặt' && (
               <div className="bg-blue-50 p-3 rounded-lg">
                 <div className="flex justify-between items-center">
                   <span className="text-sm font-medium text-gray-700">
                     Tiền thừa:
                   </span>
                   <span className="text-lg font-bold text-blue-600">
                     {formatCurrency(change)}
                   </span>
                 </div>
               </div>
             )}

             {/* Debt Summary Box for Desktop */}
             {formData.paymentType === 'Ghi nợ' && (
               <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg space-y-2">
                 <div className="flex justify-between items-center text-sm font-medium text-amber-900">
                   <span>Số tiền ghi nợ cho đơn:</span>
                   <span className="text-base font-bold text-amber-700">
                     {formatCurrency(Math.max(0, finalTotal - formData.paidAmount))}
                   </span>
                 </div>
                 {(!selectedCustomer || formData.customer === 'Khách lẻ') ? (
                   <div className="text-xs text-red-600 bg-red-50 p-2 rounded border border-red-200 flex items-center justify-between">
                     <span>⚠️ Cần chọn khách hàng cụ thể để ghi nợ</span>
                     <Button type="button" size="sm" variant="outline" className="h-6 text-xs bg-white text-red-700 border-red-300 px-2" onClick={onSelectCustomer}>
                       Chọn khách
                     </Button>
                   </div>
                 ) : (
                   <div className="text-xs text-amber-800 pt-1 border-t border-amber-200 flex justify-between">
                     <span>Khách: <strong>{selectedCustomer['Tên khách hàng']}</strong></span>
                     <span>Nợ cũ: <strong>{formatCurrency(Number(selectedCustomer['Công nợ']) || 0)}</strong></span>
                   </div>
                 )}
               </div>
             )}

             {/* Notes */}
             <div>
               <Label htmlFor="note" className="text-sm font-medium text-gray-700">
                 Ghi chú
               </Label>
               <Textarea
                 id="note"
                 value={formData.note}
                 onChange={(e) => handleInputChange('note', e.target.value)}
                 rows={3}
                 className="mt-1"
                 placeholder="Nhập ghi chú..."
               />
             </div>
           </div>

           {/* Action Buttons */}
           <div className="flex justify-end space-x-3 mt-6 pt-6 border-t border-gray-200">
             <Button
               type="button"
               onClick={onClose}
               variant="outline"
               disabled={isProcessing}
             >
               Hủy
             </Button>
             <Button
               type="submit"
               disabled={
                 isProcessing ||
                 Boolean(discountError) ||
                 (formData.paymentType === 'Ghi nợ'
                   ? (!selectedCustomer || formData.customer === 'Khách lẻ' || formData.paidAmount > finalTotal)
                   : formData.paidAmount < finalTotal)
               }
               className={`flex items-center justify-center gap-2 ${isProcessing
                 ? 'bg-blue-400 cursor-not-allowed'
                 : formData.paymentType === 'Ghi nợ'
                   ? 'bg-amber-600 hover:bg-amber-700 text-white'
                   : 'bg-blue-600 hover:bg-blue-700 text-white'
                 }`}
             >
               {isProcessing ? (
                 <>
                   <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                   <span>Đang xử lý...</span>
                 </>
               ) : (
                 <>
                   <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                       d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                   </svg>
                   <span>
                     {formData.paymentType === 'Ghi nợ'
                       ? `Xác nhận ghi nợ (${formatCurrency(Math.max(0, finalTotal - formData.paidAmount))})`
                       : 'Xác nhận thanh toán'}
                   </span>
                 </>
               )}
             </Button>
           </div>
         </div>

         {/* Right: QR Code */}
         {showQRCode && (
           <div className="xl:w-1/3 p-6">
             <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
               <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                   d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" />
               </svg>
               Mã QR thanh toán
             </h3>

             <div className="bg-white p-4 rounded-lg border-2 border-dashed border-gray-300 text-center">
               <div className="mb-4">
                 <img
                   src={qrCodeUrl}
                   alt="VietQR Code"
                   className="mx-auto max-w-full h-auto"
                   style={{ maxHeight: '300px' }}
                   onError={(e) => {
                     e.currentTarget.style.display = 'none';
                     e.currentTarget.nextElementSibling?.classList.remove('hidden');
                   }}
                 />
                 <div className="hidden">
                   <div className="text-red-500 mb-2">
                     <svg className="w-12 h-12 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                         d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.5 0L4.268 18.5c-.77.833.192 2.5 1.732 2.5z" />
                     </svg>
                     Không thể tải mã QR
                   </div>
                   <p className="text-sm text-gray-600">
                     Vui lòng kiểm tra kết nối mạng hoặc cấu hình VietQR
                   </p>
                 </div>
               </div>

               <div className="space-y-2 text-sm">
                 <div className="bg-gray-50 p-3 rounded">
                   <p className="font-medium text-gray-800">
                     Số tiền: <span className="text-blue-600">{formatCurrency(finalTotal)}</span>
                   </p>
                   {selectedBank && (
                     <>
                       <div className="flex items-center justify-center gap-2 mt-2">
                         <img
                           src={selectedBank.logo}
                           alt={selectedBank.shortName}
                           className="w-6 h-6 object-contain"
                           onError={(e) => {
                             e.currentTarget.style.display = 'none';
                           }}
                         />
                         <span className="font-medium">{selectedBank.shortName}</span>
                       </div>
                       <p className="text-gray-600 mt-1">
                         STK: {accountNumber}
                       </p>
                       <p className="text-gray-600">
                         Tên TK: {accountName}
                       </p>
                     </>
                   )}
                 </div>

                 <div className="text-xs text-gray-500 space-y-1">
                   <p>• Quét mã QR bằng app ngân hàng</p>
                   <p>• Kiểm tra thông tin và xác nhận</p>
                   <p>• Thông báo cho nhân viên sau khi chuyển khoản</p>
                 </div>
               </div>

               {/* Refresh QR Button & Admin SePay Simulation */}
               <div className="mt-4 flex flex-col gap-2">
                 <Button
                   type="button"
                   variant="outline"
                   size="sm"
                   onClick={() => {
                     if (selectedBank && accountNumber && accountName) {
                       const description = `Thanh toan ban ${selectedTableName} - ${new Date().toLocaleString('vi-VN')}`;
                       const url = generateVietQRUrl(selectedBank.code, accountNumber, accountName, finalTotal, description);
                       setQrCodeUrl(url);
                     }
                   }}
                   className="text-xs"
                 >
                   <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                   </svg>
                   Làm mới QR
                 </Button>

                 {isAdminUser && (
                   <Button
                     type="button"
                     size="sm"
                     disabled={isProcessing}
                     onClick={handleSimulateSePayWebhook}
                     className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm"
                     title="Chỉ hiển thị với quyền Admin để demo khớp lệnh chuyển khoản tự động SePay trước Hội đồng"
                   >
                     <Zap className="w-3.5 h-3.5 mr-1.5 fill-current" />
                     Giả lập nhận tiền SePay Webhook (Chỉ Admin)
                   </Button>
                 )}
               </div>
             </div>
           </div>
         )}
       </form>
     </div>
   </div>
 );
};