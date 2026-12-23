'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import authUtils from '@/utils/authUtils';
import GoogleDriveUtils from '@/utils/googleDriveUtils';
import {
    Bell,
    Sun,
    Moon,
    LogOut,
    Menu,
    ChevronLeft,
    ChevronRight,
    User,
    ChevronDown,
    Package,
    AlertCircle,
    CheckCircle,
    Cloud,
    CloudOff,
    RefreshCw,
    Info,
    Eye,
    Trash2,
    CheckCheck,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
    getStoredNotifications,
    markAsRead,
    markAllAsRead,
    clearAllNotifications,
    getUnreadCount,
    filterNotificationsByFeatures,
    type AppNotification,
} from '@/utils/notificationStore';
import { getAppearanceSettings, saveAppearanceSettings } from '@/lib/settings/appearanceSettings';
import { findActiveNavigationContext } from '@/lib/navigation';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';
import { TodayOrdersBadge } from '@/components/reports/TodayOrdersBadge';

interface HeaderProps {
    onToggleSidebar: () => void;
    sidebarCollapsed: boolean;
    onMobileMenuToggle: () => void;
}

export function Header({ onToggleSidebar, sidebarCollapsed, onMobileMenuToggle }: HeaderProps) {
    const router = useRouter();
    const pathname = usePathname();
    const [userData, setUserData] = useState<any>(null);
    const [mounted, setMounted] = useState(false);
    const [currentTime, setCurrentTime] = useState<Date | null>(null);
    const [userDropdownOpen, setUserDropdownOpen] = useState(false);
    const [notificationDropdownOpen, setNotificationDropdownOpen] = useState(false);
    const [notificationFilter, setNotificationFilter] = useState<'all' | 'unread'>('all');
    const [notifications, setNotifications] = useState<AppNotification[]>([]);
    const [googleDriveStatus, setGoogleDriveStatus] = useState<{
        connected: boolean;
        autoBackup: boolean;
        lastSync: string | null;
        needsSync: boolean;
    }>({
        connected: false,
        autoBackup: false,
        lastSync: null,
        needsSync: false
    });

    const activeNav = useMemo(() => findActiveNavigationContext(pathname), [pathname]);
    const { isFeatureEnabled } = useFeatureFlags();
    const visibleNotifications = useMemo(
        () => filterNotificationsByFeatures(notifications, isFeatureEnabled),
        [notifications, isFeatureEnabled]
    );
    const filteredNotifications = useMemo(
        () =>
            notificationFilter === 'unread'
                ? visibleNotifications.filter((n) => n.unread)
                : visibleNotifications,
        [visibleNotifications, notificationFilter]
    );

    // Dark Mode & Elderly Accessibility Mode Toggle Logic
    const [colorMode, setColorMode] = useState<'light' | 'dark' | 'system'>('light');
    const [elderlyMode, setElderlyMode] = useState<boolean>(false);

    useEffect(() => {
        const initial = getAppearanceSettings();
        setColorMode(initial.colorMode);
        setElderlyMode(Boolean(initial.elderlyMode));
        const handleThemeUpdate = () => {
            const current = getAppearanceSettings();
            setColorMode(current.colorMode);
            setElderlyMode(Boolean(current.elderlyMode));
        };
        window.addEventListener('h2_appearance_settings_updated', handleThemeUpdate);
        return () => window.removeEventListener('h2_appearance_settings_updated', handleThemeUpdate);
    }, []);

    const toggleQuickDarkMode = () => {
        const current = getAppearanceSettings();
        const nextMode: 'dark' | 'light' = current.colorMode === 'dark' ? 'light' : 'dark';
        const updated = { ...current, colorMode: nextMode, lastUpdated: new Date().toISOString() };
        saveAppearanceSettings(updated);
        setColorMode(nextMode);
        toast.success(nextMode === 'dark' ? '🌙 Đã kích hoạt Giao diện Tối' : '☀️ Đã kích hoạt Giao diện Sáng');
    };

    const toggleElderlyMode = () => {
        const current = getAppearanceSettings();
        const next = !current.elderlyMode;
        const updated = { ...current, elderlyMode: next, lastUpdated: new Date().toISOString() };
        saveAppearanceSettings(updated);
        setElderlyMode(next);
        if (next) {
            toast.success('👓 Đã bật Chế độ Dễ nhìn: Chữ siêu to, nút lớn, độ tương phản cao!');
        } else {
            toast('Đã chuyển về giao diện tiêu chuẩn', { icon: 'ℹ️' });
        }
    };

    // Khởi tạo an toàn sau khi mount ở Client để tránh Hydration Mismatch
    useEffect(() => {
        setMounted(true);
        const user = authUtils.getUserData();
        if (!user) {
            router.push('/');
            return;
        }
        setUserData(user);
        setCurrentTime(new Date());

        const syncUser = () => {
            const freshUser = authUtils.getUserData();
            if (freshUser) {
                setUserData(freshUser);
            }
        };
        window.addEventListener('h2_auth_changed', syncUser);
        window.addEventListener('storage', syncUser);

        const timer = setInterval(() => setCurrentTime(new Date()), 30000);
        return () => {
            clearInterval(timer);
            window.removeEventListener('h2_auth_changed', syncUser);
            window.removeEventListener('storage', syncUser);
        };
    }, [router]);

    // Đồng bộ danh sách thông báo từ store
    useEffect(() => {
        setNotifications(getStoredNotifications());

        const handleUpdate = () => {
            setNotifications(getStoredNotifications());
        };

        window.addEventListener('h2_notifications_updated', handleUpdate);
        window.addEventListener('storage', handleUpdate);
        return () => {
            window.removeEventListener('h2_notifications_updated', handleUpdate);
            window.removeEventListener('storage', handleUpdate);
        };
    }, []);

    // Kiểm tra trạng thái Google Drive
    useEffect(() => {
        const checkGoogleDriveStatus = () => {
            const authInfo = GoogleDriveUtils.getAuthInfo();
            const isConnected = GoogleDriveUtils.isSignedIn();
            const needsSync = GoogleDriveUtils.shouldAutoSync();
            
            setGoogleDriveStatus({
                connected: isConnected,
                autoBackup: authInfo?.autoSyncEnabled || false,
                lastSync: authInfo?.lastSync || null,
                needsSync: Boolean(needsSync && authInfo?.autoSyncEnabled)
            });
        };

        checkGoogleDriveStatus();
        window.addEventListener('h2_google_drive_updated', checkGoogleDriveStatus);
        window.addEventListener('storage', checkGoogleDriveStatus);
        const statusTimer = setInterval(checkGoogleDriveStatus, 30000);
        return () => {
            clearInterval(statusTimer);
            window.removeEventListener('h2_google_drive_updated', checkGoogleDriveStatus);
            window.removeEventListener('storage', checkGoogleDriveStatus);
        };
    }, []);

    const handleLogout = async () => {
        await authUtils.logout();
        toast.success('Đăng xuất thành công!');
        window.location.href = '/';
    };

    // Render placeholder đồng bộ lúc server / client render ban đầu
    if (!mounted || !userData) {
        return (
            <div className="h-14 sm:h-16 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 fixed top-0 left-0 right-0 z-40">
                <div className="flex items-center justify-between h-full px-2.5 sm:px-4">
                    <div className="flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-800 animate-pulse" />
                        <div className="w-24 h-4 rounded bg-gray-200 dark:bg-gray-800 animate-pulse" />
                    </div>
                    <div className="w-28 h-6 rounded bg-gray-200 dark:bg-gray-800 animate-pulse" />
                </div>
            </div>
        );
    }

    const formatDate = (date: Date) => {
        const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
        const dayName = days[date.getDay()];
        const day = date.getDate().toString().padStart(2, '0');
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const year = date.getFullYear();

        return `${dayName}, ${day}/${month}/${year}`;
    };

    const formatTime = (date: Date) => {
        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        return `${hours}:${minutes}`;
    };

    const getNotificationColor = (type: string) => {
        switch (type) {
            case 'warning':
                return 'text-amber-600 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/60';
            case 'success':
                return 'text-emerald-600 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/60';
            case 'info':
                return 'text-blue-600 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/60';
            default:
                return 'text-slate-600 bg-slate-100 dark:text-slate-300 dark:bg-slate-800';
        }
    };

    const getGoogleDriveStatusIcon = () => {
        if (!googleDriveStatus.connected) {
            return <CloudOff className="h-4 w-4 text-gray-400" />;
        }
        
        if (googleDriveStatus.needsSync) {
            return <RefreshCw className="h-4 w-4 text-orange-500 animate-pulse" />;
        }
        
        if (googleDriveStatus.autoBackup) {
            return <Cloud className="h-4 w-4 text-green-500" />;
        }
        
        return <Cloud className="h-4 w-4 text-blue-500" />;
    };

    const getGoogleDriveStatusText = () => {
        if (!googleDriveStatus.connected) {
            return 'Google Drive: Chưa kết nối';
        }
        
        if (googleDriveStatus.needsSync) {
            return 'Google Drive: Cần backup';
        }
        
        if (googleDriveStatus.autoBackup) {
            return 'Google Drive: Tự động backup';
        }
        
        return 'Google Drive: Đã kết nối';
    };

    const getGoogleDriveStatusColor = () => {
        if (!googleDriveStatus.connected) {
            return 'text-gray-600';
        }
        
        if (googleDriveStatus.needsSync) {
            return 'text-orange-600';
        }
        
        if (googleDriveStatus.autoBackup) {
            return 'text-green-600';
        }
        
        return 'text-blue-600';
    };

    const unreadCount = getUnreadCount(visibleNotifications);

    return (
        <div className="h-14 sm:h-16 bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 fixed top-0 left-0 right-0 z-40">
            <div className="flex items-center justify-between h-full px-2 sm:px-3 gap-1.5 sm:gap-2">
                {/* Left side */}
                <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
                    {/* Mobile menu button */}
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={onMobileMenuToggle}
                        className="lg:hidden h-9 w-9 shrink-0"
                        aria-label="Mở menu điều hướng"
                    >
                        <Menu className="h-5 w-5" />
                    </Button>

                    {/* Logo and title */}
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0">
                            <img
                                src="/logo-h2.png"
                                alt="H2 MilkTea Logo"
                                className="w-7 h-7 sm:w-9 sm:h-9 object-cover rounded-full"
                            />
                        </div>
                        <div className="hidden sm:block min-w-0">
                            <span className="font-bold text-xs sm:text-base text-gray-800 dark:text-slate-100 whitespace-nowrap truncate block">
                                H2 MilkTea
                            </span>
                        </div>
                    </div>

                    {/* Desktop collapse button */}
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={onToggleSidebar}
                        className="hidden lg:flex ml-0.5 h-8 w-8 shrink-0 transition-all duration-200"
                        title={sidebarCollapsed ? "Mở rộng thanh menu bên trái" : "Thu gọn thanh menu bên trái"}
                    >
                        {sidebarCollapsed ? (
                            <ChevronRight className="h-4 w-4" />
                        ) : (
                            <ChevronLeft className="h-4 w-4" />
                        )}
                    </Button>

                    {/* Thanh định vị Breadcrumb Ngữ cảnh chức năng đang mở */}
                    {activeNav.activeItem && (
                        <div className="flex items-center gap-1.5 pl-1.5 sm:pl-2.5 border-l border-slate-200 dark:border-slate-800 min-w-0 group relative">
                            <div className="flex items-center gap-1 sm:gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-indigo-50/90 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/70 text-[11px] sm:text-xs min-w-0">
                                {activeNav.parentGroup && activeNav.parentGroup.name !== activeNav.activeItem.name && (
                                    <>
                                        <span className="text-slate-500 dark:text-slate-400 font-medium hidden md:inline truncate max-w-[110px]">
                                            {activeNav.parentGroup.name}
                                        </span>
                                        <span className="text-slate-400 hidden md:inline shrink-0">▸</span>
                                    </>
                                )}
                                <span className="font-bold text-indigo-700 dark:text-indigo-300 truncate max-w-[165px] sm:max-w-[180px] lg:max-w-[220px]">
                                    {activeNav.activeItem.name.trim()}
                                </span>
                                {activeNav.sectionMeta && (
                                    <span className="hidden xl:inline-block text-[10px] font-semibold px-1.5 py-0.2 rounded bg-indigo-600 text-white shrink-0">
                                        {activeNav.sectionMeta.shortLabel}
                                    </span>
                                )}
                                <Info className="hidden sm:inline-block w-3.5 h-3.5 text-indigo-500/80 shrink-0" />
                            </div>

                            {/* Hộp giải thích nhanh khi di chuột vào Breadcrumb trên Header */}
                            {activeNav.activeItem.description && (
                                <div className="hidden sm:block absolute left-3 top-full mt-2 w-80 p-3 rounded-xl bg-slate-900 text-white text-xs shadow-2xl border border-slate-700 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150 z-50 pointer-events-none">
                                    <div className="font-bold text-indigo-300 mb-1 flex items-center justify-between">
                                        <span>{activeNav.activeItem.name.trim()}</span>
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200">
                                            {activeNav.activeItem.tierLabel || 'Đang mở'}
                                        </span>
                                    </div>
                                    <p className="text-slate-200 leading-relaxed text-[11px]">
                                        {activeNav.activeItem.description}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Right side */}
                <div className="flex items-center gap-1 sm:gap-2 lg:gap-3 shrink-0">
                    {/* Nút Đơn hàng hôm nay (TodayOrdersBadge) — ẩn trên mobile vì đã có Bottom Nav */}
                    <button
                        type="button"
                        onClick={() => router.push('/orders')}
                        className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/70 dark:hover:bg-indigo-900/80 border border-indigo-200/80 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 transition-colors shrink-0 cursor-pointer"
                        title="Xem danh sách đơn hàng hôm nay"
                    >
                        <span>Đơn hôm nay</span>
                        <TodayOrdersBadge />
                    </button>

                    {/* Google Drive Status */}
                    <div className="hidden xl:flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-gray-50 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
                         title={`${getGoogleDriveStatusText()}${googleDriveStatus.lastSync ? '\nLần sync cuối: ' + new Date(googleDriveStatus.lastSync).toLocaleString('vi-VN') : ''}`}
                         onClick={() => router.push('/settingdata')}>
                        {getGoogleDriveStatusIcon()}
                        <span className={`text-xs font-medium whitespace-nowrap ${getGoogleDriveStatusColor()}`}>
                            {googleDriveStatus.connected ? (
                                googleDriveStatus.needsSync ? 'Cần sync' : (
                                    googleDriveStatus.autoBackup ? 'Auto backup' : 'Đã kết nối'
                                )
                            ) : 'Chưa kết nối'}
                        </span>
                    </div>

                    {/* Real-time clock */}
                    {currentTime && (
                        <div className="hidden xl:flex items-center space-x-2 text-xs text-gray-600 dark:text-gray-400 shrink-0 whitespace-nowrap tabular-nums">
                            <span>{formatDate(currentTime)}</span>
                            <span className="font-mono font-semibold tabular-nums">{formatTime(currentTime)}</span>
                        </div>
                    )}

                    {/* Quick Senior / Elderly Accessibility Mode Toggle — ẩn trên mobile (đưa vào menu Tài khoản) */}
                    <button
                        type="button"
                        onClick={toggleElderlyMode}
                        aria-label={elderlyMode ? 'Tắt chế độ dễ nhìn' : 'Bật chế độ dễ nhìn'}
                        className={`hidden md:flex items-center justify-center gap-1.5 px-2.5 py-1.5 h-9 rounded-full text-xs font-bold transition-colors shadow-xs cursor-pointer shrink-0 ${
                            elderlyMode
                                ? 'bg-amber-100 text-amber-900 border-2 border-amber-500 dark:bg-amber-950 dark:text-amber-200 ring-2 ring-amber-400/40'
                                : 'bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-700'
                        }`}
                        title={elderlyMode ? 'Đang bật Chế độ Người cao tuổi (Click để tắt)' : 'Bật Chế độ Người cao tuổi / Dễ nhìn (Chữ to, nút lớn, độ tương phản cao)'}
                    >
                        <Eye className="h-4 w-4 shrink-0" />
                        <span className="whitespace-nowrap">
                            {elderlyMode ? 'Dễ nhìn: Bật' : 'Chế độ Dễ nhìn'}
                        </span>
                    </button>

                    {/* Quick Dark Mode Toggle — ẩn trên mobile nhỏ (đưa vào menu Tài khoản) */}
                    <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        onClick={toggleQuickDarkMode}
                        className="hidden sm:inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 transition-colors text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                        title={colorMode === 'dark' ? 'Chuyển sang Giao diện Sáng' : 'Chuyển sang Giao diện Tối (Dark Mode)'}
                    >
                        {colorMode === 'dark' ? (
                            <Sun className="h-4 w-4 sm:h-5 sm:w-5 text-amber-400 hover:rotate-45 transition-transform" />
                        ) : (
                            <Moon className="h-4 w-4 sm:h-5 sm:w-5 text-indigo-600 hover:-rotate-12 transition-transform" />
                        )}
                    </Button>

                    {/* Notification dropdown (Mục #15: Chấm xanh unread, click điều hướng, dọn thông báo) */}
                    <DropdownMenu open={notificationDropdownOpen} onOpenChange={setNotificationDropdownOpen}>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="relative h-8 w-8 sm:h-9 sm:w-9 shrink-0 transition-all duration-200" title="Thông báo hệ thống">
                                <Bell className="h-4 w-4 sm:h-5 sm:w-5 text-gray-700 dark:text-slate-200" />
                                {unreadCount > 0 && (
                                    <span className="absolute top-1 right-1 flex h-2.5 w-2.5">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 ring-2 ring-white"></span>
                                    </span>
                                )}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align="end"
                            className="w-[calc(100vw-1.5rem)] sm:w-96 max-w-md p-0 shadow-2xl rounded-2xl border border-stone-200/90 dark:border-slate-700/80 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md overflow-hidden"
                            sideOffset={8}
                        >
                            {/* Header */}
                            <div className="px-4 pt-3.5 pb-2.5 border-b border-stone-200/80 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/90 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                                            Thông báo
                                        </h3>
                                        {unreadCount > 0 && (
                                            <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300 border-0 text-[11px] font-semibold px-2 py-0.5">
                                                {unreadCount} mới
                                            </Badge>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1">
                                        {unreadCount > 0 && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const updated = markAllAsRead();
                                                    setNotifications(updated);
                                                    toast.success('Đã đánh dấu đã đọc tất cả');
                                                }}
                                                className="inline-flex items-center gap-1 text-xs text-theme-primary hover:opacity-80 font-medium px-2 py-1 rounded-lg hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                                title="Đánh dấu toàn bộ là đã đọc"
                                            >
                                                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                                <span>Đã đọc hết</span>
                                            </button>
                                        )}
                                        {visibleNotifications.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const updated = clearAllNotifications();
                                                    setNotifications(updated);
                                                    toast.success('Đã dọn dẹp thông báo');
                                                }}
                                                className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                                                title="Xóa tất cả thông báo"
                                                aria-label="Xóa tất cả thông báo"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Bộ lọc nhanh Tất cả / Chưa đọc */}
                                <div className="inline-flex p-0.5 rounded-lg bg-stone-200/70 dark:bg-slate-800/90 text-xs">
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setNotificationFilter('all');
                                        }}
                                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                                            notificationFilter === 'all'
                                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                        }`}
                                    >
                                        Tất cả ({visibleNotifications.length})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setNotificationFilter('unread');
                                        }}
                                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                                            notificationFilter === 'unread'
                                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                        }`}
                                    >
                                        Chưa đọc ({unreadCount})
                                    </button>
                                </div>
                            </div>

                            {/* Notifications list */}
                            <div className="max-h-80 overflow-y-auto divide-y divide-stone-100 dark:divide-slate-800/80">
                                {filteredNotifications.length === 0 ? (
                                    <div className="p-8 text-center text-slate-400 dark:text-slate-500 text-sm">
                                        {notificationFilter === 'unread'
                                            ? 'Bạn đã đọc hết mọi thông báo'
                                            : 'Không có thông báo nào'}
                                    </div>
                                ) : (
                                    filteredNotifications.map((notification) => {
                                        const Icon = notification.type === 'warning' ? AlertCircle : notification.type === 'success' ? CheckCircle : Package;
                                        return (
                                            <div
                                                key={notification.id}
                                                className={`flex items-start gap-3 p-3.5 hover:bg-stone-50 dark:hover:bg-slate-800/70 cursor-pointer transition-colors duration-150 ${
                                                    notification.unread ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                                                }`}
                                                onClick={() => {
                                                    markAsRead(notification.id);
                                                    setNotificationDropdownOpen(false);
                                                    if (notification.route) {
                                                        router.push(notification.route);
                                                    }
                                                }}
                                            >
                                                <div className={`p-2 rounded-xl flex-shrink-0 mt-0.5 ${getNotificationColor(notification.type)}`}>
                                                    <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                                                            {notification.title}
                                                        </p>
                                                        {notification.unread && (
                                                            <div className="w-2 h-2 bg-emerald-500 rounded-full flex-shrink-0" title="Mới chưa đọc" />
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed line-clamp-2">
                                                        {notification.message}
                                                    </p>
                                                    <div className="flex items-center justify-between mt-2">
                                                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                                            {notification.time}
                                                        </span>
                                                        <span className="text-[11px] text-theme-primary font-semibold hover:underline flex items-center">
                                                            {notification.actionLabel || 'Xem ngay'} &rarr;
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Footer */}
                            <div className="px-3 py-2 border-t border-stone-200/80 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/90">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                        setNotificationDropdownOpen(false);
                                        router.push('/notifications');
                                    }}
                                    className="w-full text-center text-xs font-semibold text-theme-primary hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors"
                                >
                                    Xem và quản lý tất cả thông báo
                                </Button>
                            </div>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    {/* User dropdown */}
                    <DropdownMenu open={userDropdownOpen} onOpenChange={setUserDropdownOpen}>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="flex items-center gap-1.5 px-1.5 sm:px-2 h-9 sm:h-10 shrink-0 hover:bg-gray-50 transition-all duration-200">
                                <Avatar className="h-7 w-7 sm:h-8 sm:w-8 ring-2 ring-gray-100 shrink-0">
                                    <AvatarImage
                                        src={userData?.avatar || userData?.Image || ''}
                                        alt={userData?.username || 'User Avatar'}
                                        className="object-cover"
                                    />
                                    <AvatarFallback className="bg-gradient-to-br from-red-500 to-red-600 text-white text-xs sm:text-sm font-semibold">
                                        {userData?.username?.charAt(0)?.toUpperCase() || 'U'}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="hidden lg:block text-left max-w-[130px]">
                                    <p className="text-xs font-semibold text-gray-800 dark:text-slate-100 truncate">
                                        {userData?.['Họ và Tên'] || 'Người dùng'}
                                    </p>
                                    <p className="text-[11px] text-gray-500 dark:text-slate-400 truncate">
                                        {userData?.username || ''}
                                    </p>
                                </div>
                                <ChevronDown className={`hidden sm:block h-3.5 w-3.5 text-gray-400 shrink-0 transition-transform duration-200 ${userDropdownOpen ? 'rotate-180' : ''}`} />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align="end"
                            className="w-[calc(100vw-1.5rem)] sm:w-80 max-w-sm p-0 overflow-hidden"
                            sideOffset={8}
                        >
                            {/* User info header */}
                            <div className="px-4 py-3 bg-gray-50 border-b">
                                <div className="flex items-center space-x-3">
                                    <Avatar className="h-12 w-12 ring-2 ring-white shadow-sm">
                                        <AvatarImage
                                            src={userData?.avatar || userData?.Image || ''}
                                            alt={userData?.username || 'User Avatar'}
                                            className="object-cover"
                                        />
                                        <AvatarFallback className="bg-gradient-to-br from-red-500 to-red-600 text-white text-lg font-semibold">
                                            {userData?.username?.charAt(0)?.toUpperCase() || 'U'}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-gray-800 truncate">
                                            {userData?.['Họ và Tên'] || 'Người dùng'}
                                        </p>
                                        <p className="text-sm text-gray-600 truncate">
                                            {userData?.['Email'] || ''}
                                        </p>
                                        <div className="flex items-center space-x-2 mt-1">
                                            <Badge variant="outline" className="text-xs flex-shrink-0">
                                                <User className="h-3 w-3 mr-1" />
                                                {userData?.['Phân quyền'] || 'User'}
                                            </Badge>
                                            <Badge variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-200 flex-shrink-0">
                                                {userData?.['Chức vụ'] || ''}
                                            </Badge>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Menu items */}
                            <div className="py-2">
                                <DropdownMenuItem
                                    className="mx-2 px-3 py-2 cursor-pointer focus:bg-gray-50 transition-colors duration-150 rounded-md"
                                    onClick={() => router.push('/profile')}
                                >
                                    <User className="h-4 w-4 mr-3 text-gray-500" />
                                    <span>Thông tin cá nhân</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    className="md:hidden mx-2 px-3 py-2 cursor-pointer focus:bg-gray-50 transition-colors duration-150 rounded-md"
                                    onClick={toggleQuickDarkMode}
                                >
                                    {colorMode === 'dark' ? (
                                        <Sun className="h-4 w-4 mr-3 text-amber-500" />
                                    ) : (
                                        <Moon className="h-4 w-4 mr-3 text-indigo-600" />
                                    )}
                                    <span>{colorMode === 'dark' ? 'Chuyển Giao diện Sáng' : 'Chuyển Giao diện Tối'}</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    className="md:hidden mx-2 px-3 py-2 cursor-pointer focus:bg-gray-50 transition-colors duration-150 rounded-md"
                                    onClick={toggleElderlyMode}
                                >
                                    <Eye className="h-4 w-4 mr-3 text-amber-600" />
                                    <span>{elderlyMode ? 'Tắt Chế độ Dễ nhìn' : 'Bật Chế độ Dễ nhìn'}</span>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator className="my-2" />

                                <DropdownMenuItem
                                    className="mx-2 px-3 py-2 cursor-pointer text-red-600 focus:text-red-700 focus:bg-red-50 transition-colors duration-150 rounded-md"
                                    onClick={handleLogout}
                                >
                                    <LogOut className="h-4 w-4 mr-3" />
                                    <span>Đăng xuất</span>
                                </DropdownMenuItem>
                            </div>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
        </div>
    );
}
