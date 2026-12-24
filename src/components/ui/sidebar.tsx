'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  X,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  HelpCircle,
  Search,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import {
    navigation,
    NAVIGATION_SECTIONS,
    findActiveNavigationContext,
    filterNavigationByFeatures,
    type NavigationItem,
} from '@/lib/navigation';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';
import authUtils from '@/utils/authUtils';
import { TodayOrdersBadge } from '@/components/reports/TodayOrdersBadge';
import { ThemeIcon, useActiveTheme } from '@/components/common/ThemeIcon';
import { toast } from 'react-hot-toast';
import { getUnconfiguredBomProducts } from '@/lib/inventory/bomHelpers';
import {
    recordFeatureVisit,
    resetFeatureTracker,
} from '@/utils/featureTracker';
import {
    HOVER_CARD_CLOSE_DELAY_MS,
    HOVER_CARD_OPEN_DELAY_MS,
    computeSafeHoverCardPosition,
} from '@/lib/popup-ux';

interface SidebarProps {
    collapsed: boolean;
    mobileOpen: boolean;
    onMobileClose: () => void;
    className?: string;
}

interface HoverCardState {
    item: NavigationItem;
    parentGroup?: NavigationItem | null;
    top: number;
    left: number;
    arrowTop: number;
    pinned?: boolean;
}

