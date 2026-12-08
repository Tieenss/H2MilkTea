'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import authUtils from '@/utils/authUtils';
import { CartProvider } from './context/CartContext';

const QABugReporter = dynamic(
  () => import('@/components/QABugReporter').then((m) => m.QABugReporter),
  { ssr: false }
);

export default function OrderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isAdminUser, setIsAdminUser] = useState(false);

  useEffect(() => {
    try {
      const user = authUtils.getUserData();
      setIsAdminUser(user?.['Phân quyền'] === 'Admin');
    } catch {
      setIsAdminUser(false);
    }
  }, []);

  return (
    <CartProvider>
      <div className="min-h-screen bg-gradient-to-b from-orange-50 via-white to-orange-50/30">
        {children}
      </div>
      {/* Chỉ nạp bong bóng QA Feedback khi Admin đang test trang khách hàng QR */}
      {isAdminUser && <QABugReporter />}
    </CartProvider>
  );
}
