'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bot,
  X,
  Send,
  Mic,
  Loader2,
  Copy,
  Check,
  Sparkles,
  ArrowRight,
  Monitor,
  ChefHat,
  Package,
  Utensils,
  Receipt,
  Users,
  Settings,
  BarChart,
  Plus,
  Minus,
  Trash2,
  ArrowRightLeft,
  CreditCard,
  Shield,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import toast from 'react-hot-toast';
import { getAppearanceSettings, applyAppearanceSettings } from '@/utils/appearanceSettings';
import authUtils from '@/utils/authUtils';
import {
  resolveChatAccountKey,
  purgeLegacyUnscopedChatStorage,
  loadScopedGlobalChat,
  saveScopedGlobalChatMessages,
  saveScopedGlobalChatSessions,
} from '@/lib/ai/chatStorage';
import {
  dispatchPosCommand,
  requestPosSnapshot,
  type PosAiCommand,
} from '@/lib/pos/commandBus';
import { installRuntimeErrorListeners } from '@/lib/ai/runtimeErrorBuffer';
import { isInactiveTableStatus } from '@/lib/ai/table';
import {
  AI_SETTINGS_UPDATED_EVENT,
  DEFAULT_AI_AGENT_PERMISSIONS,
  normalizeAiAgentPermissions,
  type AIAgentPermissions,
} from '@/lib/ai/permissions';
import {
  shouldInvokeSupportClassifier,
  collectClientDiagnostics,
  classifySupportWithResilience,
  evaluateSupportDecision,
} from '@/lib/ai/supportDiagnostics';
import { SupportActionCard, type SupportCardPayload } from '@/components/SupportActionCard';
import { useDraggableFloatingBubble } from '@/hooks/useDraggableFloatingBubble';
import { useVoiceInput } from '@/hooks/useVoiceInput';
import { AssistantChatHeader } from '@/components/assistant/AssistantChatHeader';
import { buildDisambiguationReply } from '@/components/assistant/disambiguationHelper';
import {
  SUGAR_CYCLE,
  ICE_CYCLE,
  QUICK_TOPPINGS,
  type AssistantOrderItem,
  type DisambiguationCandidate,
  type CartDiffEntry,
  type ChatMessage,
  type ChatSessionRecord,
  type PageContextInfo,
} from '@/components/assistant/types';

export type { AssistantOrderItem, DisambiguationCandidate, CartDiffEntry, ChatMessage };