export function Sidebar({ collapsed, mobileOpen, onMobileClose, className }: SidebarProps) {
    const pathname = usePathname();
    const activeTheme = useActiveTheme();
    const [userPermissions, setUserPermissions] = useState<string[]>([]);
    const [isAdmin, setIsAdmin] = useState(false);
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(['POS & Bán hàng']));
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [showAdvancedMobileSections, setShowAdvancedMobileSections] = useState(false);
    const [unconfiguredBomCount, setUnconfiguredBomCount] = useState<number>(0);
    const [hoverCard, setHoverCard] = useState<HoverCardState | null>(null);
    const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const hoverOpenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const hoverCardRef = useRef<HTMLDivElement | null>(null);
    const sidebarRef = useRef<HTMLElement | null>(null);

    const { isFeatureEnabled } = useFeatureFlags();
    const isBomModuleEnabled = isFeatureEnabled('module_bom_recipe');

    // Xác định ngữ cảnh trang đang mở
    const activeContext = useMemo(() => findActiveNavigationContext(pathname), [pathname]);

    // Cập nhật trạng thái tính năng khi chuyển trang (Mục #8) + đóng hover card
    useEffect(() => {
        if (hoverOpenTimeoutRef.current) {
            clearTimeout(hoverOpenTimeoutRef.current);
            hoverOpenTimeoutRef.current = null;
        }
        setHoverCard(null);
        if (pathname) {
            recordFeatureVisit(pathname);
        }
    }, [pathname]);

    // Tự đóng Hover Card khi nhấn Escape, bấm ra ngoài (khi đang ghim), và dọn dẹp timer khi unmount
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (hoverOpenTimeoutRef.current) {
                    clearTimeout(hoverOpenTimeoutRef.current);
                    hoverOpenTimeoutRef.current = null;
                }
                setHoverCard(null);
            }
        };
        const handlePointerDownOutside = (event: MouseEvent) => {
            const target = event.target as Node | null;
            if (!target) return;
            const insideCard = hoverCardRef.current?.contains(target);
            const insideSidebar = sidebarRef.current?.contains(target);
            if (!insideCard && !insideSidebar) {
                setHoverCard(null);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        document.addEventListener('mousedown', handlePointerDownOutside);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('mousedown', handlePointerDownOutside);
            if (hoverOpenTimeoutRef.current) clearTimeout(hoverOpenTimeoutRef.current);
            if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
        };
    }, []);

    // Lắng nghe sự kiện cập nhật trạng thái tính năng trên máy & số món chưa cấu hình BOM
    useEffect(() => {
        if (!isBomModuleEnabled) {
            setUnconfiguredBomCount(0);
            return;
        }

        let isCancelled = false;

        const readBomCount = () => {
            try {
                const raw = localStorage.getItem('h2_unconfigured_bom_count');
                if (raw !== null) {
                    const parsed = Number(raw);
                    if (!Number.isNaN(parsed)) {
                        setUnconfiguredBomCount(Math.max(0, parsed));
                        return true;
                    }
                }
            } catch {
                // ignore storage error
            }
            return false;
        };

        const refreshBomCountFromApi = () => {
            Promise.all([
                authUtils.apiRequest('DMHH', 'getAll', {}).catch(() => null),
                authUtils.apiRequest('CAUHINH', 'getAll', {}).catch(() => null),
            ]).then(([productsRes, configsRes]) => {
                if (isCancelled || !Array.isArray(productsRes) || !Array.isArray(configsRes)) return;
                const missingCount = getUnconfiguredBomProducts(productsRes, configsRes).length;
                setUnconfiguredBomCount(missingCount);
                try {
                    localStorage.setItem('h2_unconfigured_bom_count', String(missingCount));
                } catch {
                    // ignore
                }
            });
        };

        const handleUpdate = () => {
            readBomCount();
        };

        // Hiển thị nhanh giá trị cache (nếu có) rồi luôn đồng bộ lại từ DB để tránh kẹt giá trị cũ
        readBomCount();
        refreshBomCountFromApi();

        window.addEventListener('h2_feature_state_updated', handleUpdate);
        window.addEventListener('storage', handleUpdate);
        return () => {
            isCancelled = true;
            window.removeEventListener('h2_feature_state_updated', handleUpdate);
            window.removeEventListener('storage', handleUpdate);
        };
    }, [isBomModuleEnabled]);

    useEffect(() => {
        const loadUserPermissions = () => {
            try {
                const userData = authUtils.getUserData();
                if (userData) {
                    const permissions = userData['Quyền View'] || '';
                    const userRole = userData['Phân quyền'] || '';
                    
                    setIsAdmin(userRole === 'Admin');
                    
                    if (userRole === 'Admin') {
                        const allItems = getAllNavigationItems(navigation);
                        setUserPermissions(allItems.map(item => item.name));
                    } else {
                        const permissionList = permissions.split(',')
                            .map((item: string) => item.trim())
                            .filter(Boolean);
                        setUserPermissions(permissionList);
                    }
                } else {
                    setUserPermissions([]);
                    setIsAdmin(false);
                }
            } catch (error) {
                console.error('Error loading user permissions:', error);
                setUserPermissions([]);
                setIsAdmin(false);
            } finally {
                setIsLoading(false);
            }
        };

        loadUserPermissions();
    }, []);

    // Tự động bung mở nhóm đang chứa chức năng đang chọn
    useEffect(() => {
        if (activeContext.parentGroup && !collapsed) {
            setExpandedGroups(prev => new Set([...prev, activeContext.parentGroup!.name]));
        }
    }, [activeContext.parentGroup, collapsed]);

    const getAllNavigationItems = (items: NavigationItem[]): NavigationItem[] => {
        const allItems: NavigationItem[] = [];
        items.forEach(item => {
            if (!item.isGroup) {
                allItems.push(item);
            }
            if (item.children) {
                allItems.push(...getAllNavigationItems(item.children));
            }
        });
        return allItems;
    };

    const hasPermission = (item: NavigationItem): boolean => {
        if (isAdmin) return true;
        if (!item.name) return false;
        const cleanName = item.name.trim();
        return userPermissions.some(p => p.trim() === cleanName);
    };

    const isItemActive = (item: NavigationItem): boolean => {
        if (!pathname || !item.href) return false;
        const cleanPath = pathname.split('?')[0];
        if (cleanPath === item.href) return true;
        if (item.href !== '/dashboard' && cleanPath.startsWith(item.href + '/')) return true;
        return false;
    };

    // Lọc các mục theo Feature Flags trước, sau đó theo phân quyền và từ khóa tìm kiếm trên Sidebar
    const featureFilteredNavigation = useMemo(
        () => filterNavigationByFeatures(navigation, isFeatureEnabled),
        [isFeatureEnabled]
    );

    const filteredSidebarItems = useMemo(() => {
        if (isLoading) return [];
        const q = searchQuery.trim().toLowerCase();

        return featureFilteredNavigation
            .filter(item => {
                if (!item.sidebar) return false;

                if (item.isGroup && item.children) {
                    const permittedChildren = item.children.filter(child => child.sidebar && hasPermission(child));
                    if (permittedChildren.length === 0) return false;

                    if (!q) return true;
                    const groupMatch =
                        item.name.toLowerCase().includes(q) ||
                        (item.description || '').toLowerCase().includes(q);
                    const childMatch = permittedChildren.some(
                        c =>
                            c.name.toLowerCase().includes(q) ||
                            (c.description || '').toLowerCase().includes(q)
                    );
                    return groupMatch || childMatch;
                }

                if (!hasPermission(item)) return false;
                if (!q) return true;
                return (
                    item.name.toLowerCase().includes(q) ||
                    (item.description || '').toLowerCase().includes(q)
                );
            })
            .map(item => {
                if (item.isGroup && item.children) {
                    const permittedChildren = item.children.filter(child => child.sidebar && hasPermission(child));
                    if (!q) {
                        return { ...item, children: permittedChildren };
                    }
                    const groupMatch = item.name.toLowerCase().includes(q);
                    return {
                        ...item,
                        children: groupMatch
                            ? permittedChildren
                            : permittedChildren.filter(
                                  c =>
                                      c.name.toLowerCase().includes(q) ||
                                      (c.description || '').toLowerCase().includes(q)
                              )
                    };
                }
                return item;
            });
    }, [isLoading, isAdmin, userPermissions, searchQuery, featureFilteredNavigation]);

    // Gom theo 3 Phân khu: Vận hành chính ('core'), Quản lý & Kho ('management'), Hệ thống & Cài đặt ('system')
    const groupedBySection = useMemo(() => {
        return NAVIGATION_SECTIONS.map(sec => ({
            section: sec,
            items: filteredSidebarItems.filter(item => (item.section || 'core') === sec.id)
        })).filter(group => group.items.length > 0);
    }, [filteredSidebarItems]);

    const toggleGroup = (groupName: string) => {
        if (collapsed) return;
        setExpandedGroups(prev => {
            const next = new Set(prev);
            if (next.has(groupName)) {
                next.delete(groupName);
            } else {
                next.add(groupName);
            }
            return next;
        });
    };

    const buildHoverCardState = (
        anchorEl: HTMLElement,
        item: NavigationItem,
        parentGroup?: NavigationItem | null,
        pinned = false
    ): HoverCardState => {
        const rect = anchorEl.getBoundingClientRect();
        const sidebarWidth = collapsed ? 64 : 256;
        const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
        const showCollapsedChildren = collapsed && Boolean(item.isGroup && item.children && item.children.length > 0);
        const estimatedCardHeight = showCollapsedChildren
            ? Math.min(340, 128 + (item.children?.length || 0) * 44)
            : 148;

        const { top, left, arrowTop } = computeSafeHoverCardPosition({
            anchorTop: rect.top,
            anchorHeight: rect.height,
            anchorRight: rect.right,
            sidebarWidth,
            viewportHeight,
            estimatedCardHeight,
        });

        return {
            item,
            parentGroup: parentGroup || null,
            top,
            left,
            arrowTop,
            pinned,
        };
    };

    // Quản lý hiển thị Smart Floating Hover Card (hover intent, tự định vị an toàn)
    const handleMouseEnterItem = (
        e: React.MouseEvent<HTMLElement>,
        item: NavigationItem,
        parentGroup?: NavigationItem | null
    ) => {
        if (hoverTimeoutRef.current) {
            clearTimeout(hoverTimeoutRef.current);
            hoverTimeoutRef.current = null;
        }
        if (hoverOpenTimeoutRef.current) {
            clearTimeout(hoverOpenTimeoutRef.current);
            hoverOpenTimeoutRef.current = null;
        }

        const nextState = buildHoverCardState(e.currentTarget, item, parentGroup, false);

        // Khi Sidebar thu gọn hoặc đang mở sẵn thẻ thì mở nhanh (120ms); còn mở rộng mới rê chuột vào thì chờ 350ms
        const openDelay = collapsed || hoverCard ? 120 : HOVER_CARD_OPEN_DELAY_MS;
        hoverOpenTimeoutRef.current = setTimeout(() => {
            setHoverCard((prev) => {
                // Nếu người dùng đang ghim đúng mục này bằng click thì giữ nguyên trạng thái ghim
                if (prev?.pinned && prev.item.name === item.name) return prev;
                return nextState;
            });
        }, openDelay);
    };

    const handleMouseLeaveItem = () => {
        if (hoverOpenTimeoutRef.current) {
            clearTimeout(hoverOpenTimeoutRef.current);
            hoverOpenTimeoutRef.current = null;
        }
        if (hoverTimeoutRef.current) {
            clearTimeout(hoverTimeoutRef.current);
        }
        hoverTimeoutRef.current = setTimeout(() => {
            setHoverCard((prev) => (prev?.pinned ? prev : null));
        }, HOVER_CARD_CLOSE_DELAY_MS);
    };

    const handleMouseEnterHoverCard = () => {
        if (hoverTimeoutRef.current) {
            clearTimeout(hoverTimeoutRef.current);
            hoverTimeoutRef.current = null;
        }
    };

    const handleCollapsedGroupClick = (
        e: React.MouseEvent<HTMLElement>,
        item: NavigationItem
    ) => {
        if (hoverOpenTimeoutRef.current) {
            clearTimeout(hoverOpenTimeoutRef.current);
            hoverOpenTimeoutRef.current = null;
        }
        if (hoverTimeoutRef.current) {
            clearTimeout(hoverTimeoutRef.current);
            hoverTimeoutRef.current = null;
        }
        const anchorEl = (e.currentTarget.parentElement || e.currentTarget) as HTMLElement;
        setHoverCard((prev) => {
            if (prev?.pinned && prev.item.name === item.name) {
                return null;
            }
            return buildHoverCardState(anchorEl, item, null, true);
        });
    };

    const renderNavigationItem = (item: NavigationItem, level = 0, parentGroup?: NavigationItem) => {
        if (!item.icon) return null;

        // 1. RENDER MỤC NHÓM CHÍNH (PARENT GROUP)
        if (item.isGroup && item.children && item.children.length > 0) {
            const isSearching = searchQuery.trim().length > 0;
            const isExpanded = isSearching || expandedGroups.has(item.name);
            const showChildren = !collapsed && isExpanded;
            const hasActiveChild = item.children.some(child => isItemActive(child));
            const isGroupSelfActive = Boolean(item.href && pathname === item.href);
            const isGroupHighlighted = hasActiveChild || isGroupSelfActive;

            return (
                <div key={item.name} className="relative">
                    <div
                        onMouseEnter={(e) => handleMouseEnterItem(e, item, null)}
                        onMouseLeave={handleMouseLeaveItem}
                        className={cn(
                            "w-full flex items-center rounded-theme-card text-sm transition-all duration-200 ease-in-out group relative select-none",
                            collapsed ? "px-2 py-2.5 justify-center" : "px-2.5 py-2",
                            isGroupHighlighted
                                ? "bg-theme-soft text-theme-primary font-bold border border-theme-subtle shadow-2xs"
                                : "text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-100/90 dark:hover:bg-slate-800/80"
                        )}
                    >
                        {/* Thanh chỉ báo dọc bên trái khi Nhóm đang có chức năng con được chọn (dấu hiệu phi màu sắc) */}
                        {isGroupHighlighted && (
                            <span
                                className="absolute left-0 top-2 bottom-2 w-1 bg-theme-primary rounded-r-full"
                                aria-hidden="true"
                            />
                        )}

                        <button
                            type="button"
                            onClick={(e) => {
                                if (collapsed) {
                                    handleCollapsedGroupClick(e, item);
                                } else {
                                    toggleGroup(item.name);
                                }
                            }}
                            aria-expanded={collapsed ? Boolean(hoverCard?.item.name === item.name) : isExpanded}
                            aria-label={collapsed ? `Mở menu nhóm ${item.name}` : undefined}
                            className={cn(
                                "flex items-center flex-1 min-w-0 text-left cursor-pointer",
                                collapsed ? "justify-center" : "gap-2.5"
                            )}
                        >
                            {/* Hộp Icon theo Theme cho Nhóm Chính */}
                            <div
                                className={cn(
                                    "flex-shrink-0 w-7 h-7 flex items-center justify-center transition-all duration-200",
                                    activeTheme.iconContainerClass,
                                    isGroupHighlighted
                                        ? "bg-theme-active shadow-xs"
                                        : "bg-theme-soft text-theme-primary border border-theme-subtle/70"
                                )}
                            >
                                <ThemeIcon href={item.href} itemName={item.name} className="h-4 w-4" />
                            </div>

                            {!collapsed && (
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span className="truncate text-[13px] leading-tight">
                                            {item.name}
                                        </span>
                                        <span
                                            className={cn(
                                                "text-[10px] px-1.5 py-0.2 rounded-full font-bold",
                                                isGroupHighlighted
                                                    ? "bg-theme-active"
                                                    : "bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                                            )}
                                        >
                                            {item.children.length}
                                        </span>
                                    </div>
                                </div>
                            )}
                        </button>

                        {!collapsed && (
                            <div className="flex items-center gap-1 ml-1">
                                {hasActiveChild && (
                                    <span
                                        className="w-2 h-2 rounded-full bg-theme-primary animate-pulse"
                                        title="Đang mở chức năng trong nhóm này"
                                    />
                                )}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        toggleGroup(item.name);
                                    }}
                                    className="p-1 text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-md transition-colors cursor-pointer"
                                    title={isExpanded ? "Thu gọn nhóm" : "Mở rộng nhóm"}
                                    aria-label="Toggle group"
                                >
                                    {isExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5 transition-transform duration-200" />
                                    ) : (
                                        <ChevronRight className="h-3.5 w-3.5 transition-transform duration-200" />
                                    )}
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Danh sách Chức năng Phụ (Children) có Đường kẻ Nhánh cây (Tree Guide Line) */}
                    {showChildren && (
                        <div className="ml-5 pl-2.5 border-l-2 border-theme-subtle space-y-1 mt-1 mb-1.5 animate-in slide-in-from-top-1 duration-150">
                            {item.children.map(child => renderNavigationItem(child, level + 1, item))}
                        </div>
                    )}
                </div>
            );
        }

        // 2. RENDER MỤC CHỨC NĂNG ĐƠN LẺ HOẶC CHỨC NĂNG CON (SUB-ITEM)
        if (!item.href) return null;

        const isActive = isItemActive(item);
        const isTopLevelItem = level === 0;

        return (
            <div key={item.name} className="relative">
                <Link
                    href={item.href}
                    onClick={onMobileClose}
                    onMouseEnter={(e) => handleMouseEnterItem(e, item, parentGroup)}
                    onMouseLeave={handleMouseLeaveItem}
                    className={cn(
                        "flex items-center rounded-theme-card transition-all duration-200 ease-in-out group relative",
                        collapsed ? "px-2 py-2.5 justify-center" : isTopLevelItem ? "px-2.5 py-2 gap-2.5" : "px-2.5 py-1.5 gap-2.5",
                        isActive
                            ? "bg-theme-active font-bold shadow-sm"
                            : isTopLevelItem
                                ? "text-slate-700 dark:text-slate-200 font-semibold hover:bg-theme-soft hover:text-theme-primary"
                                : "text-slate-600 dark:text-slate-300 font-medium hover:bg-theme-soft hover:text-theme-primary"
                    )}
                >
                    {/* Thanh chỉ báo dọc bên trái khi mục đang Active */}
                    {isActive && (
                        <span
                            className="absolute -left-2.5 top-1.5 bottom-1.5 w-1 bg-theme-primary rounded-r-full"
                            aria-hidden="true"
                        />
                    )}

                    {/* Icon đồng bộ theo Theme cho mục đơn lẻ & mục con */}
                    <div
                        className={cn(
                            "flex-shrink-0 flex items-center justify-center transition-colors duration-200",
                            isTopLevelItem
                                ? cn(
                                      "w-7 h-7",
                                      activeTheme.iconContainerClass,
                                      isActive
                                          ? "bg-white/20 text-white"
                                          : "bg-theme-soft text-theme-primary border border-theme-subtle/70"
                                  )
                                : "w-4 h-4"
                        )}
                    >
                        <ThemeIcon
                            href={item.href}
                            itemName={item.name}
                            className={cn(
                                "h-4 w-4 transition-colors duration-200",
                                isActive
                                    ? "text-white"
                                    : isTopLevelItem
                                        ? "text-theme-primary"
                                        : "text-slate-500 dark:text-slate-400 group-hover:text-theme-primary"
                            )}
                        />
                    </div>

                    {!collapsed && (
                        <div className="flex-1 min-w-0 flex items-center justify-between gap-1.5">
                            <span className={cn("truncate leading-tight", isTopLevelItem ? "text-[13px]" : "text-xs")}>
                                {item.name.trim()}
                            </span>

                            <div className="flex items-center gap-1 shrink-0">
                                {item.href === '/menu/cauhinhnguyenlieu' && unconfiguredBomCount > 0 && (
                                    <span
                                        className={cn(
                                            "inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] font-bold rounded-full leading-none",
                                            isActive
                                                ? "bg-white text-red-600"
                                                : "bg-red-100 text-red-700 border border-red-200"
                                        )}
                                        title={`Còn ${unconfiguredBomCount} món chưa cấu hình định lượng nguyên liệu (BOM)`}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-ping" />
                                        {unconfiguredBomCount} thiếu BOM
                                    </span>
                                )}
                                {item.name === 'Đơn hàng' ? (
                                    <TodayOrdersBadge />
                                ) : null}

                                {isActive && (
                                    <span
                                        className="w-1.5 h-1.5 rounded-full bg-white shadow-xs"
                                        title="Đang chọn"
                                    />
                                )}
                            </div>
                        </div>
                    )}
                </Link>
            </div>
        );
    };

    if (isLoading) {
        return (
            <div
                className={cn(
                    "fixed inset-y-0 lg:top-16 left-0 bottom-0 z-50 lg:z-30 flex flex-col bg-white dark:bg-slate-900 border-r border-gray-200 dark:border-slate-800 shadow-sm transition-all duration-300 ease-in-out",
                    collapsed ? "w-16" : "w-64 max-w-[82vw]",
                    mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
                    className
                )}
            >
                <div className="p-4 flex items-center justify-center">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600"></div>
                </div>
            </div>
        );
    }

    return (
        <>
            {/* Mobile overlay */}
            {mobileOpen && (
                <div
                    className="fixed inset-0 z-[49] bg-black/50 backdrop-blur-[1px] lg:hidden"
                    onClick={onMobileClose}
                />
            )}

            {/* Sidebar Container */}
            <aside
                ref={sidebarRef}
                aria-label="Thanh điều hướng chức năng chính"
                className={cn(
                    "fixed inset-y-0 lg:top-16 left-0 bottom-0 z-50 lg:z-30 flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-xl lg:shadow-sm transition-all duration-300 ease-in-out safe-bottom-bar",
                    collapsed ? "w-16" : "w-64 max-w-[82vw]",
                    mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
                    className
                )}
            >
                {/* Header riêng cho Mobile Drawer (tránh nút × đè lên ô tìm kiếm) */}
                <div className="lg:hidden flex items-center justify-between px-3.5 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
                    <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        Menu chức năng
                    </span>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={onMobileClose}
                        aria-label="Đóng menu điều hướng"
                        className="h-8 w-8 text-slate-600 dark:text-slate-300"
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                {/* Ô Tìm kiếm nhanh chức năng (khi Sidebar mở rộng - gọn gàng, không lặp lại Breadcrumb Header) */}
                {!collapsed && (
                    <div className="px-3 pt-2.5 pb-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-900/50">
                        <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="text"
                                aria-label="Tìm nhanh chức năng trong menu"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Tìm nhanh chức năng…"
                                className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                    aria-label="Xóa tìm kiếm menu"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* Navigation List chia theo 3 Phân khu Chính / Quản lý / Cài đặt */}
                <nav
                    onScroll={() => {
                        if (hoverOpenTimeoutRef.current) {
                            clearTimeout(hoverOpenTimeoutRef.current);
                            hoverOpenTimeoutRef.current = null;
                        }
                        if (hoverCard) setHoverCard(null);
                    }}
                    className={cn(
                        "flex-1 px-2.5 py-3 pb-8 pb-safe space-y-4",
                        "overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent"
                    )}
                >
                    {groupedBySection.length > 0 ? (
                        <>
                            {groupedBySection.map(({ section, items }) => {
                                const isAdvancedSection = section.id !== 'core';
                                const hideOnMobileDrawer =
                                    mobileOpen &&
                                    isAdvancedSection &&
                                    !showAdvancedMobileSections &&
                                    !searchQuery.trim();

                                return (
                                    <div
                                        key={section.id}
                                        className={cn('space-y-1', hideOnMobileDrawer && 'hidden lg:block')}
                                    >
                                        {!collapsed ? (
                                            <div
                                                className="px-2 pt-1.5 pb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none"
                                                title={section.description}
                                            >
                                                <span className="flex items-center gap-1.5">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-theme-primary opacity-75" />
                                                    <span>{section.label}</span>
                                                </span>
                                            </div>
                                        ) : (
                                            <div
                                                className="mx-auto w-6 border-t border-slate-200 dark:border-slate-800 my-1"
                                                title={section.label}
                                            />
                                        )}

                                        <div className="space-y-1">
                                            {items.map(item => renderNavigationItem(item))}
                                        </div>
                                    </div>
                                );
                            })}

                            {mobileOpen && !searchQuery.trim() && groupedBySection.some(({ section }) => section.id !== 'core') && (
                                <div className="lg:hidden pt-2 border-t border-slate-200 dark:border-slate-800">
                                    <button
                                        type="button"
                                        aria-expanded={showAdvancedMobileSections}
                                        onClick={() => setShowAdvancedMobileSections((prev) => !prev)}
                                        className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                                    >
                                        <span>
                                            {showAdvancedMobileSections
                                                ? 'Ẩn mục quản trị (khuyên dùng PC)'
                                                : 'Mở thêm Quản lý & Cài đặt (PC)'}
                                        </span>
                                        {showAdvancedMobileSections ? (
                                            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        ) : (
                                            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="text-center text-gray-500 text-xs py-8 px-2">
                            {searchQuery ? (
                                <div>
                                    <p className="font-medium text-slate-600 dark:text-slate-300 mb-1">
                                        Không tìm thấy chức năng "{searchQuery}"
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                                    >
                                        Hiện tất cả chức năng
                                    </button>
                                </div>
                            ) : (
                                <div>
                                    <div className="text-gray-400 mb-1">Không có menu</div>
                                    <div className="text-[11px] text-gray-400">
                                        Bạn chưa được cấp quyền truy cập
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </nav>

                {/* Machine Feature State Control (Mục #8) — ẩn trên mobile drawer để rộng chỗ */}
                {!collapsed && (
                    <div className="hidden lg:flex p-3 border-t border-stone-200/80 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/70 items-center justify-between text-[11px]">
                        <div className="flex items-center space-x-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                            <span className="text-slate-500 dark:text-slate-400 font-medium">Theo máy này</span>
                            <div className="relative group cursor-help inline-flex items-center">
                                <HelpCircle className="w-3.5 h-3.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors" />
                                <div className="absolute bottom-full left-0 mb-2 w-60 p-2.5 bg-white/98 dark:bg-slate-900/98 text-slate-700 dark:text-slate-200 text-[11px] rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pointer-events-none leading-relaxed border border-stone-200/90 dark:border-slate-700/80 backdrop-blur-md">
                                    <div className="font-semibold text-slate-900 dark:text-white mb-0.5">Trạng thái huy hiệu theo máy</div>
                                    Đặt lại lịch sử truy cập trên trình duyệt này để hiển thị lại các nhãn <strong>Mới</strong> / <strong>Hot</strong> trên menu.
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                resetFeatureTracker();
                                toast.success('Đã khôi phục trạng thái huy hiệu tính năng về mặc định!');
                            }}
                            className="text-theme-primary hover:opacity-80 font-semibold hover:underline flex items-center gap-1 transition-opacity cursor-pointer"
                            title="Khôi phục trạng thái Hot/Mới ban đầu cho máy này"
                        >
                            <RotateCcw className="w-3 h-3" />
                            Reset
                        </button>
                    </div>
                )}
            </aside>

            {/* SMART FLOATING HOVER INFO CARD — Đồng bộ Sáng/Tối, gọn gàng, chỉ hiện danh sách con khi Sidebar thu gọn */}
            {hoverCard && (() => {
                const showCollapsedChildren =
                    collapsed &&
                    Boolean(hoverCard.item.isGroup && hoverCard.item.children && hoverCard.item.children.length > 0);
                return (
                    <div
                        ref={hoverCardRef}
                        onMouseEnter={handleMouseEnterHoverCard}
                        onMouseLeave={handleMouseLeaveItem}
                        style={{
                            top: `${hoverCard.top}px`,
                            left: `${hoverCard.left}px`,
                        }}
                        className={cn(
                            "hidden lg:block fixed z-[9999] rounded-2xl bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 shadow-[0_14px_36px_-8px_rgba(15,23,42,0.22)] border border-stone-200/90 dark:border-slate-700/80 backdrop-blur-md p-3 animate-in fade-in zoom-in-95 duration-150",
                            showCollapsedChildren ? "w-72" : "w-64"
                        )}
                    >
                        {/* Cầu nối hover vô hình lấp khoảng trống 12px giữa Sidebar và thẻ */}
                        <span
                            aria-hidden="true"
                            className="absolute -left-4 top-0 bottom-0 w-4"
                        />

                        {/* Mũi tên chỉ đúng vào mục đang hover */}
                        <span
                            aria-hidden="true"
                            style={{ top: `${hoverCard.arrowTop - 6}px` }}
                            className="absolute -left-[6px] w-3 h-3 rotate-45 bg-white/95 dark:bg-slate-900/95 border-l border-b border-stone-200/90 dark:border-slate-700/80"
                        />

                        {/* Header gọn */}
                        <div className="flex items-start gap-2.5 pb-2 border-b border-stone-100 dark:border-slate-800">
                            <div
                                className={cn(
                                    "w-8 h-8 bg-theme-soft text-theme-primary border border-theme-subtle flex items-center justify-center shrink-0 mt-0.5",
                                    activeTheme.iconContainerClass
                                )}
                            >
                                <ThemeIcon
                                    href={hoverCard.item.href}
                                    itemName={hoverCard.item.name}
                                    className="w-4 h-4"
                                />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-1.5">
                                    {hoverCard.item.href ? (
                                        <Link
                                            href={hoverCard.item.href}
                                            onClick={() => {
                                                setHoverCard(null);
                                                onMobileClose();
                                            }}
                                            className="font-bold text-[13px] text-slate-900 dark:text-white hover:text-theme-primary truncate transition-colors"
                                        >
                                            {hoverCard.item.name.trim()}
                                        </Link>
                                    ) : (
                                        <h4 className="font-bold text-[13px] text-slate-900 dark:text-white truncate">
                                            {hoverCard.item.name.trim()}
                                        </h4>
                                    )}
                                    {isItemActive(hoverCard.item) && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 shrink-0">
                                            <CheckCircle2 className="w-2.5 h-2.5" />
                                            Đang mở
                                        </span>
                                    )}
                                </div>
                                {hoverCard.parentGroup && (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                        Nhóm: <span className="font-medium text-slate-700 dark:text-slate-300">{hoverCard.parentGroup.name}</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Mô tả ngắn gọn tối đa 2 dòng */}
                        <div className="pt-2 space-y-2 text-xs">
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                                {hoverCard.item.description || 'Chức năng quản lý và vận hành hệ thống H2MilkTea.'}
                            </p>

                            {/* Chỉ liệt kê danh sách chức năng con khi Sidebar đang thu gọn để bấm nhanh 1 chạm */}
                            {showCollapsedChildren && hoverCard.item.children && (
                                <div className="pt-2 border-t border-stone-100 dark:border-slate-800 space-y-1">
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">
                                        Mở nhanh ({hoverCard.item.children.length})
                                    </div>
                                    <div className="grid grid-cols-1 gap-1 max-h-48 overflow-y-auto pr-0.5">
                                        {hoverCard.item.children.map((child) => {
                                            const childActive = isItemActive(child);
                                            return (
                                                <Link
                                                    key={child.name}
                                                    href={child.href || '#'}
                                                    onClick={() => {
                                                        setHoverCard(null);
                                                        onMobileClose();
                                                    }}
                                                    className={cn(
                                                        "flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors",
                                                        childActive
                                                            ? "bg-theme-soft text-theme-primary font-semibold border border-theme-subtle"
                                                            : "text-slate-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800"
                                                    )}
                                                >
                                                    <ThemeIcon href={child.href} itemName={child.name} className="w-3.5 h-3.5 shrink-0" />
                                                    <span className="truncate font-medium">{child.name.trim()}</span>
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Footer gợi ý quyền sử dụng */}
                        {hoverCard.item.roleHint && (
                            <div className="mt-2 pt-2 border-t border-stone-100 dark:border-slate-800 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                    Dành cho: <strong className="font-medium text-slate-700 dark:text-slate-200">{hoverCard.item.roleHint}</strong>
                                </span>
                            </div>
                        )}
                    </div>
                );
            })()}
        </>
    );
}
