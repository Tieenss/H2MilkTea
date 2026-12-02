'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bot,
  X,
  Send,
  Mic,
  Loader2,
  Maximize2,
  RotateCcw,
  Minimize2,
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
  Clock,
  MessageSquarePlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import toast from 'react-hot-toast';
import { getAppearanceSettings, applyAppearanceSettings } from '@/utils/appearanceSettings';
import authUtils from '@/utils/authUtils';
import { detectTableArea, DEFAULT_AREAS } from '@/app/(dashboard)/tables/utils/constants';
import { installRuntimeErrorListeners } from '@/lib/ai/runtimeErrorBuffer';
import {
  shouldInvokeSupportClassifier,
  collectClientDiagnostics,
  classifySupportWithResilience,
  evaluateSupportDecision,
} from '@/lib/ai/supportDiagnostics';
import { SupportActionCard, type SupportCardPayload } from '@/components/SupportActionCard';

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

export interface AssistantOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  size?: string;
  sugar?: string;
  ice?: string;
  toppings?: string[];
  note?: string;
  price?: number;
}

export interface DisambiguationCandidate {
  id: string;
  name: string;
  price: number;
  category?: string;
}

export interface CartDiffEntry {
  productId: string;
  productName: string;
  beforeQty: number;
  afterQty: number;
  delta: number;
  unitPrice?: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  source?: 'rule' | 'llm' | 'fallback';
  action?: 'add' | 'remove' | 'select_table' | 'clear_cart' | 'qa' | 'none';
  targetTable?: { id: string; name: string } | null;
  items?: AssistantOrderItem[];
  logId?: string;
  disambiguation?: DisambiguationCandidate[];
  originalRequest?: string;
  cartDiff?: CartDiffEntry[];
  approvalStatus?: 'pending' | 'confirmed' | 'rejected';
  approvalTimestamp?: string;
  quickNav?: { label: string; route: string };
  supportCard?: SupportCardPayload;
}

const VI_WORD_NUM_MAP: Record<string, number> = {
  một: 1,
  mot: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  bon: 4,
  tư: 4,
  tu: 4,
  năm: 5,
  nam: 5,
  sáu: 6,
  sau: 6,
  bảy: 7,
  bay: 7,
  tám: 8,
  tam: 8,
  chín: 9,
  chin: 9,
  mười: 10,
  muoi: 10,
};

