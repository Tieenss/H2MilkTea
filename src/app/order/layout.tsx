'use client';

import React, { useEffect, useState } from 'react';
import { Coffee, QrCode, UtensilsCrossed } from 'lucide-react';
import { CartProvider } from './context/CartContext';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';

export default function OrderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const { isGlobalEnabled, isLoading } = useFeatureFlags();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-orange-50 via-white to-orange-50/30">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500" />
      </div>
    );
  }

  const isQrOrderEnabled = isGlobalEnabled('module_qr_order');

  if (isLoading && !isQrOrderEnabled) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-orange-50 via-white to-orange-50/30">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500" />
      </div>
    );
  }

  if (!isQrOrderEnabled) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-orange-50 via-white to-orange-50/30">
        <div className="max-w-md w-full bg-white border border-orange-100 rounded-3xl shadow-xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-16 h-16 mx-auto bg-orange-100 rounded-2xl flex items-center justify-center text-orange-600">
            <QrCode className="w-8 h-8" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
            <UtensilsCrossed className="w-3.5 h-3.5" />
            <span>Phục vụ trực tiếp tại bàn &amp; quầy</span>
          </div>
          <h1 className="text-xl font-black text-slate-900">
            Quán hiện tạm ngưng đặt món qua mã QR
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            H2 MilkTea đang phục vụ gọi món trực tiếp. Quý khách vui lòng gọi nhân viên phục vụ hoặc
            đặt món tại quầy thu ngân để được hỗ trợ nhanh nhất!
          </p>
          <div className="pt-2 inline-flex items-center gap-2 text-xs font-semibold text-orange-700 bg-orange-50 px-4 py-2 rounded-xl">
            <Coffee className="w-4 h-4" />
            <span>Xin cảm ơn quý khách đã ghé H2 MilkTea!</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <CartProvider>
      <div className="min-h-screen bg-gradient-to-b from-orange-50 via-white to-orange-50/30">
        {children}
      </div>
    </CartProvider>
  );
}
