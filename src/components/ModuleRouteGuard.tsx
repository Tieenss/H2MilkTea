'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, Home, Settings, ShieldAlert, Sliders, UserCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';
import { getRouteFeatureRequirement } from '@/lib/navigation';
import authUtils from '@/utils/authUtils';

export function ModuleRouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isFeatureEnabled, isLoading } = useFeatureFlags();
  const [userInfo, setUserInfo] = useState<{ name: string; role: string; isAdmin: boolean } | null>(
    null
  );

  useEffect(() => {
    const userData = authUtils.getUserData();
    if (userData) {
      const role = String(userData['Phân quyền'] || userData.role || 'Nhân viên').trim();
      const uname = String(userData.username || '').toLowerCase();
      setUserInfo({
        name: String(
          userData['Họ và Tên'] || userData.fullName || userData.username || 'Nhân viên'
        ),
        role,
        isAdmin:
          role.toLowerCase() === 'admin' ||
          role.toLowerCase() === 'quản trị viên' ||
          uname === 'admin',
      });
    }
  }, []);

  const requirement = getRouteFeatureRequirement(pathname);

  // Đường dẫn cốt lõi không phụ thuộc công tắc -> Render ngay không cần chờ
  if (!requirement) {
    return <>{children}</>;
  }

  // Tránh nháy trạng thái chặn/mở sai khi máy mới đang đồng bộ cấu hình từ máy chủ
  if (isLoading) {
    return (
      <div className="h-[75vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
      </div>
    );
  }

  const isAllowed = requirement.requiredKeys.every((key) => isFeatureEnabled(key));
  if (isAllowed) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-16 h-16 mx-auto bg-amber-100 dark:bg-amber-950/50 rounded-2xl flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-inner">
          <Sliders className="w-8 h-8" />
        </div>

        {userInfo && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            <UserCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>
              {userInfo.name} • {userInfo.role}
            </span>
          </div>
        )}

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Phân hệ đang tạm tắt</span>
          </div>
          <h2 className="text-xl font-black text-slate-800 dark:text-slate-100">
            {requirement.moduleTitle} đang tạm ẩn
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            Công tắc{' '}
            <strong className="text-slate-700 dark:text-slate-200 font-semibold">
              &ldquo;{requirement.featureLabel}&rdquo;
            </strong>{' '}
            hiện đang được tắt trong Cài đặt chức năng hệ thống (ví dụ khi chạy chế độ Core POS tinh
            gọn).
          </p>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
          <Link href="/pos" className="w-full sm:w-auto">
            <Button
              variant="outline"
              className="w-full flex items-center justify-center gap-1.5 border-slate-300 dark:border-slate-700 dark:text-slate-200"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Về POS Bán hàng</span>
            </Button>
          </Link>
          {userInfo?.isAdmin ? (
            <Link href="/settings/features" className="w-full sm:w-auto">
              <Button className="w-full flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                <Settings className="w-4 h-4" />
                <span>Bật lại phân hệ</span>
              </Button>
            </Link>
          ) : (
            <Link href="/dashboard" className="w-full sm:w-auto">
              <Button className="w-full flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                <Home className="w-4 h-4" />
                <span>Về Trang chủ</span>
              </Button>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default ModuleRouteGuard;