function buildDisambiguationReply(
  candidateName: string,
  originalText: string,
  targetTable?: { id: string; name: string } | null
): string {
  const raw = (originalText || '').trim();
  const verb = /\b(bớt|xóa|hủy|bỏ|giảm|trừ)\b/i.test(raw) ? 'Bớt' : 'Thêm';

  // Tách phần bàn và % đường/đá để tránh nhầm số bàn hoặc % thành số lượng ly
  const withoutTableAndPct = raw
    .replace(/\b(?:bàn|ban|phòng|phong)\s*(?:số\s*)?(?:vip\s*)?\(?[a-z0-9]+\)?/gi, ' ')
    .replace(/\d+\s*%/g, ' ');

  let quantity = 1;
  const digitMatch = withoutTableAndPct.match(/\b(\d{1,3})\s*(?:ly|cốc|phần|cái|tách|món|chai|lon)?\b/i);
  if (digitMatch) {
    const parsed = parseInt(digitMatch[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) quantity = parsed;
  } else {
    const wordMatch = withoutTableAndPct.match(
      /\b(một|mot|hai|ba|bốn|bon|tư|tu|năm|nam|sáu|sau|bảy|bay|tám|tam|chín|chin|mười|muoi)\b/i
    );
    if (wordMatch) {
      const mapped = VI_WORD_NUM_MAP[wordMatch[1].toLowerCase()];
      if (mapped) quantity = mapped;
    }
  }

  // Bảo toàn bàn mục tiêu từ targetTable hoặc trích xuất từ câu gốc
  let tableSuffix = '';
  if (targetTable?.name) {
    tableSuffix = ` cho ${targetTable.name}`;
  } else {
    const tableMatch = raw.match(/\b((?:bàn|phòng)\s*(?:số\s*)?(?:vip\s*)?\(?[a-z0-9]+\)?)/i);
    if (tableMatch) {
      tableSuffix = ` cho ${tableMatch[1].trim()}`;
    }
  }

  return `${verb} ${quantity} ${candidateName}${tableSuffix}`;
}

interface ChatSessionRecord {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

interface PageContextInfo {
  name: string;
  category: string;
  description: string;
  icon: React.ReactNode;
  suggestedChips: string[];
}

const SUGAR_CYCLE = ['100%', '70%', '50%', '30%', '0%'];
const ICE_CYCLE = ['100% đá', '70% đá', '50% đá', '30% đá', '0% đá', 'Nóng'];
const QUICK_TOPPINGS = [
  'Trân châu đen',
  'Trân châu trắng',
  'Kem cheese',
  'Pudding trứng',
  'Thạch củ năng',
];

const SESSIONS_STORAGE_KEY = 'h2_global_assistant_sessions_v1';
const MESSAGES_STORAGE_KEY = 'h2_global_assistant_messages';
const LEGACY_HISTORY_KEY = 'h2_global_assistant_history';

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
};

export function GlobalAssistant() {
  const pathname = usePathname() || '/';
  const router = useRouter();

  // Xác định ngữ cảnh trang hiện tại
  const pageContext = PAGE_CONTEXT_MAP[pathname] || {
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

  const isPOS = pathname === '/pos' || pathname?.startsWith('/pos');

  const [isOpen, setIsOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 420,
    height: 560,
  });

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => `sess_${Date.now()}`);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);

  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatWindowRef = useRef<HTMLDivElement>(null);
  const isResizingRef = useRef(false);
  const requestIdRef = useRef(0);
  const [isResizing, setIsResizing] = useState(false);

  // Lắng nghe lỗi runtime phía trình duyệt (Ring Buffer 10 lỗi, tự ẩn thông tin nhạy cảm)
  useEffect(() => {
    installRuntimeErrorListeners();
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

  // Nhận diện màn hình di động (< 640px) và tự động căn chỉnh FAB / Cửa sổ
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 640;
      setIsMobile(mobile);
      // Tự động bảo vệ nút FAB không bị tràn ra ngoài màn hình khi xoay màn hình hoặc đổi viewport
      setFabPosition((current) => {
        if (!current) return current;
        const clampedX = Math.max(10, Math.min(window.innerWidth - 60, current.x));
        const clampedY = Math.max(10, Math.min(window.innerHeight - 70, current.y));
        if (clampedX !== current.x || clampedY !== current.y) {
          return { x: clampedX, y: clampedY };
        }
        return current;
      });
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Kéo di chuyển nút nổi FAB (Draggable Button)
  const [fabPosition, setFabPosition] = useState<{ x: number; y: number } | null>(null);
  const isDraggingFabRef = useRef(false);
  const fabStartRef = useRef<{ startX: number; startY: number; startLeft: number; startTop: number }>({
    startX: 0,
    startY: 0,
    startLeft: 0,
    startTop: 0,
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

  const handleFabStart = (clientX: number, clientY: number, target: HTMLElement) => {
    isDraggingFabRef.current = false;
    const rect = target.getBoundingClientRect();
    fabStartRef.current = {
      startX: clientX,
      startY: clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };

    target.style.transition = 'none';
    target.style.willChange = 'left, top';

    let rafId: number | null = null;
    let latestX = rect.left;
    let latestY = rect.top;

    const applyDOM = () => {
      target.style.left = `${latestX}px`;
      target.style.top = `${latestY}px`;
      target.style.bottom = 'auto';
      target.style.right = 'auto';
      rafId = null;
    };

    const handleMove = (moveX: number, moveY: number) => {
      const deltaX = moveX - fabStartRef.current.startX;
      const deltaY = moveY - fabStartRef.current.startY;
      if (!isDraggingFabRef.current && Math.hypot(deltaX, deltaY) > 3) {
        isDraggingFabRef.current = true;
      }
      if (isDraggingFabRef.current) {
        latestX = Math.max(10, Math.min(window.innerWidth - 60, fabStartRef.current.startLeft + deltaX));
        latestY = Math.max(10, Math.min(window.innerHeight - 70, fabStartRef.current.startTop + deltaY));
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

      target.style.transition = '';
      target.style.willChange = '';

      if (isDraggingFabRef.current) {
        setFabPosition({ x: latestX, y: latestY });
        try {
          localStorage.setItem('h2_global_assistant_fab_pos', JSON.stringify({ x: latestX, y: latestY }));
        } catch {}
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleEnd);
  };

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

  // 1. Khôi phục kích thước, phiên chat và lịch sử chat từ localStorage
  useEffect(() => {
    try {
      const savedDim = localStorage.getItem('h2_global_assistant_size');
      if (savedDim) {
        const parsed = JSON.parse(savedDim);
        if (parsed.width && parsed.height) {
          setDimensions(parsed);
        }
      }
      const savedFab = localStorage.getItem('h2_global_assistant_fab_pos');
      if (savedFab) {
        const p = JSON.parse(savedFab);
        if (typeof p.x === 'number' && typeof p.y === 'number') {
          const safeX = Math.max(10, Math.min(window.innerWidth - 60, p.x));
          const safeY = Math.max(10, Math.min(window.innerHeight - 70, p.y));
          setFabPosition({ x: safeX, y: safeY });
        }
      }

      const savedWin = localStorage.getItem('h2_global_assistant_window_pos');
      if (savedWin) {
        const pw = JSON.parse(savedWin);
        if (typeof pw.x === 'number' && typeof pw.y === 'number') {
          setWindowPosition(pw);
        }
      }

      const savedSessions = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (savedSessions) {
        const parsedSessions = JSON.parse(savedSessions);
        if (Array.isArray(parsedSessions)) {
          setSessions(parsedSessions);
        }
      }

      const savedChat =
        localStorage.getItem(MESSAGES_STORAGE_KEY) ||
        localStorage.getItem(LEGACY_HISTORY_KEY);
      if (savedChat) {
        const parsedChat = JSON.parse(savedChat);
        if (Array.isArray(parsedChat) && parsedChat.length > 0) {
          setMessages(parsedChat);
          return;
        }
      }
      setMessages([getDefaultGreetingMessage()]);
    } catch {
      // Bỏ qua lỗi truy cập storage
    }
  }, [getDefaultGreetingMessage]);

  // Lưu lịch sử chat hiện tại & cập nhật vào danh sách phiên gần đây
  useEffect(() => {
    if (messages.length > 0) {
      try {
        const trimmed = messages.slice(-25);
        localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(trimmed));
        localStorage.setItem(LEGACY_HISTORY_KEY, JSON.stringify(trimmed));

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
            try {
              localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(next));
            } catch {}
            return next;
          });
        }
      } catch {}
    }
  }, [messages, currentSessionId]);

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
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(next));
        localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify([greeting]));
        localStorage.setItem(LEGACY_HISTORY_KEY, JSON.stringify([greeting]));
      } catch {}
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
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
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

  // 4.5 BỘ NHẬN DIỆN LỆNH TỨC THỜI (0.01 GIÂY - 100% FREE - KHÔNG TỐN TOKEN AI)
  const parseAndExecuteInstantCommand = async (rawText: string): Promise<boolean> => {
    const text = rawText.trim().toLowerCase();

    // Lệnh 1: In tem nhãn dán ly
    if (/^(in\s*(tem|nhãn|tem\s*ly|label|tem\s*dán)|print\s*label)/i.test(text) || text === 'in tem dán ly') {
      if (pathname === '/pos') {
        window.dispatchEvent(new CustomEvent('h2_pos_ai_apply', { detail: { action: 'print_labels' } }));
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '🖨️ **Đang mở hộp thoại in tem nhãn ly!**\nĐã sẵn sàng tạo lệnh in tem cho các ly đồ uống trong giỏ hàng.',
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
          },
        ]);
      }
      return true;
    }

    // Lệnh 2: In hóa đơn / bill
    if (/^(in\s*(hóa\s*đơn|bill|phiếu\s*tính\s*tiền|receipt)|print\s*receipt)/i.test(text) || text === 'in hóa đơn thanh toán') {
      if (pathname === '/pos') {
        window.dispatchEvent(new CustomEvent('h2_pos_ai_apply', { detail: { action: 'print_receipt' } }));
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '🧾 **Đang kích hoạt lệnh in hóa đơn thanh toán!**\nDữ liệu đơn hàng đang được chuyển tới mẫu in nhiệt.',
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
          },
        ]);
      }
      return true;
    }

    // Lệnh 3: Gửi đơn sang Bếp / Pha chế
    if (/^(gửi\s*(đến|sang)?\s*(bếp|pha\s*chế)|chuyển\s*(sang)?\s*bếp|bếp\s*làm\s*món)/i.test(text) || text === 'gửi đơn sang bếp pha chế') {
      if (pathname === '/pos') {
        window.dispatchEvent(new CustomEvent('h2_pos_ai_apply', { detail: { action: 'send_kitchen' } }));
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '👨‍🍳 **Đã gửi danh sách món sang Màn hình Bếp KDS!**\nCác món đã được xếp vào hàng chờ pha chế của quán.',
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
          },
        ]);
      }
      return true;
    }

    // Lệnh 4: Mở thanh toán tại quầy
    if (/^(thanh\s*toán|tính\s*tiền|mở\s*thanh\s*toán|checkout)/i.test(text) || text === 'thanh toán tại quầy') {
      if (pathname === '/pos') {
        window.dispatchEvent(new CustomEvent('h2_pos_ai_apply', { detail: { action: 'checkout' } }));
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '💳 **Đã mở hộp thoại thanh toán!**\nBạn có thể thu Tiền mặt hoặc hiển thị mã VietQR để SePay tự động báo có.',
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

    // Lệnh 5: Xóa sạch giỏ hàng (Yêu cầu xác nhận trên /pos, thông báo rõ khi ở trang khác)
    if (/^(xóa\s*(sạch)?\s*giỏ(\s*hàng)?|hủy\s*giỏ|clear\s*cart)/i.test(text)) {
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

    // Lệnh 6.6: Tra cứu trạng thái bàn theo khu vực (Ưu tiên dữ liệu live từ /api/db)
    if (/(danh\s*sách\s*bàn|bàn\s*khu|bàn\s*trống|tình\s*trạng\s*bàn)/i.test(text)) {
      const { rows: allTables, source: tableSource } = await fetchLiveTableData('DSBAN');

      if (allTables.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              '⚠️ Hiện chưa lấy được danh sách bàn từ hệ thống `/api/db`. Vui lòng kiểm tra kết nối hoặc mở trang **Quản lý bàn (`/tables`)**.',
            source: 'rule',
          },
        ]);
        return true;
      }

      const areaStats: Record<string, { total: number; active: number; empty: number }> = {
        'Phòng hát': { total: 0, active: 0, empty: 0 },
        'Quầy': { total: 0, active: 0, empty: 0 },
        'Vườn': { total: 0, active: 0, empty: 0 },
        'Mang về': { total: 0, active: 0, empty: 0 },
      };

      allTables.forEach((t) => {
        const a = detectTableArea(t['Tên bàn'], t['Khu vực']);
        if (!areaStats[a]) {
          areaStats[a] = { total: 0, active: 0, empty: 0 };
        }
        areaStats[a].total++;
        if (t['Trạng thái'] === 'Đang hoạt động' || t['Trạng thái'] === 'Trống') {
          areaStats[a].empty++;
        } else {
          areaStats[a].active++;
        }
      });

      const summaryLines = Object.entries(areaStats).map(([areaName, stat]) => {
        const icon = areaName === 'Phòng hát' ? '🎤' : areaName === 'Vườn' ? '🌿' : areaName === 'Quầy' ? '☕' : '🛍️';
        return `• **${icon} ${areaName}:** ${stat.total} bàn (${stat.empty} bàn sẵn sàng, ${stat.active} bàn đang phục vụ/bảo trì)`;
      }).join('\n');

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `📊 **TÌNH TRẠNG CÁC KHU VỰC BÀN HIỆN TẠI:**\n\n` +
            summaryLines +
            `\n\n💡 **Gợi ý:** Bạn có thể ra lệnh *"tạo bàn nhanh khu phòng hát"* hoặc *"mở bàn 01"* để thao tác ngay! *[Nguồn: ${tableSource === 'api' ? 'Dữ liệu Live /api/db (DSBAN)' : 'Bộ nhớ cục bộ'}]*`,
          source: 'rule',
        },
      ]);
      return true;
    }

    // Lệnh 6.7: Truy vấn Báo cáo Doanh thu Live (Phân quyền Admin & Quản lý, lấy từ /api/db)
    if (
      /(doanh\s*thu\s*(hôm\s*nay|thế\s*nào|hiện\s*tại|tổng)?|hôm\s*nay\s*bán\s*được\s*bao\s*nhiêu|báo\s*cáo\s*nhanh\s*doanh\s*thu|tổng\s*doanh\s*thu)/i.test(text) &&
      !/(mở|vào|đến|chuyển\s*sang|đi\s*tới)\s*(trang|màn\s*hình)?\s*báo\s*cáo/i.test(text)
    ) {
      const userData = authUtils.getUserData();
      const isAdmin = userData?.['Phân quyền'] === 'Admin';
      const isManager =
        userData?.['Phân quyền'] === 'Quản lý' ||
        userData?.['Chức vụ']?.toLowerCase().includes('quản lý');

      if (!isAdmin && !isManager) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              `⛔ **CHỨC NĂNG DÀNH CHO QUẢN LÝ & ADMIN**\n` +
              `Tài khoản hiện tại (**${userData?.['Họ và Tên'] || 'Nhân viên'}** - *${userData?.['Phân quyền'] || 'Thu ngân'}*) không có quyền tra cứu tổng doanh thu cửa hàng qua AI.`,
            source: 'rule',
          },
        ]);
        return true;
      }

      const { rows: invoices, source: invSource } = await fetchLiveTableData('HOADON');

      if (invoices.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              '📈 **CHƯA CÓ DỮ LIỆU HÓA ĐƠN TRONG HỆ THỐNG**\n' +
              'Hiện tại bảng `HOADON` trên `/api/db` chưa ghi nhận giao dịch nào.',
            source: 'rule',
          },
        ]);
        return true;
      }

      const isPaidStatus = (s: any) => {
        const norm = String(s || '').trim();
        return !norm || norm === 'Đã thanh toán' || norm === 'Đã hoàn thành' || norm === 'Hoàn thành';
      };

      const paidInvoices = invoices.filter((inv) => isPaidStatus(inv['Trạng thái']));
      const canceledInvoices = invoices.filter((inv) =>
        String(inv['Trạng thái'] || '').toLowerCase().includes('hủy')
      );

      const now = new Date();
      let todayRevenue = 0;
      let todayOrders = 0;
      let totalRevenue = 0;
      let cashRevenue = 0;
      let transferRevenue = 0;

      for (const inv of paidInvoices) {
        const amount =
          Number(String(inv['Tổng tiền'] ?? inv['Khách trả'] ?? 0).replace(/[^0-9.-]+/g, '')) || 0;
        totalRevenue += amount;

        const rawDate = inv['Ngày'] || inv['Thời gian'];
        const parsedDate = rawDate ? authUtils.parseFlexibleDate(String(rawDate)) : null;
        if (
          parsedDate &&
          !isNaN(parsedDate.getTime()) &&
          parsedDate.getDate() === now.getDate() &&
          parsedDate.getMonth() === now.getMonth() &&
          parsedDate.getFullYear() === now.getFullYear()
        ) {
          todayRevenue += amount;
          todayOrders += 1;
        }

        const payType = String(inv['Loại thanh toán'] || inv['Hình thức thanh toán'] || '').toLowerCase();
        if (payType.includes('chuyển khoản') || payType.includes('qr') || payType.includes('vietqr')) {
          transferRevenue += amount;
        } else {
          cashRevenue += amount;
        }
      }

      const avgOrder = paidInvoices.length > 0 ? Math.round(totalRevenue / paidInvoices.length) : 0;

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            `📈 **BÁO CÁO DOANH THU TRỰC TIẾP (LIVE BI):**\n\n` +
            `• **Doanh thu hôm nay:** **${todayRevenue.toLocaleString('vi-VN')} đ** (${todayOrders} đơn)\n` +
            `• **Tổng doanh thu thuần ghi nhận:** **${totalRevenue.toLocaleString('vi-VN')} đ**\n` +
            `• **Số hóa đơn thành công:** ${paidInvoices.length} đơn (Hủy: ${canceledInvoices.length} đơn)\n` +
            `• **Giá trị trung bình/đơn (AOV):** ${avgOrder.toLocaleString('vi-VN')} đ\n` +
            `• **Tiền mặt:** ${cashRevenue.toLocaleString('vi-VN')} đ\n` +
            `• **Chuyển khoản / VietQR:** ${transferRevenue.toLocaleString('vi-VN')} đ\n\n` +
            `💡 *[Nguồn: ${invSource === 'api' ? 'Dữ liệu Live /api/db (HOADON)' : 'Bộ nhớ cục bộ'}]*`,
          source: 'rule',
        },
      ]);
      return true;
    }

    // Lệnh 6.8: Cảnh báo Nguyên liệu sắp hết / Kiểm tra tồn kho Live (Lấy từ /api/db)
    if (
      /(nguyên\s*liệu\s*(nào\s*)?(sắp\s*hết|cần\s*nhập|cảnh\s*báo)|kiểm\s*tra\s*tồn\s*kho|cảnh\s*báo\s*tồn\s*kho)/i.test(text)
    ) {
      const [{ rows: ingredients, source: ingSource }, { rows: transactions }] = await Promise.all([
        fetchLiveTableData('NGUYENLIEU'),
        fetchLiveTableData('NHAPXUATKHO'),
      ]);

      if (ingredients.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              '📦 **CHƯA CÓ DỮ LIỆU NGUYÊN LIỆU TỪ HỆ THỐNG**\n' +
              'Không tìm thấy danh mục `NGUYENLIEU` trên `/api/db`. Vui lòng kiểm tra lại tại mục **Kho hàng (`/inventory`)**.',
            source: 'rule',
          },
        ]);
        return true;
      }

      // Tổng hợp nhập/xuất theo IDNguyenLieu nếu bản ghi NGUYENLIEU chưa lưu trực tiếp Số lượng tồn
      const netStockMap = new Map<string, number>();
      for (const tx of transactions) {
        const type = String(tx?.LoaiGiaoDich || '');
        const sign = type === 'Nhập kho' ? 1 : type === 'Xuất kho' ? -1 : 0;
        if (!sign || !Array.isArray(tx?.ChiTiet)) continue;
        for (const line of tx.ChiTiet) {
          const matId = String(line?.IDNguyenLieu || '');
          const qty = Number(line?.SoLuong) || 0;
          if (matId) {
            netStockMap.set(matId, (netStockMap.get(matId) || 0) + sign * qty);
          }
        }
      }

      const enriched = ingredients.map((item) => {
        const id = String(item.IDNguyenLieu || '');
        const hasExplicitStock = item['Số lượng tồn'] !== undefined || item['Tồn kho'] !== undefined;
        const currentQty = hasExplicitStock
          ? Number(item['Số lượng tồn'] ?? item['Tồn kho'] ?? 0)
          : (netStockMap.get(id) ?? 0);
        const warnThreshold = Number(item['Số lượng cảnh báo'] ?? 5);
        return {
          ...item,
          _computedStock: currentQty,
          _warnThreshold: warnThreshold,
          _isLow: currentQty <= warnThreshold,
        };
      });

      const lowStockList = enriched.filter((item) => item._isLow);
      const previewItems = (lowStockList.length > 0 ? lowStockList : enriched).slice(0, 6);
      const lines = previewItems
        .map((it) => {
          const unit = it['Đơn vị tính'] || '';
          return `• **${it['Tên nguyên liệu']}** (\`${it.IDNguyenLieu}\`): Tồn **${it._computedStock} ${unit}** *(Ngưỡng cảnh báo: ${it._warnThreshold} ${unit})*`;
        })
        .join('\n');

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            `📦 **KIỂM TRA TỒN KHO & NGUYÊN LIỆU CẦN LƯU Ý (${lowStockList.length}/${enriched.length} mặt hàng chạm ngưỡng):**\n\n` +
            lines +
            `\n\n💡 Bạn có thể vào mục **Kho hàng (\`/inventory\`)** để lập phiếu nhập kho hoặc kiểm kê định kỳ. *[Nguồn: ${ingSource === 'api' ? 'Dữ liệu Live /api/db (NGUYENLIEU)' : 'Bộ nhớ cục bộ'}]*`,
          source: 'rule',
        },
      ]);
      return true;
    }

    // Lệnh 6.9: Kiểm tra giỏ hàng của một bàn cụ thể ("bàn 3 đang có món gì", "kiểm tra giỏ hàng bàn 2")
    const inspectCartMatch = text.match(
      /(?:kiểm\s*tra\s*giỏ\s*hàng|xem\s*đơn|xem\s*giỏ\s*hàng|đang\s*có\s*món\s*gì).*?\b(?:bàn\s*([a-z0-9]+))|\b(?:bàn\s*([a-z0-9]+))\s*(?:đang\s*có\s*món\s*gì|gọi\s*món\s*gì|có\s*đơn\s*gì)/i
    );
    if (inspectCartMatch) {
      const requestedNum = (inspectCartMatch[1] || inspectCartMatch[2] || '').trim();
      const isNumericRequest = /^\d+$/.test(requestedNum);
      const requestedNumericVal = isNumericRequest ? Number(requestedNum) : NaN;
      let targetTblName = `Bàn ${requestedNum}`;
      let matchedTableId: string | null = null;
      let cartItems: any[] = [];

      // Ưu tiên tra cứu IDBAN chính xác từ danh sách bàn live (DSBAN)
      try {
        const { rows: liveTables } = await fetchLiveTableData('DSBAN');
        if (liveTables.length > 0) {
          const foundLive = liveTables.find((t: any) => {
            const idStr = String(t.IDBAN || '').trim();
            const nameStr = String(t['Tên bàn'] || '').trim();
            if (idStr.toLowerCase() === requestedNum.toLowerCase()) return true;
            if (nameStr.toLowerCase() === `bàn ${requestedNum}`.toLowerCase()) return true;
            if (isNumericRequest) {
              const nameNumMatch = nameStr.match(/(\d+)/);
              if (nameNumMatch && Number(nameNumMatch[1]) === requestedNumericVal) return true;
              const idNumMatch = idStr.match(/(\d+)$/);
              if (idNumMatch && Number(idNumMatch[1]) === requestedNumericVal) return true;
            }
            return false;
          });
          if (foundLive) {
            matchedTableId = String(foundLive.IDBAN || '').trim() || null;
            targetTblName = String(foundLive['Tên bàn'] || targetTblName);
          }
        }
      } catch {}

      try {
        const cartsStr = typeof window !== 'undefined' ? localStorage.getItem('h2_pos_carts_v1') : null;
        if (cartsStr) {
          const parsedCarts = JSON.parse(cartsStr);
          if (matchedTableId && Array.isArray(parsedCarts?.[matchedTableId]) && parsedCarts[matchedTableId].length > 0) {
            cartItems = parsedCarts[matchedTableId];
          } else {
            for (const [tblKey, items] of Object.entries(parsedCarts || {})) {
              if (!Array.isArray(items) || items.length === 0) continue;
              const keyLower = tblKey.trim().toLowerCase();
              const reqLower = requestedNum.toLowerCase();

              let isExactMatch = false;
              if (matchedTableId && keyLower === matchedTableId.toLowerCase()) {
                isExactMatch = true;
              } else if (isNumericRequest) {
                const keyNumMatch = tblKey.match(/(\d+)$/);
                if (keyNumMatch && Number(keyNumMatch[1]) === requestedNumericVal) {
                  isExactMatch = true;
                }
              } else if (keyLower === reqLower || keyLower === `ban${reqLower}` || keyLower === `bàn ${reqLower}`) {
                isExactMatch = true;
              }

              if (isExactMatch) {
                cartItems = items;
                if (!matchedTableId) targetTblName = tblKey;
                break;
              }
            }
          }
        }
      } catch {}

      if (cartItems.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `🍽️ **${targetTblName}** hiện đang trống hoặc chưa có món nào lưu tạm trong giỏ hàng máy POS.`,
            source: 'rule',
          },
        ]);
      } else {
        const itemLines = cartItems
          .map(
            (c: any, idx: number) =>
              `${idx + 1}. **${c.quantity || 1}x ${c.name || c.productName}** (${Number(c.price || 0).toLocaleString('vi-VN')}đ)`
          )
          .join('\n');
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `🧾 **GIỎ HÀNG HIỆN TẠI CỦA ${targetTblName.toUpperCase()}:**\n\n${itemLines}`,
            source: 'rule',
          },
        ]);
      }
      return true;
    }

    // Lệnh 7: Điều hướng siêu tốc sang các màn hình chức năng khác
    // Bảo vệ (Fix BUG-96672): KHÔNG bao giờ kích hoạt điều hướng nếu câu lệnh mang ý định đặt/gọi/thêm/bớt món hoặc chỉ định số bàn cụ thể (vd: "đặt 3 trà sữa khoai môn vào bàn 3")
    const looksLikeOrderOrTableAction =
      /\b(đặt|gọi|thêm|lấy|cho|bớt|xóa|hủy|order|lên\s*đơn|tính\s*tiền|thanh\s*toán)\b/i.test(text) ||
      /\d+\s*(ly|cốc|món|phần|cái|trà|cà\s*phê|cafe|sữa|bánh|matcha|ô\s*long)/i.test(text) ||
      /\bbàn\s*\d+\b/i.test(text);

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
      for (const item of navPatterns) {
        if (item.regex.test(text) && (hasExplicitNavVerb || text.length < 22)) {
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
      // Đọc danh sách bàn, bàn đang mở và giỏ hàng hiện tại từ localStorage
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

      try {
        const activeTableId = typeof window !== 'undefined' ? localStorage.getItem('h2_pos_active_table_id') : null;
        const { rows: liveTables } = await fetchLiveTableData('DSBAN');
        if (liveTables.length > 0) {
          clientTables = liveTables
            .filter((t: any) => t['Trạng thái'] === 'Đang hoạt động' || !t['Trạng thái'])
            .map((t: any) => ({
              id: String(t.IDBAN || ''),
              name: String(t['Tên bàn'] || ''),
            }))
            .filter((t: any) => t.id && t.name);

          if (activeTableId && clientTables) {
            const foundTbl = clientTables.find((t) => t.id === activeTableId);
            if (foundTbl) activeTableName = foundTbl.name;
          }
        }
        if (!activeTableName && activeTableId) {
          activeTableName = activeTableId;
        }

        // Đọc giỏ hàng hiện tại nếu có lưu trong localStorage
        const cartsStr = typeof window !== 'undefined' ? localStorage.getItem('h2_pos_carts_v1') : null;
        if (cartsStr && activeTableId) {
          const parsedCarts = JSON.parse(cartsStr);
          if (parsedCarts && Array.isArray(parsedCarts[activeTableId])) {
            activeCart = parsedCarts[activeTableId];
          }
        } else if (activeTableId && typeof window !== 'undefined') {
          const singleCartStr = localStorage.getItem(`pos_cart_${activeTableId}`);
          if (singleCartStr) {
            const parsedSingle = JSON.parse(singleCartStr);
            if (Array.isArray(parsedSingle)) activeCart = parsedSingle;
          }
        }
      } catch {
        // Bỏ qua lỗi đọc localStorage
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
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        const hasActionableItems = Boolean(
          (data.items && data.items.length > 0) ||
          (data.action === 'select_table' && data.targetTable)
        );
        const assistantMsg: ChatMessage = {
          role: 'assistant',
          content: data.message || 'Đã xử lý yêu cầu của bạn.',
          source: data.source,
          action: data.action,
          targetTable: data.targetTable,
          items: data.items,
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
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Không thể kết nối đến máy chủ AI. Vui lòng kiểm tra lại đường truyền mạng.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  // Xác nhận duyệt đơn bằng tay & gửi Audit Log
  const handleApproveOrder = (index: number) => {
    const msg = messages[index];
    if (!msg || !msg.action) return;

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

    const payload = {
      action: msg.action,
      items: msg.items || [],
      targetTable: msg.targetTable,
    };

    if (pathname === '/pos') {
      window.dispatchEvent(new CustomEvent('h2_pos_ai_apply', { detail: payload }));
      toast.success(`Đã duyệt đơn và nạp vào ${msg.targetTable?.name || 'bàn'}!`);
    } else {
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

  // Xác nhận xóa sạch giỏ hàng POS (chỉ khi nhân viên chủ động bấm nút xác nhận)
  const handleConfirmClearCart = (index: number) => {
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
    if (pathname === '/pos') {
      window.dispatchEvent(new CustomEvent('h2_pos_ai_apply', { detail: { action: 'clear_cart' } }));
      toast.success('Đã dọn sạch giỏ hàng của bàn hiện tại.');
    } else {
      toast.error('Bạn đã rời khỏi màn hình POS (/pos), không thể xóa giỏ hàng.');
    }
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

  // 6. NHẬN DIỆN GIỌNG NÓI
  const startVoiceInput = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.error('Trình duyệt chưa hỗ trợ nhận diện giọng nói.');
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = 'vi-VN';
    recognition.interimResults = false;

    recognition.onstart = () => setIsRecording(true);
    recognition.onend = () => setIsRecording(false);
    recognition.onerror = () => setIsRecording(false);

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) {
        void handleSendMessage(transcript);
      }
    };

    recognition.start();
  };

  // 7. XỬ LÝ LINK ĐIỀU HƯỚNG TRONG TIN NHẮN (Ví dụ [Mở Bếp](/kitchen))
  const renderMessageContent = (content: string) => {
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = linkRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        parts.push(content.slice(lastIndex, match.index));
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
      parts.push(content.slice(lastIndex));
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
          className={`h2-chatbot-scope fixed z-50 flex flex-col bg-white shadow-2xl overflow-hidden ${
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

          {/* Header Chatbot */}
          <div
            onMouseDown={(e) => {
              if (e.button !== 0 || isMobile) return;
              handleWindowDragStart(e.clientX, e.clientY);
            }}
            onTouchStart={(e) => {
              if (isMobile) return;
              if (e.touches.length > 0) {
                handleWindowDragStart(e.touches[0].clientX, e.touches[0].clientY);
              }
            }}
            title={isMobile ? undefined : 'Nhấn giữ để kéo di chuyển cửa sổ chat khắp màn hình'}
            className={`flex flex-col border-b border-indigo-100 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 px-3.5 py-2.5 text-white select-none ${
              isMobile ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
            }`}
          >
            {/* Thanh grab handle mượt mà dành riêng cho Mobile Bottom Sheet */}
            {isMobile && (
              <div className="w-12 h-1 bg-white/40 rounded-full mx-auto mb-1.5 sm:hidden" />
            )}

            <div className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm shadow-inner">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-extrabold text-sm truncate">Trợ Lý AI H2 MilkTea</h3>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  </div>
                  {/* Huy hiệu nhận diện ngữ cảnh trang hiện tại (Mục #16) */}
                  <div className="flex items-center gap-1 text-[11px] text-indigo-100 font-medium truncate">
                    <span className="opacity-75">📍 Đang ở:</span>
                    <span className="font-bold underline decoration-indigo-300">{pageContext.name}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 ml-1">
                {/* Nút Tạo Hội Thoại Mới */}
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={handleStartNewChat}
                  className="flex h-7 items-center gap-1 px-2 rounded-lg bg-white/15 hover:bg-white/25 active:scale-95 text-white text-[11px] font-bold"
                  title="Tạo cuộc trò chuyện mới"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Mới</span>
                </button>

                {/* Nút Lịch sử các phiên chat */}
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={() => setShowHistoryPanel((prev) => !prev)}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg active:scale-95 text-white ${
                    showHistoryPanel ? 'bg-white/30 ring-1 ring-white' : 'bg-white/10 hover:bg-white/20'
                  }`}
                  title="Xem lịch sử các cuộc trò chuyện"
                >
                  <Clock className="h-3.5 w-3.5" />
                </button>

                {/* Nút Xóa lịch sử chat hiện tại */}
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={handleClearCurrentChat}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-rose-500/80 active:scale-95 text-white transition-colors"
                  title="Xóa lịch sử trò chuyện hiện tại"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>

                {/* Nút khôi phục vị trí mặc định (chỉ desktop) */}
                {!isMobile && windowPosition && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={() => {
                      setWindowPosition(null);
                      try {
                        localStorage.removeItem('h2_global_assistant_window_pos');
                      } catch {}
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-white"
                    title="Gắn lại cửa sổ về góc mặc định"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}

                {/* Nút Mở rộng / Thu nhỏ (Mục #2 - Chỉ desktop) */}
                {!isMobile && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={toggleMaximize}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-white"
                    title={isMaximized ? 'Thu nhỏ lại kích thước chuẩn' : 'Mở rộng khung chat tối đa'}
                  >
                    {isMaximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </button>
                )}

                {/* Nút Đóng */}
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={() => setIsOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-white"
                  title="Đóng trợ lý"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Ngăn kéo Lịch sử Hội thoại (History Drawer) */}
          {showHistoryPanel && (
            <div className="border-b border-indigo-100 bg-indigo-50/90 dark:bg-slate-900 p-3 max-h-52 overflow-y-auto space-y-1.5 animate-in fade-in">
              <div className="flex items-center justify-between text-xs font-bold text-indigo-900 dark:text-indigo-200 mb-1">
                <span>🕒 Lịch sử cuộc trò chuyện gần đây ({sessions.length}/10)</span>
                <button
                  type="button"
                  onClick={() => setShowHistoryPanel(false)}
                  className="text-[11px] text-indigo-600 hover:underline"
                >
                  Đóng
                </button>
              </div>
              {sessions.length === 0 ? (
                <div className="text-xs text-gray-500 py-2 text-center">
                  Chưa có cuộc trò chuyện nào được lưu.
                </div>
              ) : (
                sessions.map((sess) => (
                  <div
                    key={sess.id}
                    onClick={() => handleSelectSession(sess)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer transition-all ${
                      sess.id === currentSessionId
                        ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                        : 'bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-200 border-gray-200 hover:border-indigo-300'
                    }`}
                  >
                    <div className="truncate flex-1 pr-2">
                      <div className="truncate">{sess.title}</div>
                      <div
                        className={`text-[10px] ${
                          sess.id === currentSessionId ? 'text-indigo-100' : 'text-gray-400'
                        }`}
                      >
                        {sess.updatedAt} · {sess.messages.length} tin nhắn
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(e, sess.id)}
                      className={`p-1 rounded hover:bg-rose-500 hover:text-white transition-colors ${
                        sess.id === currentSessionId ? 'text-indigo-100' : 'text-gray-400'
                      }`}
                      title="Xóa phiên trò chuyện này"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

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
                      };
                    });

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

                  {/* Thẻ Duyệt Đơn Bằng Tay (Manual Approval Card) */}
                  {!isUser &&
                    ((msg.items && msg.items.length > 0) ||
                      (msg.action === 'select_table' && msg.targetTable)) && (
                      <div className="mt-2.5 w-full max-w-[96%] rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 shadow-md p-3 text-xs space-y-2.5">
                        {/* Tiêu đề thẻ & Bàn mục tiêu */}
                        <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-slate-800">
                          <div className="flex items-center gap-1.5 font-bold text-indigo-900 dark:text-indigo-200">
                            <Sparkles className="h-4 w-4 text-amber-500 animate-pulse" />
                            <span>Phiếu xem trước lệnh gọi món</span>
                          </div>
                          {msg.targetTable && (
                            <Badge className="bg-indigo-600 text-white text-[11px] font-bold px-2 py-0.5">
                              📍 {msg.targetTable.name}
                            </Badge>
                          )}
                        </div>

                        {/* Thông tin chi tiết món & Bộ chỉnh sửa trực tiếp (Interactive Options Editor) */}
                        {msg.items && msg.items.length > 0 ? (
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
                            Chuyển đến làm việc với bàn: <strong>{msg.targetTable?.name}</strong> (chưa có món)
                          </div>
                        )}

                        {/* Bảng So sánh thay đổi giỏ hàng (Visual Cart Diff) */}
                        {computedCartDiff.length > 0 && (
                          <div className="rounded-lg border border-indigo-100 dark:border-slate-700 bg-indigo-50/50 dark:bg-slate-800/90 p-2 space-y-1">
                            <div className="text-[10.5px] font-bold text-indigo-900 dark:text-indigo-200">
                              📊 So sánh thay đổi giỏ hàng (Diff):
                            </div>
                            {computedCartDiff.map((d, dIdx) => (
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
                                Đã duyệt & áp dụng vào {msg.targetTable?.name || 'bàn'}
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
                                Xác nhận duyệt thêm vào bàn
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
                disabled={isLoading}
                placeholder={
                  isRecording
                    ? 'Đang lắng nghe giọng nói của bạn...'
                    : `Hỏi bất kỳ điều gì về ${pageContext.name}...`
                }
                className="h2-chatbot-input flex-1 rounded-xl border border-gray-200 bg-gray-50/80 px-3.5 py-2.5 text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 select-text"
              />

              {/* Nút Giọng nói */}
              <Button
                type="button"
                size="sm"
                variant={isRecording ? 'destructive' : 'outline'}
                onClick={startVoiceInput}
                disabled={isLoading}
                className="h-9 w-9 p-0 rounded-xl shrink-0"
                title="Nhập bằng giọng nói"
              >
                <Mic className={`h-4 w-4 ${isRecording ? 'animate-pulse text-white' : 'text-gray-600'}`} />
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
        type="button"
        style={
          fabPosition
            ? {
                left: `${Math.max(10, Math.min(typeof window !== 'undefined' ? window.innerWidth - 60 : 300, fabPosition.x))}px`,
                top: `${Math.max(10, Math.min(typeof window !== 'undefined' ? window.innerHeight - 70 : 500, fabPosition.y))}px`,
                bottom: 'auto',
                right: 'auto',
              }
            : undefined
        }
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          handleFabStart(e.clientX, e.clientY, e.currentTarget);
        }}
        onTouchStart={(e) => {
          if (e.touches.length > 0) {
            handleFabStart(e.touches[0].clientX, e.touches[0].clientY, e.currentTarget);
          }
        }}
        onClick={() => {
          if (isDraggingFabRef.current) return;
          setIsOpen((prev) => !prev);
        }}
        className={`fixed z-40 flex h-12 w-12 sm:h-13 sm:w-13 items-center justify-center rounded-full bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/30 hover:scale-105 active:scale-95 transition-all select-none cursor-grab active:cursor-grabbing ${
          !fabPosition ? (isPOS ? 'bottom-[5.25rem] right-3 lg:bottom-5 lg:right-[calc(390px+1.25rem)]' : 'bottom-5 right-5') : ''
        }`}
        title="Nhấn giữ để kéo di chuyển nút Trợ lý AI khắp màn hình"
        aria-label="Trợ lý AI H2"
      >
        {isOpen ? (
          <X className="h-6 w-6" />
        ) : (
          <div className="relative">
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