async function fetchLiveTableData(
  tableName: 'DSBAN' | 'HOADON' | 'NGUYENLIEU' | 'NHAPXUATKHO'
): Promise<{ rows: any[]; source: 'api' | 'local' }> {
  try {
    const res = await fetch(`/api/db?table=${encodeURIComponent(tableName)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.data)) {
        return { rows: json.data, source: 'api' };
      }
    }
  } catch {
    // Cloud API unavailable
  }

  return { rows: [], source: 'api' };
}

// Bảng ánh xạ ngữ cảnh các trang trong hệ thống (Mục #16)
const PAGE_CONTEXT_MAP: Record<string, PageContextInfo> = {
  '/pos': {
    name: 'Máy Bán Hàng POS',
    category: 'Bán hàng',
    description: 'Order đồ uống, chọn bàn, tính tiền, in tem nhãn ly',
    icon: <Monitor className="h-4 w-4 text-indigo-500" />,
    suggestedChips: [
      'In tem dán ly',
      'In hóa đơn thanh toán',
      'Gửi đơn sang bếp pha chế',
      'Thanh toán tại quầy',
      'Đọc màn hình hiện tại',
    ],
  },
  '/kitchen': {
    name: 'Màn hình Bếp KDS',
    category: 'Pha chế',
    description: 'Theo dõi đơn chờ làm, thời gian pha chế và hoàn thành món',
    icon: <ChefHat className="h-4 w-4 text-orange-500" />,
    suggestedChips: [
      'Đơn nào đang chờ lâu nhất?',
      'Quy trình ra món như thế nào?',
      'Đến máy bán hàng POS',
      'Cài đặt chuông báo bếp',
    ],
  },
  '/orders': {
    name: 'Quản Lý Đơn Hàng',
    category: 'Doanh thu',
    description: 'Tra cứu lịch sử hóa đơn, in lại bill và đối soát ca',
    icon: <Receipt className="h-4 w-4 text-blue-500" />,
    suggestedChips: [
      'Cách in lại hóa đơn?',
      'Hôm nay bán được bao nhiêu đơn?',
      'Đến màn hình POS bán hàng',
    ],
  },
  '/menu/products': {
    name: 'Quản Lý Thực Đơn',
    category: 'Danh mục',
    description: 'Thêm/sửa món, cập nhật giá bán, phân loại trà sữa & cà phê',
    icon: <Utensils className="h-4 w-4 text-emerald-500" />,
    suggestedChips: [
      'Làm thế nào để thêm món mới?',
      'Quy định size M và size L?',
      'Món nào đang có giá cao nhất?',
      'Đến trang bán hàng POS',
    ],
  },
  '/inventory': {
    name: 'Quản Lý Kho Hàng',
    category: 'Kho vận',
    description: 'Kiểm kê kho, theo dõi tồn kho nguyên liệu và cảnh báo hết hạn',
    icon: <Package className="h-4 w-4 text-amber-500" />,
    suggestedChips: [
      'Nguyên liệu nào sắp hết hàng?',
      'Cách tạo phiếu kiểm kê?',
      'Dự báo nguyên liệu tuần tới',
      'Đến trang cài đặt',
    ],
  },
  '/khachhang': {
    name: 'Khách Hàng & Hội Viên',
    category: 'CRM',
    description: 'Quản lý thông tin khách, tích điểm và phân hạng VIP/Kim cương',
    icon: <Users className="h-4 w-4 text-purple-500" />,
    suggestedChips: [
      'Khách VIP được giảm bao nhiêu %?',
      'Chính sách tích điểm hội viên?',
      'Cách thêm khách hàng mới',
    ],
  },
  '/receipt-settings': {
    name: 'Cài Đặt Mẫu In & VAT',
    category: 'Hệ thống',
    description: 'Cấu hình mẫu hóa đơn, in tem dán ly, thuế VAT và khu bếp',
    icon: <Settings className="h-4 w-4 text-slate-500" />,
    suggestedChips: [
      'Cách cấu hình thuế VAT 8% hoặc 10%?',
      'Cài đặt máy in tem nhãn ly 50x30',
      'Bật âm thanh chuông báo khu bếp',
      'Mở màn hình bếp /kitchen',
    ],
  },
  '/reports': {
    name: 'Báo Cáo Thống Kê',
    category: 'Báo cáo',
    description: 'Biểu đồ doanh thu, món bán chạy và hiệu suất kinh doanh',
    icon: <BarChart className="h-4 w-4 text-rose-500" />,
    suggestedChips: [
      'Doanh thu hôm nay thế nào?',
      'Top món bán chạy nhất quán?',
      'Đến trang quản lý đơn hàng',
    ],
  },
  '/tables': {
    name: 'Quản lý Sơ đồ Bàn',
    category: 'Phục vụ',
    description: 'Quản lý danh sách bàn, khu vực phục vụ, sức chứa và tạo bàn hàng loạt',
    icon: <Utensils className="h-4 w-4 text-teal-500" />,
    suggestedChips: [
      'Xem danh sách bàn trống',
      'Tạo nhanh 5 bàn khu vực Vườn',
      'Tình trạng bàn hiện tại',
      'Đến máy bán hàng POS',
    ],
  },
  '/menu/nguyenlieu': {
    name: 'Quản Lý Nguyên Liệu',
    category: 'Kho vận',
    description: 'Theo dõi tồn kho, đơn giá nhập và cảnh báo nguyên liệu sắp hết',
    icon: <Package className="h-4 w-4 text-amber-500" />,
    suggestedChips: [
      'Nguyên liệu nào sắp hết hàng?',
      'Tổng giá trị tồn kho hiện tại?',
      'Mở cấu hình định mức BOM',
    ],
  },
  '/menu/cauhinhnguyenlieu': {
    name: 'Định Mức Công Thức BOM',
    category: 'Kho vận',
    description: 'Thiết lập công thức pha chế, định lượng nguyên liệu và giá vốn COGS cho từng món',
    icon: <Utensils className="h-4 w-4 text-emerald-500" />,
    suggestedChips: [
      'Món nào chưa cấu hình BOM?',
      'Nguyên liệu nào sắp hết hàng?',
      'Mở danh mục thực đơn',
    ],
  },
  '/nhanvien': {
    name: 'Quản Lý Nhân Viên',
    category: 'Nhân sự',
    description: 'Quản lý danh sách nhân sự, chức vụ và phân quyền truy cập hệ thống',
    icon: <Users className="h-4 w-4 text-indigo-500" />,
    suggestedChips: [
      'Phân quyền Thu ngân và Pha chế khác nhau thế nào?',
      'Cách tạo tài khoản nhân viên mới?',
      'Đến báo cáo doanh thu nhân viên',
    ],
  },
  '/settings/ai': {
    name: 'Cài Đặt Trợ Lý AI & RAG',
    category: 'Hệ thống',
    description: 'Bật/tắt quyền thao tác AI, cấu hình alias, kho tri thức RAG và nhật ký kiểm toán',
    icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
    suggestedChips: [
      'Chính sách an toàn của Trợ lý AI?',
      'Cách thêm từ viết tắt món cho AI?',
      'Đến máy bán hàng POS',
    ],
  },
  '/settingdata': {
    name: 'Quản Trị & Sao Lưu Dữ Liệu',
    category: 'Hệ thống',
    description: 'Kiểm tra sức khỏe CSDL, xuất/nhập dữ liệu và đồng bộ sao lưu',
    icon: <Settings className="h-4 w-4 text-slate-500" />,
    suggestedChips: [
      'Cách sao lưu dữ liệu an toàn?',
      'Đến màn hình cài đặt hệ thống',
    ],
  },
};

const DEFAULT_PAGE_CONTEXT: PageContextInfo = {
  name: 'H2 MilkTea Dashboard',
  category: 'Hệ thống',
  description: 'Phần mềm quản trị & vận hành quán trà sữa H2',
  icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
  suggestedChips: [
    'Đi đến máy bán hàng POS',
    'Mở màn hình bếp pha chế',
    'Xem danh mục thực đơn',
    'Cài đặt mẫu in & VAT',
  ],
};

function resolvePageContext(pathname: string): PageContextInfo {
  if (PAGE_CONTEXT_MAP[pathname]) {
    return PAGE_CONTEXT_MAP[pathname];
  }
  if (pathname.startsWith('/reports/')) {
    return {
      ...PAGE_CONTEXT_MAP['/reports'],
      name:
        pathname === '/reports/customers'
          ? 'Báo Cáo Khách Hàng'
          : pathname === '/reports/bestsellers'
            ? 'Báo Cáo Món Bán Chạy'
            : pathname === '/reports/staff'
              ? 'Báo Cáo Nhân Viên'
              : pathname === '/reports/comprehensive'
                ? 'Báo Cáo Tổng Hợp'
                : pathname === '/reports/sales'
                  ? 'Báo Cáo Doanh Thu'
                  : PAGE_CONTEXT_MAP['/reports'].name,
    };
  }
  if (pathname.startsWith('/inventory/')) {
    return {
      ...PAGE_CONTEXT_MAP['/inventory'],
      name:
        pathname === '/inventory/transactions'
          ? 'Nhập Xuất Kho'
          : pathname === '/inventory/stocktake'
            ? 'Kiểm Kê Kho'
            : pathname === '/inventory/suppliers'
              ? 'Nhà Cung Cấp'
              : pathname === '/inventory/forecast'
                ? 'Dự Báo Nguyên Liệu'
                : PAGE_CONTEXT_MAP['/inventory'].name,
    };
  }
  if (pathname.startsWith('/menu/')) {
    return PAGE_CONTEXT_MAP['/menu/products'];
  }
  if (pathname.startsWith('/settings/')) {
    return PAGE_CONTEXT_MAP['/receipt-settings'];
  }
  return DEFAULT_PAGE_CONTEXT;
}

export function GlobalAssistant() {
  const pathname = usePathname() || '/';
  const router = useRouter();

  // Xác định ngữ cảnh trang hiện tại (hỗ trợ cả các route con /reports/*, /inventory/*, /menu/*, /settings/*)
  const pageContext = resolvePageContext(pathname);

  const isPOS = pathname === '/pos' || pathname?.startsWith('/pos');

  const [isOpen, setIsOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [hasMobileBottomNav, setHasMobileBottomNav] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 420,
    height: 560,
  });

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => `sess_${Date.now()}`);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [accountKey, setAccountKey] = useState<string | null>(null);
  const [loadedAccountKey, setLoadedAccountKey] = useState<string | null>(null);

  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const handleSendMessageRef = useRef<((text?: string) => Promise<void>) | null>(null);
  const {
    isRecording,
    isTranscribing,
    recordingSeconds,
    startOrStopVoice,
  } = useVoiceInput({
    context: isPOS ? 'pos' : 'general',
    onInterimTranscript: (text) => setInputValue(text),
    onFinalTranscript: (text) => {
      setInputValue(text);
      void handleSendMessageRef.current?.(text);
    },
    onError: (message) => toast.error(message),
  });
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [agentPermissions, setAgentPermissions] = useState<AIAgentPermissions>(
    () => ({ ...DEFAULT_AI_AGENT_PERMISSIONS })
  );

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatWindowRef = useRef<HTMLDivElement>(null);
  const isResizingRef = useRef(false);
  const requestIdRef = useRef(0);
  const [isResizing, setIsResizing] = useState(false);

  // Lắng nghe lỗi runtime phía trình duyệt (Ring Buffer 10 lỗi, tự ẩn thông tin nhạy cảm)
  useEffect(() => {
    installRuntimeErrorListeners();
  }, []);

  // Tải & đồng bộ thời gian thực các cần gạt quyền AI Agent từ /api/ai/settings
  useEffect(() => {
    let active = true;
    fetch('/api/ai/settings')
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.settings?.agentPermissions) {
          setAgentPermissions(normalizeAiAgentPermissions(data.settings.agentPermissions));
        }
      })
      .catch(() => {});

    const handleAiSettingsUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ agentPermissions?: unknown }>;
      if (customEvent.detail && 'agentPermissions' in customEvent.detail) {
        setAgentPermissions(normalizeAiAgentPermissions(customEvent.detail.agentPermissions));
      }
    };
    window.addEventListener(AI_SETTINGS_UPDATED_EVENT, handleAiSettingsUpdated);
    return () => {
      active = false;
      window.removeEventListener(AI_SETTINGS_UPDATED_EVENT, handleAiSettingsUpdated);
    };
  }, []);

  // Đồng bộ cỡ chữ và font chữ Chatbot từ Appearance Settings
  useEffect(() => {
    try {
      applyAppearanceSettings(getAppearanceSettings());
    } catch {}
    const handleAppearanceUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        applyAppearanceSettings(customEvent.detail);
      } else {
        applyAppearanceSettings(getAppearanceSettings());
      }
    };
    window.addEventListener('h2_appearance_settings_updated', handleAppearanceUpdate);
    return () => window.removeEventListener('h2_appearance_settings_updated', handleAppearanceUpdate);
  }, []);

  // Nhận diện màn hình di động (< 640px) và vùng hiển thị MobileBottomNav (< 768px, khớp md:hidden)
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
      setHasMobileBottomNav(window.innerWidth < 768);
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Kéo di chuyển nút nổi FAB độc lập hoàn toàn với cuộn nền (Pointer Events + setPointerCapture)
  const {
    elementRef: fabRef,
    position: fabPosition,
    positionStyle: fabPositionStyle,
    isDragging: isDraggingFab,
    dragHandlers: fabDragHandlers,
    consumeDragFlag: consumeFabDragFlag,
  } = useDraggableFloatingBubble<HTMLButtonElement>({
    storageKey: 'h2_global_assistant_fab_pos',
    margin: 10,
    dragThreshold: 6,
    fallbackWidth: 52,
    fallbackHeight: 52,
    topInset: 64,
    bottomInset: hasMobileBottomNav ? (isPOS ? 156 : 84) : 16,
  });

  // Kéo di chuyển cửa sổ Chat (Draggable Window)
  const [windowPosition, setWindowPosition] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const isDraggingWindowRef = useRef(false);
  const windowStartRef = useRef<{ startX: number; startY: number; startLeft: number; startTop: number }>({
    startX: 0,
    startY: 0,
    startLeft: 0,
    startTop: 0,
  });

  const handleWindowDragStart = (clientX: number, clientY: number) => {
    if (isMaximized || isMobile) return;
    const el = chatWindowRef.current;
    if (!el) return;

    isDraggingWindowRef.current = false;
    const rect = el.getBoundingClientRect();

    windowStartRef.current = {
      startX: clientX,
      startY: clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };

    el.style.transition = 'none';
    el.style.willChange = 'left, top';

    let rafId: number | null = null;
    let latestX = rect.left;
    let latestY = rect.top;

    const applyDOM = () => {
      el.style.left = `${latestX}px`;
      el.style.top = `${latestY}px`;
      el.style.bottom = 'auto';
      el.style.right = 'auto';
      rafId = null;
    };

    const handleMove = (moveX: number, moveY: number) => {
      const deltaX = moveX - windowStartRef.current.startX;
      const deltaY = moveY - windowStartRef.current.startY;
      if (!isDraggingWindowRef.current && Math.hypot(deltaX, deltaY) > 3) {
        isDraggingWindowRef.current = true;
        setIsDraggingWindow(true);
      }
      if (isDraggingWindowRef.current) {
        const curW = el.offsetWidth || dimensions.width;
        const curH = el.offsetHeight || dimensions.height;
        latestX = Math.max(10, Math.min(window.innerWidth - curW - 10, windowStartRef.current.startLeft + deltaX));
        latestY = Math.max(10, Math.min(window.innerHeight - curH - 10, windowStartRef.current.startTop + deltaY));
        if (!rafId) {
          rafId = requestAnimationFrame(applyDOM);
        }
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      handleMove(e.clientX, e.clientY);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        handleMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const handleEnd = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleEnd);

      if (rafId) {
        cancelAnimationFrame(rafId);
        applyDOM();
      }

      el.style.transition = '';
      el.style.willChange = '';
      setIsDraggingWindow(false);

      if (isDraggingWindowRef.current) {
        setWindowPosition({ x: latestX, y: latestY });
        try {
          localStorage.setItem('h2_global_assistant_window_pos', JSON.stringify({ x: latestX, y: latestY }));
        } catch {}
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleEnd);
  };

  const getDefaultGreetingMessage = useCallback((): ChatMessage => ({
    role: 'assistant',
    content: `Xin chào! Mình là Trợ lý AI H2 MilkTea. Hiện bạn đang ở **${pageContext.name}**. Bạn cần hỗ trợ gì hôm nay? 🧋`,
  }), [pageContext.name]);

  const getDefaultGreetingRef = useRef(getDefaultGreetingMessage);
  getDefaultGreetingRef.current = getDefaultGreetingMessage;

  // Đồng bộ câu chào mở đầu theo ngữ cảnh trang hiện tại khi người dùng chưa gửi tin nhắn nào
  useEffect(() => {
    setMessages((prev) => {
      if (
        prev.length === 1 &&
        prev[0]?.role === 'assistant' &&
        prev[0].content.startsWith('Xin chào! Mình là Trợ lý AI H2 MilkTea.')
      ) {
        const nextGreeting = getDefaultGreetingMessage();
        if (prev[0].content !== nextGreeting.content) {
          return [nextGreeting];
        }
      }
      return prev;
    });
  }, [getDefaultGreetingMessage]);

  // Đồng bộ tài khoản đang đăng nhập & dọn các key legacy không phân tài khoản
  useEffect(() => {
    const syncAccount = () => {
      purgeLegacyUnscopedChatStorage();
      const userData = authUtils.getUserData() as Record<string, unknown> | null;
      const nextKey = resolveChatAccountKey(userData);
      setAccountKey(nextKey);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'userData' || e.key === 'authToken') {
        syncAccount();
      }
    };

    syncAccount();
    window.addEventListener('h2_auth_changed', syncAccount);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('h2_auth_changed', syncAccount);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // 1a. Khôi phục kích thước & vị trí cửa sổ chat (gắn theo thiết bị)
  useEffect(() => {
    try {
      const savedDim = localStorage.getItem('h2_global_assistant_size');
      if (savedDim) {
        const parsed = JSON.parse(savedDim);
        if (parsed.width && parsed.height) {
          setDimensions(parsed);
        }
      }
      const savedWin = localStorage.getItem('h2_global_assistant_window_pos');
      if (savedWin) {
        const pw = JSON.parse(savedWin);
        if (typeof pw.x === 'number' && typeof pw.y === 'number') {
          setWindowPosition(pw);
        }
      }
    } catch {
      // Bỏ qua lỗi truy cập storage
    }
  }, []);

  // 1b. Khôi phục phiên chat và lịch sử chat cô lập theo từng tài khoản
  useEffect(() => {
    // Hủy mọi request AI đang chạy dở khi đăng xuất hoặc chuyển tài khoản
    requestIdRef.current += 1;
    setIsLoading(false);

    if (!accountKey) {
      setLoadedAccountKey(null);
      setSessions([]);
      setMessages([]);
      setCurrentSessionId(`sess_${Date.now()}`);
      setShowHistoryPanel(false);
      setInputValue('');
      setIsOpen(false);
      return;
    }

    const { messages: savedMessages, sessions: savedSessions } = loadScopedGlobalChat<
      ChatMessage,
      ChatSessionRecord
    >(accountKey);

    setSessions(savedSessions);
    if (savedMessages.length > 0) {
      setMessages(savedMessages);
      if (savedMessages.some((m) => m.role === 'user') && savedSessions[0]?.id) {
        setCurrentSessionId(savedSessions[0].id);
      } else {
        setCurrentSessionId(`sess_${Date.now()}`);
      }
    } else {
      setMessages([getDefaultGreetingRef.current()]);
      setCurrentSessionId(`sess_${Date.now()}`);
    }
    setShowHistoryPanel(false);
    setLoadedAccountKey(accountKey);
  }, [accountKey]);

  // Lưu lịch sử chat hiện tại & cập nhật vào danh sách phiên gần đây theo tài khoản
  useEffect(() => {
    if (!accountKey || loadedAccountKey !== accountKey || messages.length === 0) return;

    try {
      const trimmed = messages.slice(-25);
      saveScopedGlobalChatMessages(accountKey, trimmed);

      const firstUserMsg = trimmed.find((m) => m.role === 'user');
      if (firstUserMsg) {
        const title = firstUserMsg.content.slice(0, 42) + (firstUserMsg.content.length > 42 ? '...' : '');
        const updatedAt = new Date().toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
        });

        setSessions((prev) => {
          const filtered = prev.filter((s) => s.id !== currentSessionId);
          const next: ChatSessionRecord[] = [
            {
              id: currentSessionId,
              title,
              updatedAt,
              messages: trimmed,
            },
            ...filtered,
          ].slice(0, 10);
          saveScopedGlobalChatSessions(accountKey, next);
          return next;
        });
      }
    } catch {}
  }, [messages, currentSessionId, accountKey, loadedAccountKey]);

  // Tạo cuộc trò chuyện mới (+ Mới)
  const handleStartNewChat = () => {
    setCurrentSessionId(`sess_${Date.now()}`);
    setMessages([getDefaultGreetingMessage()]);
    setShowHistoryPanel(false);
    toast.success('Đã tạo cuộc trò chuyện mới!');
  };

  // Xóa lịch sử cuộc trò chuyện hiện tại
  const handleClearCurrentChat = () => {
    const greeting = getDefaultGreetingMessage();
    setMessages([greeting]);
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== currentSessionId);
      if (accountKey && loadedAccountKey === accountKey) {
        saveScopedGlobalChatSessions(accountKey, next);
        saveScopedGlobalChatMessages(accountKey, [greeting]);
      }
      return next;
    });
    setCurrentSessionId(`sess_${Date.now()}`);
    toast.success('Đã xóa lịch sử trò chuyện!');
  };

  // Chọn xem lại một phiên chat cũ
  const handleSelectSession = (session: ChatSessionRecord) => {
    setCurrentSessionId(session.id);
    setMessages(session.messages);
    setShowHistoryPanel(false);
    toast.success(`Đã mở lại hội thoại: ${session.title}`);
  };

  // Xóa một phiên chat trong lịch sử
  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      if (accountKey && loadedAccountKey === accountKey) {
        saveScopedGlobalChatSessions(accountKey, next);
      }
      return next;
    });
    if (sessionId === currentSessionId) {
      setCurrentSessionId(`sess_${Date.now()}`);
      setMessages([getDefaultGreetingMessage()]);
    }
    toast.success('Đã xóa hội thoại khỏi lịch sử!');
  };

  // 2. TỰ ĐỘNG CUỘN XUỐNG TIN NHẮN MỚI NHẤT (Mục #3)
  const scrollToBottom = useCallback((smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom(true);
    }
  }, [messages, isLoading, isOpen, scrollToBottom]);

  // 3. XỬ LÝ KÉO MỞ RỘNG / THU HẸP KHUNG CHAT 60FPS SMOOTH (Mục #10)
  const handleMouseDownResize = (e: React.MouseEvent) => {
    if (isMobile) return;
    e.preventDefault();
    isResizingRef.current = true;
    setIsResizing(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = dimensions.width;
    const startHeight = dimensions.height;
    let currentW = startWidth;
    let currentH = startHeight;
    let rafId: number | null = null;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingRef.current) return;
      const deltaX = startX - moveEvent.clientX;
      const deltaY = startY - moveEvent.clientY;

      const newWidth = Math.min(Math.max(startWidth + deltaX, 360), Math.min(window.innerWidth - 32, 850));
      const newHeight = Math.min(Math.max(startHeight + deltaY, 400), Math.min(window.innerHeight - 80, 800));

      currentW = newWidth;
      currentH = newHeight;

      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (chatWindowRef.current) {
          chatWindowRef.current.style.width = `${currentW}px`;
          chatWindowRef.current.style.height = `${currentH}px`;
        }
      });
    };

    const handleMouseUp = () => {
      isResizingRef.current = false;
      setIsResizing(false);
      if (rafId) cancelAnimationFrame(rafId);
      const updated = { width: currentW, height: currentH };
      setDimensions(updated);
      try {
        localStorage.setItem('h2_global_assistant_size', JSON.stringify(updated));
      } catch {}
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const toggleMaximize = () => {
    setIsMaximized((prev) => !prev);
  };

  // 4. MỞ KHÓA BÔI ĐEN & NÚT SAO CHÉP TIN NHẮN (Mục #3)
  const handleCopyMessage = (text: string, index: number) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      toast.success('Đã sao chép nội dung vào bộ nhớ tạm!');
      setTimeout(() => setCopiedIndex(null), 2000);
    } catch {
      toast.error('Không thể sao chép văn bản.');
    }
  };

  // Cập nhật trực tiếp tùy chọn món (Số lượng, Size, Đường, Đá, Topping) ngay trên Phiếu Duyệt
  const handleUpdatePendingItem = (
    msgIndex: number,
    itemIndex: number,
    updater: (item: AssistantOrderItem) => AssistantOrderItem
  ) => {
    setMessages((prev) =>
      prev.map((m, mIdx) => {
        if (mIdx !== msgIndex || !m.items) return m;
        const nextItems = m.items.map((it, iIdx) => (iIdx === itemIndex ? updater(it) : it));
        return {
          ...m,
          items: nextItems,
        };
      })
    );
  };

  const replyPermissionDisabled = (featureLabel: string) => {
    setMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        content: `🔒 Quyền **${featureLabel}** của Trợ lý AI hiện đang tắt mặc định để đảm bảo an toàn.\nAdmin có thể bật cần gạt này trong mục **Cài đặt Trợ lý AI** để trải nghiệm.`,
        source: 'rule',
        quickNav: { label: 'Mở Cài đặt quyền AI (/settings/ai)', route: '/settings/ai' },
      },
    ]);
  };

  // 4.5 BỘ NHẬN DIỆN LỆNH TỨC THỜI (0.01 GIÂY - 100% FREE - KHÔNG TỐN TOKEN AI)
  const parseAndExecuteInstantCommand = async (rawText: string): Promise<boolean> => {
    const text = rawText.trim().toLowerCase();

    // Lệnh 1: In tem nhãn dán ly (có ACK kết quả thật từ POS)
    if (/^(in\s*(tem|nhãn|tem\s*ly|label|tem\s*dán)|print\s*label)/i.test(text) || text === 'in tem dán ly') {
      if (!agentPermissions.allowPrintDocuments) {
        replyPermissionDisabled('In tem dán ly & In hóa đơn tạm tính');
        return true;
      }
      if (pathname === '/pos') {
        const res = await dispatchPosCommand({ action: 'print_labels' });
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.ok
              ? `🖨️ **${res.message || 'Đã mở hộp thoại in tem nhãn ly!'}**`
              : `⚠️ **Chưa thể in tem nhãn ly:** ${res.message}`,
            source: 'rule',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '🖨️ **Lệnh in tem dán ly chỉ khả dụng trên màn hình Bán hàng POS.**\nBạn hãy chuyển sang màn hình POS để in tem cho đơn nhé.',
            source: 'rule',
            quickNav: { label: 'Mở Máy Bán Hàng POS (/pos)', route: '/pos' },
          },
        ]);
      }
      return true;
    }

    // Lệnh 2: In hóa đơn / bill (có ACK kết quả thật từ POS)
    if (/^(in\s*(hóa\s*đơn|bill|phiếu\s*tính\s*tiền|receipt)|print\s*receipt)/i.test(text) || text === 'in hóa đơn thanh toán') {
      if (!agentPermissions.allowPrintDocuments) {
        replyPermissionDisabled('In tem dán ly & In hóa đơn tạm tính');
        return true;
      }
      if (pathname === '/pos') {
        const res = await dispatchPosCommand({ action: 'print_receipt' });
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.ok
              ? `🧾 **${res.message || 'Đã kích hoạt lệnh in hóa đơn thanh toán!'}**`
              : `⚠️ **Chưa thể in hóa đơn:** ${res.message}`,
            source: 'rule',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '🧾 **Lệnh in hóa đơn chỉ khả dụng trên màn hình Bán hàng POS hoặc Quản lý đơn hàng.**',
            source: 'rule',
            quickNav: { label: 'Mở Máy Bán Hàng POS (/pos)', route: '/pos' },
          },
        ]);
      }
      return true;
    }

    // Lệnh 3: Gửi đơn sang Bếp / Pha chế (có ACK kết quả thật từ POS & API /api/orders)
    if (/^(gửi\s*(đơn\s*)?(đến|sang|về|lên)?\s*(bếp|pha\s*chế)|chuyển\s*(đơn\s*)?(sang|lên)?\s*bếp|bếp\s*làm\s*món)/i.test(text) || text === 'gửi đơn sang bếp pha chế') {
      if (!agentPermissions.allowSendKitchen) {
        replyPermissionDisabled('Gửi đơn sang Màn hình Bếp KDS');
        return true;
      }
      if (pathname === '/pos') {
        const res = await dispatchPosCommand({ action: 'send_kitchen' }, 8000);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.ok
              ? `👨‍🍳 **${res.message}**`
              : `⚠️ **Chưa gửi được đơn sang bếp:** ${res.message}`,
            source: 'rule',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '👨‍🍳 **Lệnh chuyển bếp chỉ hoạt động khi bạn đang mở bàn trên màn hình POS.**',
            source: 'rule',
            quickNav: { label: 'Mở Máy Bán Hàng POS (/pos)', route: '/pos' },
          },
        ]);
      }
      return true;
    }

    // Lệnh 4: Mở thanh toán tại quầy (chỉ xác nhận nếu POS thực sự mở modal thanh toán)
    if (/^(thanh\s*toán|tính\s*tiền|mở\s*thanh\s*toán|checkout)(?:\s+(?:tại\s*quầy|giúp|gium|em|nha|nhé|đi))?$/i.test(text) || text === 'thanh toán tại quầy') {
      if (!agentPermissions.allowOpenCheckout) {
        replyPermissionDisabled('Mở hộp thoại thanh toán / tính tiền');
        return true;
      }
      if (pathname === '/pos') {
        const res = await dispatchPosCommand({ action: 'checkout' });
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.ok
              ? `💳 **${res.message}**\nBạn có thể thu Tiền mặt hoặc hiển thị mã VietQR để SePay tự động báo có.`
              : `⚠️ **Chưa thể mở thanh toán:** ${res.message}`,
            source: 'rule',
          },
        ]);
      } else {
        router.push('/pos');
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '💳 Đang chuyển sang màn hình POS để bạn chọn bàn và tiến hành thanh toán...',
            source: 'rule',
          },
        ]);
      }
      return true;
    }

    // Lệnh 5: Xóa sạch giỏ hàng (nhận diện cả câu nói lịch sự, không yêu cầu ^xóa đầu câu)
    const isClearCartCommand =
      /\b(?:xóa|xoa|hủy|huy|dọn|don)\s+(?:hết\s+|toàn\s+bộ\s+|sạch\s+)?giỏ(?:\s*hàng)?\b/i.test(text) ||
      /\bclear\s*cart\b/i.test(text);
    if (isClearCartCommand) {
      if (!agentPermissions.allowClearCart) {
        replyPermissionDisabled('Xóa sạch giỏ hàng POS');
        return true;
      }
      if (pathname === '/pos') {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              '⚠️ **Xác nhận xóa sạch giỏ hàng?**\nThao tác này sẽ xóa toàn bộ món đang chọn của bàn hiện tại trên màn hình POS. Vui lòng nhấn xác nhận bên dưới để tiếp tục.',
            source: 'rule',
            action: 'clear_cart',
            approvalStatus: 'pending',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              '⚠️ **Lệnh xóa giỏ hàng chỉ hoạt động trên màn hình Máy Bán Hàng POS (`/pos`).**\nHãy chuyển sang trang POS trước khi thực hiện xóa giỏ hàng.',
            source: 'rule',
            quickNav: { label: 'Mở Máy Bán Hàng POS (/pos)', route: '/pos' },
          },
        ]);
      }
      return true;
    }

    // Lệnh 6: Đọc nhận diện màn hình hiện tại (Screen Awareness)
    if (/(đọc\s*màn\s*hình|màn\s*hình\s*(đang)?\s*có\s*gì|tôi\s*(đang)?\s*ở\s*đâu|ngữ\s*cảnh|hướng\s*dẫn\s*trang)/i.test(text) || text === 'đọc màn hình hiện tại') {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `📱 **NGỮ CẢNH MÀN HÌNH HIỆN TẠI:**\n` +
            `• **Màn hình:** ${pageContext.name} (\`${pathname}\`)\n` +
            `• **Phân hệ:** ${pageContext.category}\n` +
            `• **Mô tả chức năng:** ${pageContext.description}\n\n` +
            `💡 **Bạn có thể ra lệnh nhanh cho mình:**\n` +
            pageContext.suggestedChips.map((c) => `  - "${c}"`).join('\n'),
          source: 'rule',
        },
      ]);
      return true;
    }

    // Lệnh 6.5: Quản lý bàn & Tạo bàn nhanh hàng loạt (Hỗ trợ phân quyền chặt chẽ Admin/Quản lý)
    const isBulkTableCommand = /(tạo|thêm)\s*(nhanh\s*)?(bàn|phòng)/i.test(text) &&
      (text.includes('nhanh') || text.includes('hàng loạt') || text.includes('đến') || text.includes('tới') || /\d+/.test(text));

    if (isBulkTableCommand || text === 'tạo bàn nhanh' || text === 'thêm bàn nhanh') {
      if (!agentPermissions.allowBulkCreateTables) {
        replyPermissionDisabled('Tạo bàn nhanh hàng loạt');
        return true;
      }
      const userData = authUtils.getUserData();
      const isAdmin = userData?.['Phân quyền'] === 'Admin';
      const isManager = userData?.['Phân quyền'] === 'Quản lý' || userData?.['Chức vụ']?.toLowerCase().includes('quản lý');

      if (!isAdmin && !isManager) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `⛔ **YÊU CẦU QUYỀN QUẢN LÝ HOẶC QUẢN TRỊ VIÊN!**\n\n` +
              `• Bạn đang đăng nhập: **${userData?.['Họ và Tên'] || 'Nhân viên'}**\n` +
              `• Vai trò hiện tại: *${userData?.['Phân quyền'] || 'Thu ngân'}*\n\n` +
              `Chức năng tạo mới bàn và phân chia khu vực ảnh hưởng đến toàn bộ sơ đồ phục vụ của nhà hàng nên chỉ dành cho **Quản lý** hoặc **Admin**. Vui lòng liên hệ cấp quản lý để được hỗ trợ.`,
            source: 'rule',
          },
        ]);
        return true;
      }

      // Nhận diện khu vực
      let detectedArea = 'Phòng hát';
      let prefix = 'PH';
      if (/vườn|ngoài\s*trời|garden/i.test(text)) {
        detectedArea = 'Vườn';
        prefix = 'V';
      } else if (/quầy|bar/i.test(text)) {
        detectedArea = 'Quầy';
        prefix = 'Q';
      } else if (/mang\s*về|takeaway/i.test(text)) {
        detectedArea = 'Mang về';
        prefix = 'MV';
      } else if (/phòng\s*hát|karaoke|vip/i.test(text)) {
        detectedArea = 'Phòng hát';
        prefix = 'PH';
      } else {
        const customPrefixMatch = text.match(/\b([A-Z]{1,4})\s*0*1/i);
        if (customPrefixMatch) {
          prefix = customPrefixMatch[1].toUpperCase();
        } else {
          prefix = 'BAN';
        }
      }

      // Nhận diện dải số: vd BAN01 đến BAN15, hoặc tạo 10 bàn
      let fromNum = 1;
      let toNum = 10;

      const rangeMatch = text.match(/(?:từ\s*)?([a-zA-Z]*)\s*0*(\d+)\s*(?:đến|tới|-)\s*([a-zA-Z]*)\s*0*(\d+)/i);
      if (rangeMatch) {
        fromNum = parseInt(rangeMatch[2], 10) || 1;
        toNum = parseInt(rangeMatch[4], 10) || 15;
        if (rangeMatch[1] && !/từ/i.test(rangeMatch[1])) {
          prefix = rangeMatch[1].toUpperCase();
        }
      } else {
        const countMatch = text.match(/(?:tạo|thêm)\s*(\d+)\s*bàn/i);
        if (countMatch) {
          fromNum = 1;
          toNum = parseInt(countMatch[1], 10) || 10;
        }
      }

      // Nhận diện sức chứa
      let capacity = 4;
      const capMatch = text.match(/(\d+)\s*(?:người|khách|chỗ)/i);
      if (capMatch) {
        capacity = parseInt(capMatch[1], 10) || 4;
      }

      const bulkConfig = {
        prefix,
        from: fromNum,
        to: toNum,
        area: detectedArea,
        capacity,
      };

      if (pathname === '/tables') {
        window.dispatchEvent(new CustomEvent('h2_open_bulk_add_tables', { detail: bulkConfig }));
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `⚡ **Đã mở hộp thoại Tạo bàn nhanh trên màn hình!**\n` +
              `• **Khu vực:** ${detectedArea}\n` +
              `• **Dải mã dự kiến:** \`${prefix}${fromNum < 10 ? '0' + fromNum : fromNum}\` → \`${prefix}${toNum < 10 ? '0' + toNum : toNum}\` (${toNum - fromNum + 1} bàn)\n` +
              `• **Sức chứa:** ${capacity} người/bàn\n\n` +
              `Bạn có thể kiểm tra danh sách xem trước trực quan và bấm nút **"Tạo ngay"** để hoàn tất.`,
            source: 'rule',
          },
        ]);
      } else {
        try {
          localStorage.setItem('h2_pending_bulk_add_tables', JSON.stringify(bulkConfig));
        } catch {}
        router.push('/tables');
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `⚡ **Đang chuyển tới màn hình Quản lý bàn để tạo nhanh ${toNum - fromNum + 1} bàn khu vực "${detectedArea}"!**\n` +
              `• **Dải mã dự kiến:** \`${prefix}${fromNum < 10 ? '0' + fromNum : fromNum}\` → \`${prefix}${toNum < 10 ? '0' + toNum : toNum}\`\n` +
              `• **Sức chứa:** ${capacity} người/bàn\n\n` +
              `Hệ thống sẽ tự động mở sẵn hộp thoại cấu hình cho bạn kiểm tra.`,
            source: 'rule',
          },
        ]);
      }
      return true;
    }

    // Các truy vấn dữ liệu thật (trạng thái bàn, doanh thu, tồn kho, giỏ hàng/món theo bàn) được chuyển thống nhất
    // lên /api/ai/chat -> Server Live ERP Engine (erpTools.ts) để đảm bảo RBAC server-side và 1 nguồn sự thật duy nhất.

    // Lệnh 7: Điều hướng siêu tốc sang các màn hình chức năng khác
    // Bảo vệ (Fix BUG-96672): KHÔNG bao giờ kích hoạt điều hướng nếu câu lệnh mang ý định đặt/gọi/thêm/bớt món hoặc chỉ định số bàn cụ thể (vd: "đặt 3 trà sữa khoai môn vào bàn 3")
    const looksLikeOrderOrTableAction =
      /\b(đặt|gọi|thêm|lấy|cho|bớt|xóa|hủy|order|lên\s*đơn|tính\s*tiền|thanh\s*toán)\b/i.test(text) ||
      /\b(mở|chọn|chuyển|đổi|gộp|ghép|mo|chon|chuyen|doi|gop|ghep)\s+(bàn|ban|phòng\s*vip|phong\s*vip|sofa|ghế\s*quầy\s*bar|ghe\s*quay\s*bar)\b/i.test(text) ||
      /\d+\s*(ly|cốc|món|phần|cái|trà|cà\s*phê|cafe|sữa|bánh|matcha|ô\s*long)/i.test(text) ||
      /\b(bàn|ban)\s*(số\s*|so\s*)?\d+\b/i.test(text);

    if (!looksLikeOrderOrTableAction) {
      const explicitNavPrefix = /^(?:hãy\s*)?(?:mở|vào|đến|chuyển\s*sang|đi\s*tới)\s+(?:trang\s+|màn\s*hình\s+|phân\s*hệ\s*)?/i;
      const navPatterns: Array<{ regex: RegExp; route: string; name: string }> = [
        { regex: /(?:máy\s*)?(?:bán\s*hàng|pos)\b/i, route: '/pos', name: 'Máy Bán Hàng POS' },
        { regex: /(?:màn\s*hình\s*)?(?:bếp|kds|nhà\s*bếp|pha\s*chế)\b/i, route: '/kitchen', name: 'Màn hình Nhà Bếp KDS' },
        { regex: /(?:quản\s*lý\s*)?(?:kho|tồn\s*kho|nguyên\s*liệu)\b/i, route: '/inventory', name: 'Quản Lý Kho Hàng' },
        { regex: /(?:báo\s*cáo|thống\s*kê|doanh\s*thu)\b/i, route: '/reports/dashboard', name: 'Báo Cáo Doanh Thu' },
        { regex: /(?:quản\s*lý\s*)?(?:đơn\s*hàng|hóa\s*đơn|lịch\s*sử)\b/i, route: '/orders', name: 'Quản Lý Đơn Hàng' },
        { regex: /(?:cài\s*đặt|cấu\s*hình\s*mẫu\s*in|mẫu\s*in|vat|ngân\s*hàng)\b/i, route: '/receipt-settings', name: 'Cài Đặt Mẫu In & Ngân Hàng' },
        { regex: /(?:thực\s*đơn|danh\s*sách\s*món|menu|sản\s*phẩm)\b/i, route: '/menu/products', name: 'Danh Mục Thực Đơn' },
        { regex: /(?:khách\s*hàng|hội\s*viên|crm)\b/i, route: '/khachhang', name: 'Khách Hàng & Hội Viên' },
        { regex: /(?:quản\s*lý\s*bàn|sơ\s*đồ\s*bàn|khu\s*vực\s*bàn|phòng\s*bàn)\b/i, route: '/tables', name: 'Quản Lý Sơ Đồ Bàn' },
      ];

      const hasExplicitNavVerb = explicitNavPrefix.test(text);
      const looksLikeDataOrGuideQuestion =
        /\b(hôm\s*nay|hôm\s*qua|tuần|tháng|bao\s*nhiêu|nào|sắp\s*hết|hướng\s*dẫn|cách|làm\s*sao|thế\s*nào|tổng\s*cộng|thống\s*kê\s*gì)\b/i.test(text) ||
        text.includes('?');
      for (const item of navPatterns) {
        if (item.regex.test(text) && hasExplicitNavVerb && !looksLikeDataOrGuideQuestion) {
          if (pathname !== item.route) {
            router.push(item.route);
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                content: `🚀 **Đang chuyển bạn đến ${item.name}!**\nVui lòng chờ trong giây lát...`,
                source: 'rule',
              },
            ]);
            return true;
          }
        }
      }
    }

    return false;
  };

  // 5. GỬI TIN NHẮN & XỬ LÝ NGỮ CẢNH (Mục #16)
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || isLoading) return;

    const currentRequestId = ++requestIdRef.current;

    const userMsg: ChatMessage = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');

    // Kiểm tra và thực thi tức thời qua Local Intent Parser
    const executedLocally = await parseAndExecuteInstantCommand(text);
    if (executedLocally) {
      return;
    }

    setIsLoading(true);

    // Kiểm tra luồng Hỗ trợ kỹ thuật 2 tầng (Guided Remediation Tier-1 & Feedback Tier-2)
    if (shouldInvokeSupportClassifier(text)) {
      try {
        const diagnostics = collectClientDiagnostics(pathname);
        const classification = await classifySupportWithResilience(text, { diagnostics });
        if (requestIdRef.current !== currentRequestId) return;

        const decision = evaluateSupportDecision(classification, diagnostics);
        if (decision.mode !== 'normal') {
          const recentChatContext = [...messages.slice(-4), userMsg].map((m) => ({
            role: m.role,
            content: m.content,
          }));

          let replyText = 'Mình đã kiểm tra nhanh tình trạng thiết bị và đề xuất hướng xử lý bên dưới:';
          if (decision.mode === 'tier1_card') {
            replyText = `Mình nhận thấy bạn đang gặp vấn đề **${decision.meta.shortLabel}**. Bạn chỉ cần bấm nút bên dưới để mình xử lý giúp nhé:`;
          } else if (decision.mode === 'tier1_unmet') {
            replyText = 'Mình đã kiểm tra trạng thái thực tế trên máy của bạn:';
          } else if (decision.mode === 'clarify') {
            replyText = 'Để xử lý đúng nhất, bạn chọn giúp mình trường hợp gần đúng với tình huống hiện tại nhé:';
          } else if (decision.mode === 'tier2_confirm') {
            replyText =
              'Sự cố này cần quản trị viên kỹ thuật kiểm tra trực tiếp. Bạn xem lại thông tin bên dưới rồi bấm **Xác nhận gửi phiếu** nhé:';
          }

          const supportCard: SupportCardPayload = {
            mode: decision.mode,
            intent:
              decision.mode === 'tier1_card' || decision.mode === 'tier1_unmet'
                ? decision.intent
                : undefined,
            choices: decision.mode === 'clarify' ? decision.choices : undefined,
            reason: decision.mode === 'tier1_unmet' ? decision.reason : undefined,
            originalUserMessage: text,
            classification,
            diagnostics,
            recentChatContext,
          };

          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: replyText,
              source: classification.usedFallback ? 'fallback' : 'llm',
              supportCard,
            },
          ]);
          setIsLoading(false);
          return;
        }
      } catch {
        // Nếu bộ phân loại hỗ trợ gặp lỗi bất ngờ, tiếp tục luồng chat thường
      }
    }

    try {
      // Đọc snapshot thật từ POS state (hoặc fallback từ localStorage posState / DSBAN)
      let clientTables: Array<{ id: string; name: string }> | undefined = undefined;
      let activeTableName: string | undefined = undefined;
      let activeCart: Array<{
        id: string;
        name: string;
        quantity: number;
        price?: number;
        size?: string;
        sugar?: string;
        ice?: string;
        toppings?: string[];
        note?: string;
      }> = [];
      let tableCarts: Record<string, unknown[]> | undefined = undefined;

      try {
        const liveSnapshot = pathname === '/pos' ? requestPosSnapshot() : null;
        if (liveSnapshot) {
          activeTableName = liveSnapshot.selectedTableName || liveSnapshot.selectedTableId || undefined;
          activeCart = Array.isArray(liveSnapshot.cart) ? liveSnapshot.cart : [];
          tableCarts = liveSnapshot.activeOrders;
        }

        const activeTableId =
          liveSnapshot?.selectedTableId ||
          (typeof window !== 'undefined' ? localStorage.getItem('h2_pos_active_table_id') : null);
        const { rows: liveTables } = await fetchLiveTableData('DSBAN');
        if (liveTables.length > 0) {
          clientTables = liveTables
            .filter((t: any) => !isInactiveTableStatus(t['Trạng thái']))
            .map((t: any) => ({
              id: String(t.IDBAN || ''),
              name: String(t['Tên bàn'] || ''),
            }))
            .filter((t: any) => t.id && t.name);

          if (!activeTableName && activeTableId && clientTables) {
            const foundTbl = clientTables.find((t) => t.id === activeTableId);
            if (foundTbl) activeTableName = foundTbl.name;
          }
        }
        if (!activeTableName && activeTableId) {
          activeTableName = activeTableId;
        }

        if (!liveSnapshot && typeof window !== 'undefined') {
          const posStateStr = localStorage.getItem('posState');
          if (posStateStr) {
            const parsedPosState = JSON.parse(posStateStr);
            if (Array.isArray(parsedPosState?.activeOrders)) {
              const mapped: Record<string, unknown[]> = {};
              for (const [tblKey, items] of parsedPosState.activeOrders) {
                if (typeof tblKey === 'string' && Array.isArray(items)) {
                  mapped[tblKey] = items;
                }
              }
              tableCarts = mapped;
              if (activeTableId && Array.isArray(mapped[activeTableId])) {
                activeCart = mapped[activeTableId] as typeof activeCart;
              }
            }
          }
        }
      } catch {
        // Bỏ qua lỗi đọc snapshot/localStorage
      }

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          pathname,
          pageContext: pageContext.name,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          tables: clientTables,
          table: activeTableName,
          cart: activeCart,
          ...(tableCarts ? { tableCarts } : {}),
        }),
      });

      const data = await response.json();
      if (requestIdRef.current !== currentRequestId) return;

      if (response.ok && data.success) {
        const hasOps = Array.isArray(data.operations) && data.operations.length > 0;
        const hasActionableItems = Boolean(
          hasOps ||
          (data.items && data.items.length > 0) ||
          (data.action === 'select_table' && data.targetTable) ||
          (data.action === 'transfer_table' && data.sourceTable && data.targetTable) ||
          data.action === 'open_checkout'
        );
        const assistantMsg: ChatMessage = {
          role: 'assistant',
          content: data.message || 'Đã xử lý yêu cầu của bạn.',
          source: data.source,
          action: data.action,
          targetTable: data.targetTable,
          sourceTable: data.sourceTable,
          transferIntent: data.transferIntent,
          items: data.items,
          operations: data.operations,
          logId: data.logId,
          disambiguation: data.disambiguation,
          originalRequest:
            data.disambiguation && data.disambiguation.length > 0 ? text : undefined,
          cartDiff: data.cartDiff,
          approvalStatus: hasActionableItems ? 'pending' : undefined,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: data.message || data.error || 'Có lỗi khi xử lý câu hỏi. Vui lòng thử lại.',
          },
        ]);
      }
    } catch {
      if (requestIdRef.current !== currentRequestId) return;
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Không thể kết nối đến máy chủ AI. Vui lòng kiểm tra lại đường truyền mạng.',
        },
      ]);
    } finally {
      if (requestIdRef.current === currentRequestId) {
        setIsLoading(false);
      }
    }
  };

  // Xác nhận duyệt đơn bằng tay & chờ ACK thực tế từ POS trước khi báo thành công
  const handleApproveOrder = async (index: number) => {
    const msg = messages[index];
    if (!msg || !msg.action) return;

    const hasOps = Array.isArray(msg.operations) && msg.operations.length > 0;
    const isTransferOp = msg.action === 'transfer_table';
    const isCheckoutOp = msg.action === 'open_checkout';
    const payload: PosAiCommand = isTransferOp
      ? {
          action: 'transfer_table',
          sourceTable: msg.sourceTable || null,
          targetTable: msg.targetTable || null,
          transferIntent: msg.transferIntent || 'transfer',
        }
      : isCheckoutOp
      ? {
          action: 'checkout',
          targetTable: msg.targetTable || null,
        }
      : hasOps
      ? {
          action: 'multi_op',
          targetTable: msg.targetTable,
          operations: msg.operations,
        }
      : {
          action: msg.action === 'clear_cart' ? 'clear_cart' : (msg.action as PosAiCommand['action']),
          items: msg.items || [],
          targetTable: msg.targetTable,
        };

    const uniqueAffectedTableNames = hasOps
      ? Array.from(
          new Set(
            (msg.operations || [])
              .map((op) => op.targetTable?.name || msg.targetTable?.name)
              .filter((name): name is string => Boolean(name && name.trim()))
          )
        )
      : [];

    if (pathname === '/pos') {
      const execResult = await dispatchPosCommand(payload, isTransferOp ? 8000 : 2500);
      if (!execResult.ok) {
        toast.error(execResult.message || 'Không thể áp dụng đơn vào POS.');
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `⚠️ **Chưa thể áp dụng thao tác lên POS:** ${execResult.message}`,
            source: 'rule',
          },
        ]);
        return;
      }

      if (msg.logId) {
        void fetch('/api/ai/audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logId: msg.logId, status: 'confirmed' }),
        }).catch(() => {});
      }

      const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) =>
        prev.map((m, idx) =>
          idx === index
            ? {
                ...m,
                approvalStatus: 'confirmed',
                approvalTimestamp: timeStr,
              }
            : m
        )
      );
      const appliedTargetLabel =
        uniqueAffectedTableNames.length > 0
          ? uniqueAffectedTableNames.join(', ')
          : (execResult.targetTableName || msg.targetTable?.name || 'bàn');
      toast.success(
        isTransferOp
          ? execResult.message
          : isCheckoutOp
          ? execResult.message
          : `Đã duyệt và áp dụng vào ${appliedTargetLabel}!`
      );
    } else {
      if (msg.logId) {
        void fetch('/api/ai/audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logId: msg.logId, status: 'confirmed' }),
        }).catch(() => {});
      }
      const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) =>
        prev.map((m, idx) =>
          idx === index
            ? {
                ...m,
                approvalStatus: 'confirmed',
                approvalTimestamp: timeStr,
              }
            : m
        )
      );
      try {
        localStorage.setItem('h2_pending_ai_pos_order', JSON.stringify(payload));
      } catch (err) {
        console.warn('Lỗi lưu pending AI order:', err);
      }
      toast.success(`Đã duyệt đơn! Đang chuyển sang màn hình POS...`);
      router.push('/pos');
    }
  };

  // Hủy bỏ / từ chối duyệt & gửi Audit Log
  const handleRejectOrder = (index: number) => {
    const msg = messages[index];
    if (msg?.logId) {
      void fetch('/api/ai/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId: msg.logId, status: 'rejected' }),
      }).catch(() => {});
    }

    setMessages((prev) =>
      prev.map((m, idx) =>
        idx === index
          ? {
              ...m,
              approvalStatus: 'rejected',
              approvalTimestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            }
          : m
      )
    );
    toast('Đã hủy bỏ thao tác gọi món của AI.', { icon: 'ℹ️' });
  };

  // Xác nhận xóa sạch giỏ hàng POS (chờ ACK từ POS trước khi đánh dấu đã xóa)
  const handleConfirmClearCart = async (index: number) => {
    if (pathname !== '/pos') {
      toast.error('Bạn đã rời khỏi màn hình POS (/pos), không thể xóa giỏ hàng.');
      return;
    }

    const res = await dispatchPosCommand({ action: 'clear_cart' });
    if (!res.ok) {
      toast.error(res.message || 'Không thể xóa giỏ hàng.');
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `⚠️ **Chưa xóa được giỏ hàng:** ${res.message}`,
          source: 'rule',
        },
      ]);
      return;
    }

    const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) =>
      prev.map((m, idx) =>
        idx === index
          ? {
              ...m,
              approvalStatus: 'confirmed',
              approvalTimestamp: timeStr,
            }
          : m
      )
    );
    toast.success(res.message || 'Đã dọn sạch giỏ hàng của bàn hiện tại.');
  };

  const handleRejectClearCart = (index: number) => {
    const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) =>
      prev.map((m, idx) =>
        idx === index
          ? {
              ...m,
              approvalStatus: 'rejected',
              approvalTimestamp: timeStr,
            }
          : m
      )
    );
    toast('Đã hủy thao tác xóa giỏ hàng.', { icon: 'ℹ️' });
  };

  // 6. NHẬN DIỆN GIỌNG NÓI (liên kết ref tới handleSendMessage mới nhất cho useVoiceInput)
  handleSendMessageRef.current = handleSendMessage;

  // 7. XỬ LÝ LINK ĐIỀU HƯỚNG & MARKDOWN CƠ BẢN (**in đậm**, `code`) TRONG TIN NHẮN
  const renderInlineFormatting = (text: string, keyPrefix: string) => {
    const inlineRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    const inlineParts: React.ReactNode[] = [];
    let pos = 0;
    let inlineMatch;

    while ((inlineMatch = inlineRegex.exec(text)) !== null) {
      if (inlineMatch.index > pos) {
        inlineParts.push(text.slice(pos, inlineMatch.index));
      }
      const token = inlineMatch[0];
      if (token.startsWith('**') && token.endsWith('**')) {
        inlineParts.push(
          <strong key={`${keyPrefix}-b-${inlineMatch.index}`} className="font-semibold">
            {token.slice(2, -2)}
          </strong>
        );
      } else if (token.startsWith('`') && token.endsWith('`')) {
        inlineParts.push(
          <code
            key={`${keyPrefix}-c-${inlineMatch.index}`}
            className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 text-[0.9em] font-mono"
          >
            {token.slice(1, -1)}
          </code>
        );
      }
      pos = inlineMatch.index + token.length;
    }

    if (pos < text.length) {
      inlineParts.push(text.slice(pos));
    }

    return inlineParts.length > 0 ? inlineParts : text;
  };

  const renderMessageContent = (content: string) => {
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match;

    while ((match = linkRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        const plainSegment = content.slice(lastIndex, match.index);
        parts.push(
          <React.Fragment key={`seg-${lastIndex}`}>
            {renderInlineFormatting(plainSegment, `seg-${lastIndex}`)}
          </React.Fragment>
        );
      }
      const title = match[1];
      const url = match[2];

      parts.push(
        <button
          key={`${title}-${match.index}`}
          onClick={() => {
            if (url.startsWith('/')) {
              router.push(url);
              setIsOpen(false);
              toast.success(`Đang chuyển đến ${title}...`);
            } else {
              window.open(url, '_blank');
            }
          }}
          className="inline-flex items-center gap-1 mx-1 px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 font-bold hover:bg-indigo-200 active:scale-95 transition-all text-xs underline underline-offset-2"
        >
          <span>{title}</span>
          <ArrowRight className="h-3 w-3" />
        </button>
      );
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < content.length) {
      const tailSegment = content.slice(lastIndex);
      parts.push(
        <React.Fragment key={`seg-${lastIndex}`}>
          {renderInlineFormatting(tailSegment, `seg-${lastIndex}`)}
        </React.Fragment>
      );
    }

    return parts.length > 0 ? parts : content;
  };

  return (
    <>
      {/* Cửa sổ Chatbot khi mở */}
      {isOpen && (
        <div
          ref={chatWindowRef}
          style={
            isMobile
              ? {
                  width: '100%',
                  maxWidth: '100vw',
                  height: 'calc(100dvh - 3rem)',
                  maxHeight: '92vh',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  top: 'auto',
                }
              : isMaximized
              ? { width: 'calc(100vw - 32px)', height: 'calc(100vh - 40px)', top: '20px', left: '16px' }
              : windowPosition
              ? {
                  width: `${dimensions.width}px`,
                  height: `${dimensions.height}px`,
                  left: `${windowPosition.x}px`,
                  top: `${windowPosition.y}px`,
                }
              : {
                  width: `${dimensions.width}px`,
                  height: `${dimensions.height}px`,
                  bottom: '80px',
                  right: '16px',
                }
          }
          className={`h2-chatbot-scope fixed z-[60] flex flex-col bg-white shadow-2xl overflow-hidden ${
            isMobile
              ? 'rounded-t-3xl rounded-b-none border-t border-x-0 border-b-0 border-indigo-200 bottom-sheet-shadow'
              : 'rounded-3xl border border-indigo-200/80'
          } ${
            isResizing || isDraggingWindow ? 'transition-none select-none' : 'transition-[opacity,transform] duration-150'
          } animate-in fade-in slide-in-from-bottom-4`}
        >
          {/* Resize Handle ở góc trên bên trái (Mục #2 - Chỉ trên màn hình Desktop) */}
          {!isMaximized && !isMobile && (
            <div
              onMouseDown={handleMouseDownResize}
              title="Kéo để mở rộng hoặc thu nhỏ khung chat"
              className="absolute top-0 left-0 h-6 w-6 cursor-nwse-resize z-50 flex items-center justify-center text-gray-400 hover:text-indigo-600 transition-colors"
            >
              <div className="h-2 w-2 border-t-2 border-l-2 border-current rounded-tl-sm" />
            </div>
          )}

          {/* Header & Lịch sử hội thoại Chatbot */}
          <AssistantChatHeader
            isMobile={isMobile}
            pageName={pageContext.name}
            showHistoryPanel={showHistoryPanel}
            sessions={sessions}
            currentSessionId={currentSessionId}
            hasCustomWindowPosition={Boolean(windowPosition)}
            isMaximized={isMaximized}
            onWindowDragStart={handleWindowDragStart}
            onStartNewChat={handleStartNewChat}
            onToggleHistoryPanel={() => setShowHistoryPanel((prev) => !prev)}
            onCloseHistoryPanel={() => setShowHistoryPanel(false)}
            onSelectSession={handleSelectSession}
            onDeleteSession={handleDeleteSession}
            onClearCurrentChat={handleClearCurrentChat}
            onResetWindowPosition={() => {
              setWindowPosition(null);
              try {
                localStorage.removeItem('h2_global_assistant_window_pos');
              } catch {}
            }}
            onToggleMaximize={toggleMaximize}
            onClose={() => setIsOpen(false)}
          />

          {/* Quick Context Chips Bar (Mục #16) */}
          <div className="flex items-center gap-1.5 overflow-x-auto border-b border-gray-100 bg-gray-50/80 px-3 py-2 text-xs no-scrollbar">
            <span className="text-[10px] font-bold text-gray-500 shrink-0">💡 Gợi ý nhanh:</span>
            {pageContext.suggestedChips.map((chip, idx) => (
              <button
                key={idx}
                type="button"
                disabled={isLoading}
                onClick={() => void handleSendMessage(chip)}
                className="shrink-0 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 active:scale-95 transition-all disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleSendMessage('Chữ nhỏ quá khó nhìn')}
              className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 active:scale-95 transition-all disabled:opacity-50"
            >
              🔍 Chữ nhỏ quá
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleSendMessage('Tôi gặp lỗi cần hỗ trợ gửi admin')}
              className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 active:scale-95 transition-all disabled:opacity-50"
            >
              🛠️ Gặp lỗi cần hỗ trợ
            </button>
          </div>

          {/* Danh Sách Tin Nhắn (Mục #3: Mở khóa bôi đen select-text) */}
          <div
            className="flex-1 overflow-y-auto p-4 space-y-3.5 select-text cursor-text overscroll-contain"
            style={{ fontSize: 'var(--h2-chatbot-font-size, 14px)' }}
          >
            {messages.map((msg, index) => {
              const isUser = msg.role === 'user';
              const isPending = msg.approvalStatus === 'pending';

              // Tính toán danh sách hiển thị Cart Diff (từ API hoặc tự suy luận từ danh sách món)
              const computedCartDiff: CartDiffEntry[] =
                msg.cartDiff && msg.cartDiff.length > 0
                  ? msg.cartDiff.map((diff) => {
                      const editedItem = msg.items?.find(
                        (it) => it.productId === diff.productId || it.productName === diff.productName
                      );
                      if (!editedItem) return diff;
                      const signedDelta =
                        msg.action === 'remove'
                          ? -Math.abs(Number(editedItem.quantity) || 1)
                          : Math.abs(Number(editedItem.quantity) || 1);
                      const afterQty = Math.max(0, Number(diff.beforeQty || 0) + signedDelta);
                      return {
                        ...diff,
                        afterQty,
                        delta: signedDelta,
                      };
                    })
                  : msg.operations && msg.operations.length > 0
                  ? msg.operations.flatMap((op) =>
                      (op.items || []).map((it) => {
                        const qty = Number(it.quantity) || 1;
                        const signedDelta = op.action === 'remove' ? -qty : qty;
                        const beforeQty = op.action === 'remove' ? qty : 0;
                        const afterQty = Math.max(0, beforeQty + signedDelta);
                        const opTable = op.targetTable || msg.targetTable;
                        return {
                          productId: it.productId,
                          productName: it.productName,
                          beforeQty,
                          afterQty,
                          delta: signedDelta,
                          ...(opTable?.id ? { tableId: opTable.id } : {}),
                          ...(opTable?.name ? { tableName: opTable.name } : {}),
                        };
                      })
                    )
                  : (msg.items || []).map((it) => {
                      const qty = Number(it.quantity) || 1;
                      const signedDelta = msg.action === 'remove' ? -qty : qty;
                      const beforeQty = msg.action === 'remove' ? qty : 0;
                      const afterQty = Math.max(0, beforeQty + signedDelta);
                      return {
                        productId: it.productId,
                        productName: it.productName,
                        beforeQty,
                        afterQty,
                        delta: signedDelta,
                        unitPrice: it.price,
                        ...(msg.targetTable?.id ? { tableId: msg.targetTable.id } : {}),
                        ...(msg.targetTable?.name ? { tableName: msg.targetTable.name } : {}),
                      };
                    });

              // Tập hợp toàn bộ bàn bị tác động trong tin nhắn (hỗ trợ multi-op nhiều bàn)
              const affectedTablesMap = new Map<string, { id: string; name: string }>();
              if (msg.operations && msg.operations.length > 0) {
                for (const op of msg.operations) {
                  const tbl = op.targetTable || msg.targetTable;
                  if (tbl?.name) {
                    const key = tbl.id || tbl.name;
                    if (!affectedTablesMap.has(key)) {
                      affectedTablesMap.set(key, tbl);
                    }
                  }
                }
              } else if (msg.targetTable?.name) {
                affectedTablesMap.set(msg.targetTable.id || msg.targetTable.name, msg.targetTable);
              }
              const affectedTables = Array.from(affectedTablesMap.values());
              const affectedTablesLabel = affectedTables.map((t) => t.name).join(', ');

              // Gom nhóm Diff theo bàn khi chuỗi thao tác chạm từ 2 bàn trở lên
              const diffGroups: Array<{ key: string; tableName?: string; rows: CartDiffEntry[] }> = [];
              for (const d of computedCartDiff) {
                const groupKey = d.tableId || d.tableName || '__default__';
                let existingGroup = diffGroups.find((g) => g.key === groupKey);
                if (!existingGroup) {
                  existingGroup = { key: groupKey, tableName: d.tableName, rows: [] };
                  diffGroups.push(existingGroup);
                }
                existingGroup.rows.push(d);
              }
              const showGroupedDiff = diffGroups.length > 1;

              return (
                <div
                  key={index}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} group`}
                >
                  <div className="flex items-center gap-1.5 mb-1 text-[10px] text-gray-400 font-semibold px-1">
                    <span>{isUser ? 'Bạn' : 'Trợ lý H2 MilkTea'}</span>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg.content, index)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 hover:text-indigo-600 rounded"
                        title="Sao chép câu trả lời"
                      >
                        {copiedIndex === index ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Bong bóng tin nhắn cho phép bôi đen copy mượt mà */}
                  <div
                    className={`h2-chatbot-bubble relative rounded-2xl px-3.5 py-2.5 max-w-[85%] whitespace-pre-wrap select-text selection:bg-indigo-200 selection:text-indigo-900 ${
                      isUser
                        ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-sm font-medium'
                        : 'bg-gray-100 text-gray-800 border border-gray-200/60 shadow-xs'
                    }`}
                  >
                    {renderMessageContent(msg.content)}
                  </div>

                  {/* Nút điều hướng nhanh (ví dụ: mở /pos khi lệnh chỉ hỗ trợ trên POS) */}
                  {!isUser && msg.quickNav && (
                    <div className="mt-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => router.push(msg.quickNav!.route)}
                        className="h-8 px-3 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl shadow-xs inline-flex items-center gap-1.5"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                        <span>{msg.quickNav.label}</span>
                      </Button>
                    </div>
                  )}

                  {/* Thẻ Guided Remediation (Tier-1) & Xác nhận gửi phiếu lỗi (Tier-2) */}
                  {!isUser && msg.supportCard && (
                    <SupportActionCard
                      payload={msg.supportCard}
                      onNavigate={(targetPath) => router.push(targetPath)}
                      onActionCompleted={(summary) => toast.success(summary)}
                    />
                  )}

                  {/* Thẻ xác nhận xóa sạch giỏ hàng (Confirmation Card) */}
                  {!isUser && msg.action === 'clear_cart' && (
                    <div className="mt-2.5 w-full max-w-[92%] rounded-xl border-2 border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 shadow-sm p-3 text-xs space-y-2.5">
                      <div className="flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300">
                        <Trash2 className="h-4 w-4" />
                        <span>Xác nhận dọn sạch giỏ hàng POS</span>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        {msg.approvalStatus === 'confirmed' ? (
                          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 px-3 py-1.5 rounded-lg border border-rose-200">
                            <Check className="h-4 w-4" />
                            <span>
                              Đã xóa sạch giỏ hàng{msg.approvalTimestamp ? ` (${msg.approvalTimestamp})` : ''}
                            </span>
                          </div>
                        ) : msg.approvalStatus === 'rejected' ? (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-lg">
                            <X className="h-4 w-4" />
                            <span>Đã hủy thao tác xóa giỏ hàng</span>
                          </div>
                        ) : (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleRejectClearCart(index)}
                              className="h-8 px-2.5 text-xs text-gray-600 hover:bg-gray-100 border-gray-300 font-medium"
                            >
                              <X className="h-3.5 w-3.5 mr-1" />
                              Hủy bỏ
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleConfirmClearCart(index)}
                              className="h-8 px-3 text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm flex items-center gap-1"
                            >
                              <Trash2 className="h-3.5 w-3.5 mr-1" />
                              Xác nhận xóa giỏ hàng
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Disambiguation Chips (khi nhân viên gọi tên món chung chung như "cho 2 trà sữa") */}
                  {!isUser && msg.disambiguation && msg.disambiguation.length > 0 && (
                    <div className="mt-2 w-full max-w-[92%] flex flex-wrap gap-1.5">
                      {msg.disambiguation.map((cand) => {
                        const prevUserText =
                          msg.originalRequest ||
                          (index > 0 && messages[index - 1]?.role === 'user'
                            ? messages[index - 1].content
                            : '');
                        const replyCommand = buildDisambiguationReply(
                          cand.name,
                          prevUserText,
                          msg.targetTable
                        );
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => void handleSendMessage(replyCommand)}
                            className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-semibold transition-all active:scale-95 shadow-2xs"
                          >
                            + Chọn: {cand.name} ({Number(cand.price || 0).toLocaleString('vi-VN')}đ)
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Thẻ xác nhận Chuyển bàn / Gộp bàn */}
                  {!isUser && msg.action === 'transfer_table' && msg.sourceTable && msg.targetTable && (
                    <div className="mt-2.5 w-full max-w-[96%] rounded-xl border-2 border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 shadow-md p-3 text-xs space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-100 dark:border-slate-800">
                        <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                          <ArrowRightLeft className="h-4 w-4 text-amber-600" />
                          <span>
                            {msg.transferIntent === 'merge' ? 'Xác nhận gộp bàn POS' : 'Xác nhận chuyển bàn POS'}
                          </span>
                        </div>
                        <Badge className="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                          <Shield className="h-3 w-3 mr-1" /> Quyền nâng cao
                        </Badge>
                      </div>
                      <div className="flex items-center justify-center gap-2.5 py-2 px-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900">
                        <Badge className="bg-slate-700 text-white text-xs font-bold px-2.5 py-1">
                          📍 {msg.sourceTable.name}
                        </Badge>
                        <ArrowRight className="h-4 w-4 text-amber-600 shrink-0" />
                        <Badge className="bg-indigo-600 text-white text-xs font-bold px-2.5 py-1">
                          📍 {msg.targetTable.name}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        {msg.approvalStatus === 'confirmed' ? (
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/60 px-3 py-1.5 rounded-lg border border-emerald-300">
                            <Check className="h-4 w-4" />
                            <span>
                              Đã {msg.transferIntent === 'merge' ? 'gộp' : 'chuyển'} {msg.sourceTable.name} ➔ {msg.targetTable.name}
                              {msg.approvalTimestamp ? ` (${msg.approvalTimestamp})` : ''}
                            </span>
                          </div>
                        ) : msg.approvalStatus === 'rejected' ? (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-lg">
                            <X className="h-4 w-4" />
                            <span>Đã hủy thao tác chuyển bàn</span>
                          </div>
                        ) : (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleRejectOrder(index)}
                              className="h-8 px-2.5 text-xs text-gray-600 hover:text-red-600 hover:bg-red-50 border-gray-300 font-medium"
                            >
                              <X className="h-3.5 w-3.5 mr-1" />
                              Hủy bỏ
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleApproveOrder(index)}
                              className="h-8 px-3 text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-sm flex items-center gap-1"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5 mr-1" />
                              {msg.transferIntent === 'merge' ? 'Xác nhận gộp bàn' : 'Xác nhận chuyển bàn'}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Thẻ xác nhận Mở hộp thoại Thanh toán POS */}
                  {!isUser && msg.action === 'open_checkout' && (
                    <div className="mt-2.5 w-full max-w-[96%] rounded-xl border-2 border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 shadow-md p-3 text-xs space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-emerald-100 dark:border-slate-800">
                        <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                          <CreditCard className="h-4 w-4 text-emerald-600" />
                          <span>Mở hộp thoại thanh toán</span>
                        </div>
                        {msg.targetTable && (
                          <Badge className="bg-emerald-600 text-white text-[11px] font-bold px-2 py-0.5">
                            📍 {msg.targetTable.name}
                          </Badge>
                        )}
                      </div>
                      <div className="text-[10.5px] text-emerald-900 dark:text-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 p-2 rounded border border-emerald-200/70">
                        AI chỉ mở hộp thoại thu tiền trên POS — thu ngân vẫn là người kiểm tra và bấm xác nhận thanh toán.
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        {msg.approvalStatus === 'confirmed' ? (
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/60 px-3 py-1.5 rounded-lg border border-emerald-300">
                            <Check className="h-4 w-4" />
                            <span>
                              Đã mở thanh toán {msg.targetTable?.name || 'POS'}
                              {msg.approvalTimestamp ? ` (${msg.approvalTimestamp})` : ''}
                            </span>
                          </div>
                        ) : msg.approvalStatus === 'rejected' ? (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-lg">
                            <X className="h-4 w-4" />
                            <span>Đã hủy mở thanh toán</span>
                          </div>
                        ) : (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleRejectOrder(index)}
                              className="h-8 px-2.5 text-xs text-gray-600 hover:text-red-600 hover:bg-red-50 border-gray-300 font-medium"
                            >
                              <X className="h-3.5 w-3.5 mr-1" />
                              Hủy bỏ
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleApproveOrder(index)}
                              className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm flex items-center gap-1"
                            >
                              <CreditCard className="h-3.5 w-3.5 mr-1" />
                              Mở hộp thoại thanh toán
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Thẻ Duyệt Đơn Bằng Tay (Manual Approval Card) */}
                  {!isUser &&
                    ((msg.operations && msg.operations.length > 0) ||
                      (msg.items && msg.items.length > 0) ||
                      (msg.action === 'select_table' && msg.targetTable)) && (
                      <div className="mt-2.5 w-full max-w-[96%] rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 shadow-md p-3 text-xs space-y-2.5">
                        {/* Tiêu đề thẻ & Danh sách tất cả các bàn bị tác động */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100 dark:border-slate-800">
                          <div className="flex items-center gap-1.5 font-bold text-indigo-900 dark:text-indigo-200">
                            <Sparkles className="h-4 w-4 text-amber-500 animate-pulse" />
                            <span>Phiếu xem trước lệnh gọi món</span>
                          </div>
                          {affectedTables.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              {affectedTables.length > 1 && (
                                <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-1.5 py-0.5 rounded">
                                  {affectedTables.length} bàn
                                </span>
                              )}
                              {affectedTables.map((tbl, tIdx) => (
                                <Badge
                                  key={`${tbl.id || tbl.name}-${tIdx}`}
                                  className="bg-indigo-600 text-white text-[11px] font-bold px-2 py-0.5"
                                >
                                  📍 {tbl.name}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Thông tin chi tiết món & Bộ chỉnh sửa trực tiếp (Interactive Options Editor) */}
                        {msg.operations && msg.operations.length > 0 ? (
                          <div className="space-y-2">
                            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between px-0.5">
                              <span>Chuỗi thao tác kết hợp ({msg.operations.length} bước):</span>
                              {affectedTables.length > 1 && (
                                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                  Mỗi bước hiển thị rõ bàn áp dụng
                                </span>
                              )}
                            </div>
                            {msg.operations.map((op, opIdx) => {
                              const stepTableName =
                                op.targetTable?.name || msg.targetTable?.name || 'Bàn hiện tại';
                              const isRemoveStep = op.action === 'remove';
                              const isAddStep = op.action === 'add';
                              const stepContainerClass = isRemoveStep
                                ? 'border-l-4 border-l-rose-500 border border-rose-200/80 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/25'
                                : isAddStep
                                ? 'border-l-4 border-l-emerald-500 border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/25'
                                : 'border-l-4 border-l-indigo-500 border border-indigo-200/80 dark:border-indigo-900/70 bg-indigo-50/50 dark:bg-indigo-950/25';
                              const stepLabelClass = isRemoveStep
                                ? 'text-rose-700 dark:text-rose-300'
                                : isAddStep
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-indigo-700 dark:text-indigo-300';
                              const stepTableBadgeClass = isRemoveStep
                                ? 'bg-rose-600 text-white'
                                : isAddStep
                                ? 'bg-emerald-600 text-white'
                                : 'bg-indigo-600 text-white';

                              return (
                                <div
                                  key={opIdx}
                                  className={`rounded-lg p-2.5 space-y-1.5 ${stepContainerClass}`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                      <span className="px-1.5 py-0.5 rounded bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                                        Bước {opIdx + 1}
                                      </span>
                                      <span className={`text-[11px] font-bold ${stepLabelClass}`}>
                                        {isRemoveStep
                                          ? '➖ Bớt món'
                                          : isAddStep
                                          ? '➕ Thêm món'
                                          : '📍 Mở bàn'}
                                      </span>
                                    </div>
                                    <Badge className={`text-[10.5px] font-bold px-2 py-0.5 ${stepTableBadgeClass}`}>
                                      📍 {stepTableName}
                                    </Badge>
                                  </div>
                                  {(op.items || []).map((it, iIdx) => (
                                    <div
                                      key={iIdx}
                                      className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-900 dark:text-white pl-1 pt-0.5"
                                    >
                                      <div className="flex flex-col">
                                        <span className="font-semibold">
                                          {it.quantity}x {it.productName}
                                        </span>
                                        {((it.toppings && it.toppings.length > 0) || it.note) && (
                                          <span className="text-[10px] text-slate-600 dark:text-slate-300">
                                            {it.toppings && it.toppings.length > 0
                                              ? `+${it.toppings.join(', ')}`
                                              : ''}
                                            {it.note ? `${it.toppings?.length ? ' · ' : ''}${it.note}` : ''}
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/60 px-1.5 py-0.5 rounded border border-slate-200/70 dark:border-slate-700/70 font-medium">
                                        Size {(it.size || 'M').toUpperCase()}
                                        {it.sugar && it.sugar !== '100%' ? ` · ${it.sugar} đường` : ''}
                                        {it.ice && it.ice !== '100% đá' ? ` · ${it.ice}` : ''}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        ) : msg.items && msg.items.length > 0 ? (
                          <div className="space-y-2 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                              <span>
                                {msg.action === 'remove' ? 'Món yêu cầu bớt:' : 'Món yêu cầu thêm:'}
                              </span>
                              {isPending && (
                                <span className="text-[10px] font-normal text-indigo-600 dark:text-indigo-300">
                                  Chạm để chỉnh nhanh trước khi duyệt
                                </span>
                              )}
                            </div>

                            {msg.items.map((it, iIdx) => {
                              const curSize = (it.size || 'M').toUpperCase() === 'L' ? 'L' : 'M';
                              const curSugar = it.sugar || '100%';
                              const curIce = it.ice || '100% đá';
                              const curToppings = it.toppings || [];

                              return (
                                <div
                                  key={iIdx}
                                  className="flex flex-col gap-1.5 border-b border-slate-200/60 dark:border-slate-700/60 pb-2 last:border-b-0 last:pb-0"
                                >
                                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                                    <span>
                                      {it.quantity}x {it.productName}
                                    </span>
                                    <span className="text-[10px] bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 px-1.5 py-0.5 rounded font-semibold">
                                      Size {curSize}
                                    </span>
                                  </div>

                                  {/* Hiển thị tóm tắt tùy chọn hiện tại */}
                                  <div className="flex flex-wrap gap-1 text-[10px] text-slate-600 dark:text-slate-300">
                                    <span>Đường: {curSugar}</span>
                                    <span>· Đá: {curIce}</span>
                                    {curToppings.length > 0 && (
                                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                        · +{curToppings.join(', ')}
                                      </span>
                                    )}
                                    {it.note && <span className="italic">({it.note})</span>}
                                  </div>

                                  {/* Bộ nút chỉnh nhanh trực tiếp khi đang chờ duyệt */}
                                  {isPending && (
                                    <div className="pt-1 space-y-1.5">
                                      <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                        {/* Tăng giảm số lượng */}
                                        <div className="inline-flex items-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-0.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUpdatePendingItem(index, iIdx, (old) => ({
                                                ...old,
                                                quantity: Math.max(1, (Number(old.quantity) || 1) - 1),
                                              }))
                                            }
                                            className="p-0.5 text-slate-600 hover:text-indigo-600"
                                            title="Giảm số lượng"
                                          >
                                            <Minus className="h-3 w-3" />
                                          </button>
                                          <span className="px-1.5 font-bold text-slate-900 dark:text-white">
                                            {it.quantity}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUpdatePendingItem(index, iIdx, (old) => ({
                                                ...old,
                                                quantity: (Number(old.quantity) || 1) + 1,
                                              }))
                                            }
                                            className="p-0.5 text-slate-600 hover:text-indigo-600"
                                            title="Tăng số lượng"
                                          >
                                            <Plus className="h-3 w-3" />
                                          </button>
                                        </div>

                                        {/* Đổi Size M/L */}
                                        {msg.action !== 'remove' && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdatePendingItem(index, iIdx, (old) => ({
                                                  ...old,
                                                  size: curSize === 'L' ? 'M' : 'L',
                                                }))
                                              }
                                              className={`px-2 py-0.5 rounded-md border font-semibold transition-colors ${
                                                curSize === 'L'
                                                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                                                  : 'bg-white border-slate-300 text-slate-700 hover:border-indigo-400'
                                              }`}
                                              title="Đổi Size M / Size L"
                                            >
                                              Size {curSize}
                                            </button>

                                            {/* Đổi % Đường */}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const normalized = curSugar.replace(/\s*đường/i, '').trim();
                                                const idxS = SUGAR_CYCLE.indexOf(normalized);
                                                const nextS = SUGAR_CYCLE[(idxS + 1) % SUGAR_CYCLE.length];
                                                handleUpdatePendingItem(index, iIdx, (old) => ({
                                                  ...old,
                                                  sugar: nextS,
                                                }));
                                              }}
                                              className="px-2 py-0.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:border-indigo-400 font-medium"
                                              title="Chạm để đổi mức đường"
                                            >
                                              🍬 {curSugar}
                                            </button>

                                            {/* Đổi % Đá */}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const idxI = ICE_CYCLE.indexOf(curIce);
                                                const nextI = ICE_CYCLE[(idxI + 1) % ICE_CYCLE.length];
                                                handleUpdatePendingItem(index, iIdx, (old) => ({
                                                  ...old,
                                                  ice: nextI,
                                                }));
                                              }}
                                              className="px-2 py-0.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:border-indigo-400 font-medium"
                                              title="Chạm để đổi mức đá"
                                            >
                                              🧊 {curIce}
                                            </button>
                                          </>
                                        )}
                                      </div>

                                      {/* Hàng chọn nhanh Topping */}
                                      {msg.action !== 'remove' && (
                                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                          {QUICK_TOPPINGS.map((topName) => {
                                            const active = curToppings.includes(topName);
                                            return (
                                              <button
                                                key={topName}
                                                type="button"
                                                onClick={() =>
                                                  handleUpdatePendingItem(index, iIdx, (old) => {
                                                    const existing = old.toppings || [];
                                                    const nextTops = existing.includes(topName)
                                                      ? existing.filter((t) => t !== topName)
                                                      : [...existing, topName];
                                                    return { ...old, toppings: nextTops };
                                                  })
                                                }
                                                className={`px-1.5 py-0.5 rounded border transition-colors ${
                                                  active
                                                    ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                                                    : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                                                }`}
                                              >
                                                +{topName}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-2 rounded-lg">
                            Chuyển đến làm việc với bàn: <strong>{msg.targetTable?.name}</strong>
                          </div>
                        )}

                        {/* Bảng So sánh thay đổi giỏ hàng (Visual Cart Diff — gom nhóm theo bàn khi đa bàn) */}
                        {computedCartDiff.length > 0 && (
                          <div className="rounded-lg border border-indigo-100 dark:border-slate-700 bg-indigo-50/50 dark:bg-slate-800/90 p-2 space-y-1.5">
                            <div className="text-[10.5px] font-bold text-indigo-900 dark:text-indigo-200 flex items-center justify-between">
                              <span>📊 So sánh thay đổi giỏ hàng (Diff):</span>
                              {showGroupedDiff && (
                                <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                                  Theo từng bàn
                                </span>
                              )}
                            </div>
                            {diffGroups.map((group) => (
                              <div
                                key={group.key}
                                className={
                                  showGroupedDiff
                                    ? 'rounded-md bg-white/75 dark:bg-slate-900/50 border border-indigo-100/80 dark:border-slate-700/80 p-1.5 space-y-0.5'
                                    : 'space-y-0.5'
                                }
                              >
                                {(showGroupedDiff || (group.tableName && affectedTables.length > 1)) && group.tableName && (
                                  <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 pb-0.5 border-b border-indigo-100/60 dark:border-slate-700/60">
                                    📍 {group.tableName}
                                  </div>
                                )}
                                {group.rows.map((d, dIdx) => (
                                  <div
                                    key={`${d.productId}-${dIdx}`}
                                    className="flex items-center justify-between text-[11px] py-0.5 border-b border-indigo-100/60 dark:border-slate-700 last:border-b-0"
                                  >
                                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate pr-2">
                                      {d.productName}
                                    </span>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="text-slate-500 dark:text-slate-400 text-[10px]">
                                        Trước: <b>{d.beforeQty}</b> ➔ Sau: <b>{d.afterQty}</b>
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.2 rounded font-bold text-[10px] ${
                                          d.delta >= 0
                                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                        }`}
                                      >
                                        {d.delta >= 0 ? `+${d.delta}` : d.delta} ly
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Ghi chú nhắc nhở duyệt */}
                        <div className="text-[10.5px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2 rounded border border-amber-200/60 flex items-start gap-1.5 leading-snug">
                          <span className="font-bold shrink-0">⚠️ Duyệt bằng tay:</span>
                          <span>
                            Vui lòng kiểm tra lại xem AI đã nhận diện đúng bàn và món bạn cần chưa trước khi áp dụng vào giỏ hàng.
                          </span>
                        </div>

                        {/* Nút hành động Duyệt / Hủy */}
                        <div className="pt-1 flex items-center justify-end gap-2">
                          {msg.approvalStatus === 'confirmed' ? (
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/60 px-3 py-1.5 rounded-lg border border-emerald-300">
                              <Check className="h-4 w-4" />
                              <span>
                                Đã duyệt & áp dụng vào {affectedTablesLabel || msg.targetTable?.name || 'bàn'}
                                {msg.approvalTimestamp ? ` (${msg.approvalTimestamp})` : ''}
                              </span>
                            </div>
                          ) : msg.approvalStatus === 'rejected' ? (
                            <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-lg">
                              <X className="h-4 w-4" />
                              <span>Đã hủy bỏ thao tác này</span>
                            </div>
                          ) : (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleRejectOrder(index)}
                                className="h-8 px-2.5 text-xs text-gray-600 hover:text-red-600 hover:bg-red-50 border-gray-300 font-medium"
                              >
                                <X className="h-3.5 w-3.5 mr-1" />
                                Hủy bỏ
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleApproveOrder(index)}
                                className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm flex items-center gap-1"
                              >
                                <Check className="h-3.5 w-3.5 mr-1" />
                                {msg.operations && msg.operations.length > 0
                                  ? `Xác nhận áp dụng (${msg.operations.length} bước${
                                      affectedTables.length > 1 ? ` · ${affectedTables.length} bàn` : ''
                                    })`
                                  : msg.action === 'select_table' && msg.targetTable
                                  ? `Xác nhận mở ${msg.targetTable.name}`
                                  : 'Xác nhận duyệt áp dụng'}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                </div>
              );
            })}

            {isLoading && (
              <div className="flex flex-col items-start gap-1.5 py-1">
                <div className="flex items-center gap-1.5 text-[10px] text-gray-400 font-semibold px-1">
                  <span>Trợ lý H2 MilkTea</span>
                </div>
                <div className="rounded-2xl px-4 py-3 bg-gradient-to-r from-indigo-50/80 via-purple-50/80 to-pink-50/80 border border-indigo-100 shadow-xs flex items-center gap-3">
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-2 h-2 rounded-full bg-purple-500 animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-2 h-2 rounded-full bg-pink-500 animate-bounce" />
                  </div>
                  <span className="text-xs font-medium text-indigo-900/80 animate-pulse">
                    Đang suy nghĩ câu trả lời phù hợp nhất...
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <div className="border-t border-gray-100 bg-white p-3 pb-safe">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSendMessage();
                }}
                onFocus={() => {
                  if (isMobile) {
                    setTimeout(() => scrollToBottom(true), 300);
                  }
                }}
                disabled={isLoading || isTranscribing}
                placeholder={
                  isTranscribing
                    ? 'Đang nhận diện giọng nói…'
                    : isRecording
                    ? `Đang ghi âm (${recordingSeconds}s)… Bấm micro để gửi`
                    : `Hỏi bất kỳ điều gì về ${pageContext.name}…`
                }
                className="h2-chatbot-input flex-1 rounded-xl border border-gray-200 bg-gray-50/80 px-3.5 py-2.5 text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 select-text"
              />

              {/* Nút Giọng nói (hỗ trợ cả iPhone/iOS lẫn Android/Desktop) */}
              <Button
                type="button"
                size="sm"
                variant={isRecording ? 'destructive' : 'outline'}
                onClick={startOrStopVoice}
                disabled={isLoading || isTranscribing}
                className="h-9 w-9 p-0 rounded-xl shrink-0"
                title={
                  isTranscribing
                    ? 'Đang nhận diện giọng nói…'
                    : isRecording
                    ? 'Bấm để dừng và gửi giọng nói'
                    : 'Nhập bằng giọng nói'
                }
                aria-label={
                  isTranscribing
                    ? 'Đang nhận diện giọng nói'
                    : isRecording
                    ? 'Dừng ghi âm và gửi'
                    : 'Nhập bằng giọng nói'
                }
              >
                {isTranscribing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                ) : (
                  <Mic className={`h-4 w-4 ${isRecording ? 'animate-pulse text-white' : 'text-gray-600'}`} />
                )}
              </Button>

              {/* Nút Gửi */}
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSendMessage()}
                disabled={isLoading || !inputValue.trim()}
                className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shrink-0 shadow-sm"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Nút FAB nổi góc màn hình để mở Chatbot bất kỳ lúc nào */}
      <button
        ref={fabRef}
        type="button"
        style={fabPositionStyle}
        {...fabDragHandlers}
        onClick={() => {
          if (consumeFabDragFlag()) return;
          setIsOpen((prev) => !prev);
        }}
        className={`h2-floating-bubble fixed z-[45] flex h-11 w-11 sm:h-12 sm:w-12 md:h-13 md:w-13 items-center justify-center rounded-full bg-indigo-600/95 hover:bg-indigo-700 text-white shadow-indigo-600/30 cursor-grab active:cursor-grabbing ${
          isDraggingFab
            ? 'scale-105 shadow-2xl ring-2 ring-indigo-300/80'
            : 'shadow-lg hover:scale-105 active:scale-95 transition-transform'
        } ${
          !fabPosition
            ? isPOS
              ? 'bottom-[calc(9.5rem+env(safe-area-inset-bottom,0px))] right-3 md:bottom-[5.25rem] lg:bottom-5 lg:right-[calc(390px+1.25rem)]'
              : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-3 md:bottom-5 md:right-5'
            : ''
        }`}
        title="Nhấn giữ để kéo di chuyển nút Trợ lý AI khắp màn hình"
        aria-label="Trợ lý AI H2"
      >
        {isOpen ? (
          <X className="h-6 w-6 pointer-events-none" />
        ) : (
          <div className="relative pointer-events-none">
            <Bot className="h-7 w-7" />
            <span className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
            </span>
          </div>
        )}
      </button>
    </>
  );
}
