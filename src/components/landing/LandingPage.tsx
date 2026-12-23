'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  Layers,
  LogIn,
  Moon,
  Palette,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  UserPlus,
  Zap,
} from 'lucide-react';
import authUtils from '@/utils/authUtils';
import {
  THEMES_REGISTRY,
  THEME_IDS,
  type ThemeId,
} from '@/lib/themes/registry';
import {
  getAppearanceSettings,
  saveAppearanceSettings,
} from '@/lib/settings/appearanceSettings';
import { ThemeIcon, useActiveTheme } from '@/components/common/ThemeIcon';
import type { FeatureIconKey } from '@/lib/themes/iconPacks';

interface WorkflowStep {
  id: number;
  step: string;
  title: string;
  shortTitle: string;
  iconKey: FeatureIconKey;
  badge: string;
  summary: string;
  liveTitle: string;
  liveItems: string[];
  liveStatus: string;
}

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 0,
    step: '01',
    title: 'Đặt món QR & AI tại bàn',
    shortTitle: 'QR & AI Order',
    iconKey: 'pos',
    badge: 'HMAC Anti-Tamper',
    summary:
      'Khách quét mã QR tại bàn, nhờ Trợ lý AI tư vấn khẩu vị hoặc quay Gacha chọn món. Đơn hàng được ký token chống giả mạo và gửi thẳng về hệ thống.',
    liveTitle: 'Bàn 03 • Khách đặt qua QR',
    liveItems: [
      '2× Trà sữa Ô Long Rang (Size L, 50% đường, Ít đá)',
      '1× Matcha Latte Kem Cheese (+ Trân châu trắng)',
    ],
    liveStatus: 'Đã ký HMAC Token & gửi đồng bộ thời gian thực',
  },
  {
    id: 1,
    step: '02',
    title: 'Quầy POS & Đối soát VietQR',
    shortTitle: 'Quầy POS & OCC',
    iconKey: 'orders',
    badge: 'Khóa OCC & SePay',
    summary:
      'Thu ngân nhận thông báo tức thì trên mọi thiết bị không xung đột (OCC), chọn nhanh mệnh giá tiền mặt VNĐ hoặc tự động khớp lệnh chuyển khoản SePay VietQR.',
    liveTitle: 'POS Quầy Chính • Khóa OCC v4',
    liveItems: [
      'Tổng thanh toán: 129.000 ₫ (Đã bao gồm VAT)',
      'SePay VietQR Webhook: Khớp lệnh tự động #H2BAN03',
    ],
    liveStatus: 'Thanh toán ACID hoàn tất • Tự động giải phóng bàn',
  },
  {
    id: 2,
    step: '03',
    title: 'Điều phối Bếp KDS & In tem',
    shortTitle: 'Bếp KDS & In tem',
    iconKey: 'kitchen',
    badge: 'Gom món & ESC/POS',
    summary:
      'Màn hình KDS tự tách trạm Pha chế / Bếp bánh, gom món tổng hợp cố định vị trí chống trôi đơn, đồng thời đẩy lệnh in tem dán ly qua Cầu in LAN ESC/POS.',
    liveTitle: 'Trạm Pha Chế KDS • Gom món',
    liveItems: [
      'Trà sữa Ô Long Rang: 2/2 ly ✓ Đã pha chế xong',
      'Tem dán ly ESC/POS: Đã in 3/3 tem qua LAN Bridge',
    ],
    liveStatus: 'Sẵn sàng ra món tại quầy trong 02:15',
  },
  {
    id: 3,
    step: '04',
    title: 'Khấu trừ Kho BOM & Báo cáo BI',
    shortTitle: 'Kho BOM & COGS',
    iconKey: 'inventory',
    badge: '129 Định mức BOM',
    summary:
      'Ngay khi xuất hóa đơn, hệ thống tự động khấu trừ 129 định mức nguyên liệu theo cơ chế Non-blocking, cập nhật giá vốn COGS và biên lợi nhuận gộp tức thì.',
    liveTitle: 'Sổ Kho Nguyên Liệu • Auto BOM',
    liveItems: [
      '-300ml Cốt Ô Long · -50g Bột sữa · -80g Trân châu',
      'Giá vốn COGS: 38.400 ₫ · Biên lãi gộp: +70.2%',
    ],
    liveStatus: 'Đã đồng bộ Supabase & Báo cáo Doanh thu BI',
  },
];

const GACHA_POOL = [
  { name: 'Trà sữa Ô Long Rang Kem Cheese', price: '45.000 ₫', rarity: 'Cực phẩm' },
  { name: 'Trà sữa Khoai Môn Trân Châu Trắng', price: '42.000 ₫', rarity: 'Hiếm' },
  { name: 'Matcha Uji Latte Đậu Đỏ', price: '48.000 ₫', rarity: 'Cực phẩm' },
  { name: 'Trà Đào Cam Sả Ủ Lạnh', price: '38.000 ₫', rarity: 'Thường' },
  { name: 'Cà Phê Muối Kem Béo H2', price: '35.000 ₫', rarity: 'Hiếm' },
];

const AI_DEMO_PROMPT = 'Đặt 3 trà sữa khoai môn vào bàn 3';

export default function LandingPage() {
  const activeTheme = useActiveTheme();
  const [isDark, setIsDark] = useState(false);
  const [authStatus, setAuthStatus] = useState<'checking' | 'authed' | 'guest'>('checking');
  const [activeStep, setActiveStep] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  // Interactive demos
  const [typedLen, setTypedLen] = useState(0);
  const [gachaIndex, setGachaIndex] = useState(0);
  const [isSpinningGacha, setIsSpinningGacha] = useState(false);
  const [qrStep, setQrStep] = useState<'scan' | 'matched'>('scan');

  // Đồng bộ Dark Mode theo cài đặt bên trong app
  useEffect(() => {
    const syncColorMode = () => {
      const settings = getAppearanceSettings();
      const dark =
        settings.colorMode === 'dark' ||
        (settings.colorMode === 'system' &&
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      setIsDark(dark);
    };

    syncColorMode();
    window.addEventListener('h2_appearance_settings_updated', syncColorMode);
    window.addEventListener('storage', syncColorMode);
    return () => {
      window.removeEventListener('h2_appearance_settings_updated', syncColorMode);
      window.removeEventListener('storage', syncColorMode);
    };
  }, []);

  // Kiểm tra trạng thái đăng nhập: nếu đã đăng nhập -> tự đồng bộ cookie và vào thẳng /dashboard (không hiện Landing Page)
  useEffect(() => {
    try {
      const searchParams =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const allowPreview = searchParams?.get('preview') === '1';
      const authed = authUtils.isAuthenticated();

      if (authed && !allowPreview) {
        setAuthStatus('authed');
        window.location.replace('/dashboard');
        return;
      }

      setAuthStatus(authed ? 'authed' : 'guest');
    } catch {
      setAuthStatus('guest');
    }

    if (typeof document !== 'undefined') {
      document.documentElement.style.overflowY = '';
      document.body.style.overflow = '';
    }
  }, []);

  // Auto-cycle workflow steps
  useEffect(() => {
    if (!autoPlay || authStatus === 'authed') return;
    const id = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % WORKFLOW_STEPS.length);
    }, 3400);
    return () => clearInterval(id);
  }, [autoPlay, authStatus]);

  // Loop AI typing demo
  useEffect(() => {
    if (authStatus === 'authed') return;
    const id = setInterval(() => {
      setTypedLen((prev) => {
        if (prev >= AI_DEMO_PROMPT.length + 18) return 0;
        return prev + 1;
      });
    }, 85);
    return () => clearInterval(id);
  }, [authStatus]);

  // Loop SePay QR pulse
  useEffect(() => {
    if (authStatus === 'authed') return;
    const id = setInterval(() => {
      setQrStep((prev) => (prev === 'scan' ? 'matched' : 'scan'));
    }, 2800);
    return () => clearInterval(id);
  }, [authStatus]);

  const handleSelectTheme = (themeId: ThemeId) => {
    const current = getAppearanceSettings();
    const preset = THEMES_REGISTRY[themeId];
    saveAppearanceSettings({
      ...current,
      themeId,
      designConcept: preset.legacyConcept,
      themeColor: preset.legacyThemeColor,
      lastUpdated: new Date().toISOString(),
    });
  };

  const handleToggleDarkMode = () => {
    const current = getAppearanceSettings();
    const nextMode = isDark ? 'light' : 'dark';
    saveAppearanceSettings({
      ...current,
      colorMode: nextMode,
      lastUpdated: new Date().toISOString(),
    });
    setIsDark(nextMode === 'dark');
  };

  const handleSpinGacha = () => {
    if (isSpinningGacha) return;
    setIsSpinningGacha(true);
    let ticks = 0;
    const spinTimer = setInterval(() => {
      setGachaIndex((prev) => (prev + 1) % GACHA_POOL.length);
      ticks += 1;
      if (ticks >= 8) {
        clearInterval(spinTimer);
        setGachaIndex(Math.floor(Math.random() * GACHA_POOL.length));
        setIsSpinningGacha(false);
      }
    }, 90);
  };

  const palette = isDark ? activeTheme.dark : activeTheme.light;
  const currentStep = WORKFLOW_STEPS[activeStep];
  const typedText = AI_DEMO_PROMPT.slice(0, Math.min(typedLen, AI_DEMO_PROMPT.length));
  const aiResultReady = typedLen >= AI_DEMO_PROMPT.length + 3;
  const currentGacha = GACHA_POOL[gachaIndex];

  // Khi đang kiểm tra hoặc đang tự động chuyển thẳng vào webapp -> không flash nội dung Landing Page
  if (authStatus === 'checking' || (authStatus === 'authed' && typeof window !== 'undefined' && !window.location.search.includes('preview=1'))) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: palette.canvas, color: palette.ink }}
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div
            className={`w-12 h-12 flex items-center justify-center shadow-sm ${activeTheme.iconContainerClass}`}
            style={{
              backgroundColor: palette.primary,
              color: palette.primaryTextOnPrimary,
            }}
          >
            <ThemeIcon name="pos" className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold" style={{ color: palette.inkMuted }}>
            {authStatus === 'authed'
              ? 'Đang mở bảng điều khiển H2 MilkTea…'
              : 'Đang kiểm tra phiên đăng nhập…'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen overflow-x-clip transition-colors duration-200"
      style={{
        backgroundColor: palette.canvas,
        color: palette.ink,
      }}
    >
      <style jsx global>{`
        @keyframes h2PacketFlow {
          0% { stroke-dashoffset: 48; }
          100% { stroke-dashoffset: 0; }
        }
        @keyframes h2QrScanLine {
          0%, 100% { transform: translateY(4px); }
          50% { transform: translateY(68px); }
        }
        .h2-flow-line {
          stroke-dasharray: 8 8;
          animation: h2PacketFlow 1.4s linear infinite;
        }
        .h2-qr-scan-line {
          animation: h2QrScanLine 2.2s ease-in-out infinite;
        }
      `}</style>

      {/* ================================================================= */}
      {/* TOP STICKY NAVBAR (Tối ưu đa thiết bị: Mobile / Tablet / Desktop)  */}
      {/* ================================================================= */}
      <header
        className="sticky top-0 z-50 border-b backdrop-blur-md transition-colors duration-200"
        style={{
          backgroundColor: isDark ? 'rgba(20, 17, 15, 0.9)' : 'rgba(255, 255, 255, 0.92)',
          borderColor: palette.border,
        }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
            <span
              className={`w-9 h-9 flex items-center justify-center shadow-xs shrink-0 ${activeTheme.iconContainerClass}`}
              style={{
                backgroundColor: palette.primary,
                color: palette.primaryTextOnPrimary,
              }}
            >
              <ThemeIcon name="pos" className="w-5 h-5" />
            </span>
            <div className="leading-tight min-w-0">
              <span className="block font-extrabold text-sm sm:text-lg tracking-tight truncate">
                H2 MilkTea{' '}

              </span>
              <span
                className="hidden sm:block text-[10px] font-semibold uppercase tracking-wider truncate"
                style={{ color: palette.inkMuted }}
              >
                Ngoài kia bao nhiêu sự lựa chọn - Cám ơn bạn đã chọn H2MilkTea • {activeTheme.shortName}
              </span>
            </div>
          </Link>

          {/* Center Anchor Links (Desktop) */}
          <nav
            aria-label="Điều hướng trang chủ"
            className="hidden lg:flex items-center gap-6 text-sm font-semibold"
            style={{ color: palette.inkMuted }}
          >
            <a href="#overview" className="hover:opacity-100 opacity-85 transition-opacity">Tổng quan</a>
            <a href="#workflow" className="hover:opacity-100 opacity-85 transition-opacity">Luồng vận hành</a>
            <a href="#features" className="hover:opacity-100 opacity-85 transition-opacity">Tính năng động</a>
            <a href="#architecture" className="hover:opacity-100 opacity-85 transition-opacity">Kiến trúc</a>
          </nav>

          {/* Top-Right Controls: Dark Mode toggle + Auth Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleDarkMode}
              aria-label={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center transition-colors shrink-0"
              style={{
                backgroundColor: palette.card,
                borderColor: palette.border,
                color: palette.ink,
              }}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {authStatus === 'authed' ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 min-h-[40px] rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-opacity hover:opacity-95"
                style={{
                  backgroundColor: palette.primary,
                  color: palette.primaryTextOnPrimary,
                }}
              >
                <Store className="w-4 h-4 shrink-0" />
                <span>Vào App</span>
                <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 min-h-[40px] rounded-xl border text-xs sm:text-sm font-semibold transition-colors"
                  style={{
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                    color: palette.ink,
                  }}
                >
                  <LogIn className="w-4 h-4 shrink-0" style={{ color: palette.primary }} />
                  <span>Đăng nhập</span>
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 min-h-[40px] rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-opacity hover:opacity-95"
                  style={{
                    backgroundColor: palette.primary,
                    color: palette.primaryTextOnPrimary,
                  }}
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Đăng ký</span>
                  <span className="hidden sm:inline">Đăng ký tài khoản</span>
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Quick Anchor Strip */}
        <div
          className="lg:hidden border-t overflow-x-auto no-scrollbar"
          style={{ borderColor: palette.border }}
        >
          <div className="max-w-7xl mx-auto px-3 py-2 flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
            {[
              { href: '#overview', label: 'Tổng quan' },
              { href: '#workflow', label: 'Luồng 4 bước' },
              { href: '#features', label: 'Tính năng & Themes' },
              { href: '#architecture', label: 'Kiến trúc' },
            ].map((navItem) => (
              <a
                key={navItem.href}
                href={navItem.href}
                className="px-3 py-1 rounded-full border transition-colors"
                style={{
                  backgroundColor: palette.sidebarSoftBg,
                  borderColor: palette.border,
                  color: palette.primary,
                }}
              >
                {navItem.label}
              </a>
            ))}
          </div>
        </div>
      </header>

      {/* ================================================================= */}
      {/* SECTION 1: HERO SECTION + ANIMATED LIVE ORDER STAGE                */}
      {/* ================================================================= */}
      <section id="overview" className="relative pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-20 lg:pb-24">
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Hero Left Copy */}
            <div className="lg:col-span-6 space-y-5 sm:space-y-6">
              <div
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[11px] sm:text-xs font-bold uppercase tracking-wider max-w-full"
                style={{
                  backgroundColor: palette.sidebarSoftBg,
                  borderColor: palette.border,
                  color: palette.primary,
                }}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: palette.accent }}
                />
                <span className="truncate">H2 MilkTea POS/ERP • Theme {activeTheme.name}</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.15]">
                Vận hành Chuỗi Trà Sữa{' '}
                <span style={{ color: palette.primary }}>Thông minh &amp; Đồng bộ Thời gian thực</span>
              </h1>

              <p className="text-sm sm:text-base leading-relaxed max-w-xl" style={{ color: palette.inkMuted }}>
                Nền tảng POS/ERP khép kín từ{' '}
                <strong style={{ color: palette.ink }}>Đặt món QR tích hợp Trợ lý AI</strong>,{' '}
                <strong style={{ color: palette.ink }}>Thu ngân POS khóa OCC</strong>,{' '}
                <strong style={{ color: palette.ink }}>Điều phối Bếp KDS</strong> đến{' '}
                <strong style={{ color: palette.ink }}>Khấu trừ Kho BOM 129 định mức</strong> và đối soát{' '}
                <strong style={{ color: palette.ink }}>SePay VietQR</strong> tự động.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <Link
                  href={authStatus === 'authed' ? '/dashboard' : '/register'}
                  className="inline-flex items-center justify-center gap-2 px-6 min-h-[48px] font-bold text-sm sm:text-base shadow-sm transition-opacity hover:opacity-95"
                  style={{
                    backgroundColor: palette.primary,
                    color: palette.primaryTextOnPrimary,
                    borderRadius: activeTheme.radiusButton,
                  }}
                >
                  <span>{authStatus === 'authed' ? 'Mở Bảng điều khiển' : 'Đăng ký trải nghiệm ngay'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
                <a
                  href="#workflow"
                  className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] border font-semibold text-sm sm:text-base transition-colors"
                  style={{
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                    color: palette.ink,
                    borderRadius: activeTheme.radiusButton,
                  }}
                >
                  <span>Xem luồng hoạt động</span>
                </a>
              </div>

              {/* 4 Architecture Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-2">
                {[
                  { value: '15', label: 'Phân hệ ERP' },
                  { value: '53', label: 'Thực đơn Chuẩn' },
                  { value: '129', label: 'Định mức BOM' },
                  { value: '100%', label: 'Đồng bộ Cloud' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="px-3.5 py-3 border shadow-theme-card"
                    style={{
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                      borderRadius: activeTheme.radiusCard,
                    }}
                  >
                    <div className="text-lg sm:text-xl font-extrabold num-tabular" style={{ color: palette.primary }}>
                      {stat.value}
                    </div>
                    <div className="text-[11px] font-medium mt-0.5" style={{ color: palette.inkMuted }}>
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Hero Right: Animated Live Order Lifecycle Preview */}
            <div className="lg:col-span-6">
              <div
                className="border shadow-lg overflow-hidden"
                style={{
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                  borderRadius: activeTheme.radiusCard,
                }}
              >
                {/* Window Bar (Responsive wrap) */}
                <div
                  className="px-3.5 sm:px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
                  style={{
                    backgroundColor: palette.sidebarSoftBg,
                    borderColor: palette.border,
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80 shrink-0" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80 shrink-0" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 shrink-0" />
                    <span className="ml-1 text-xs font-bold truncate" style={{ color: palette.ink }}>
                      Mô phỏng Luồng Đơn Hàng
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAutoPlay((p) => !p)}
                    className="text-[11px] font-bold px-2.5 py-1 rounded-full border transition-colors shrink-0"
                    style={{
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                      color: palette.primary,
                    }}
                  >
                    {autoPlay ? '● Đang chạy tự động' : '▶ Tiếp tục chạy'}
                  </button>
                </div>

                {/* Step Selector Pills: 2 cột trên mobile, 4 cột trên sm+ */}
                <div className="px-3.5 sm:px-4 pt-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {WORKFLOW_STEPS.map((st, idx) => {
                    const active = idx === activeStep;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setAutoPlay(false);
                          setActiveStep(idx);
                        }}
                        className="px-2.5 py-2 text-left border transition-all min-h-[44px]"
                        style={{
                          borderRadius: activeTheme.radiusCard,
                          backgroundColor: active ? palette.sidebarActiveBg : palette.canvas,
                          borderColor: active ? palette.sidebarActiveBg : palette.border,
                          color: active ? palette.sidebarActiveText : palette.inkMuted,
                        }}
                      >
                        <div className="text-[10px] font-bold opacity-85">Bước {st.step}</div>
                        <div className="text-[11px] font-bold truncate">{st.shortTitle}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Animated Live Card Content */}
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 flex items-center justify-center shadow-xs shrink-0 ${activeTheme.iconContainerClass}`}
                        style={{
                          backgroundColor: palette.primary,
                          color: palette.primaryTextOnPrimary,
                        }}
                      >
                        <ThemeIcon name={currentStep.iconKey} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <span
                          className="text-[11px] font-bold uppercase tracking-wider block truncate"
                          style={{ color: palette.primary }}
                        >
                          {currentStep.badge}
                        </span>
                        <h3 className="text-sm sm:text-base font-extrabold truncate">{currentStep.liveTitle}</h3>
                      </div>
                    </div>
                    <span
                      className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg border shrink-0"
                      style={{
                        backgroundColor: palette.sidebarSoftBg,
                        borderColor: palette.border,
                        color: palette.accent,
                      }}
                    >
                      LIVE
                    </span>
                  </div>

                  {/* Animated Progress Strip */}
                  <div
                    className="w-full h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: palette.border }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${((activeStep + 1) / WORKFLOW_STEPS.length) * 100}%`,
                        backgroundColor: palette.primary,
                      }}
                    />
                  </div>

                  {/* Live Event Lines */}
                  <div className="space-y-2">
                    {currentStep.liveItems.map((line) => (
                      <div
                        key={line}
                        className="p-3 border flex items-start gap-2.5 text-xs sm:text-sm"
                        style={{
                          backgroundColor: palette.canvas,
                          borderColor: palette.border,
                          borderRadius: activeTheme.radiusCard,
                        }}
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: palette.accent }} />
                        <span className="leading-snug">{line}</span>
                      </div>
                    ))}
                  </div>

                  <div
                    className="px-3.5 py-2.5 border text-xs font-bold flex items-center gap-2"
                    style={{
                      backgroundColor: palette.sidebarSoftBg,
                      borderColor: palette.border,
                      color: palette.primary,
                      borderRadius: activeTheme.radiusCard,
                    }}
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>{currentStep.liveStatus}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 2: SƠ ĐỒ MINH HỌA ĐỘNG 4 LUỒNG HOẠT ĐỘNG CƠ BẢN           */}
      {/* ================================================================= */}
      <section
        id="workflow"
        className="py-12 sm:py-16 lg:py-20 border-y"
        style={{
          backgroundColor: palette.card,
          borderColor: palette.border,
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto text-center mb-10 sm:mb-12">
            <span
              className="inline-block px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider mb-3"
              style={{
                backgroundColor: palette.sidebarSoftBg,
                color: palette.primary,
              }}
            >
              Sơ đồ Luồng Vận Hành Khép Kín
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight">
              Từ ly trà khách đặt đến báo cáo lãi gộp trong{' '}
              <span style={{ color: palette.primary }}>4 bước tự động</span>
            </h2>
            <p className="text-sm sm:text-base mt-3" style={{ color: palette.inkMuted }}>
              Bấm vào từng trạm bên dưới để xem dữ liệu di chuyển xuyên suốt giữa Khách hàng, Quầy POS, Bếp KDS và Kho nguyên liệu.
            </p>
          </div>

          {/* Animated SVG Flow Connector (Desktop) */}
          <div className="hidden lg:block relative mb-6 px-12">
            <svg viewBox="0 0 1000 32" className="w-full h-8 overflow-visible" aria-hidden="true">
              <line x1="60" y1="16" x2="940" y2="16" stroke={palette.border} strokeWidth="4" strokeLinecap="round" />
              <line
                x1="60"
                y1="16"
                x2="940"
                y2="16"
                stroke={palette.primary}
                strokeWidth="4"
                strokeLinecap="round"
                className="h2-flow-line"
              />
              {[60, 353, 646, 940].map((cx, i) => (
                <g key={cx}>
                  <circle
                    cx={cx}
                    cy="16"
                    r={activeStep === i ? 11 : 8}
                    fill={activeStep === i ? palette.primary : palette.card}
                    stroke={palette.primary}
                    strokeWidth="3"
                  />
                </g>
              ))}
            </svg>
          </div>

          {/* 4 Workflow Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {WORKFLOW_STEPS.map((st, idx) => {
              const isSelected = activeStep === idx;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setAutoPlay(false);
                    setActiveStep(idx);
                  }}
                  className="text-left p-5 sm:p-6 border-2 transition-all flex flex-col justify-between gap-4 shadow-theme-card"
                  style={{
                    borderRadius: activeTheme.radiusCard,
                    backgroundColor: isSelected ? palette.sidebarSoftBg : palette.canvas,
                    borderColor: isSelected ? palette.primary : palette.border,
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span
                        className={`w-11 h-11 flex items-center justify-center shadow-xs ${activeTheme.iconContainerClass}`}
                        style={{
                          backgroundColor: isSelected ? palette.primary : palette.card,
                          color: isSelected ? palette.primaryTextOnPrimary : palette.primary,
                          border: `1px solid ${palette.border}`,
                        }}
                      >
                        <ThemeIcon name={st.iconKey} className="w-5 h-5" />
                      </span>
                      <span
                        className="text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full num-tabular border"
                        style={{
                          backgroundColor: palette.card,
                          borderColor: palette.border,
                          color: palette.inkMuted,
                        }}
                      >
                        Bước {st.step}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold mb-2">{st.title}</h3>
                    <p className="text-xs sm:text-sm leading-relaxed" style={{ color: palette.inkMuted }}>
                      {st.summary}
                    </p>
                  </div>
                  <div
                    className="pt-3 border-t flex items-center justify-between text-xs font-bold"
                    style={{ borderColor: palette.border, color: palette.primary }}
                  >
                    <span>{st.badge}</span>
                    <span>{isSelected ? 'Đang mô phỏng ●' : 'Xem bước →'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 3: TÍNH NĂNG NỔI BẬT + ĐỔI 3 THEMES TRỰC TIẾP             */}
      {/* ================================================================= */}
      <section id="features" className="py-12 sm:py-16 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto text-center mb-10 sm:mb-12">
            <span
              className="inline-block px-3.5 py-1 rounded-full border text-xs font-bold uppercase tracking-wider mb-3"
              style={{
                backgroundColor: palette.sidebarSoftBg,
                borderColor: palette.border,
                color: palette.primary,
              }}
            >
              Trải Nghiệm Tương Tác Trực Tiếp
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight">
              Các tính năng nổi bật <span style={{ color: palette.primary }}>hoạt động thực tế</span>
            </h2>
            <p className="text-sm sm:text-base mt-3" style={{ color: palette.inkMuted }}>
              Bấm tương tác trực tiếp ngay bên dưới — đặc biệt khi đổi <strong>Themes</strong>, toàn bộ Landing Page và giao diện bên trong ứng dụng sẽ đồng bộ tức thì.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
            {/* Feature 1: Trợ lý AI Gọi Món & Hỗ Trợ 2 Tầng */}
            <div
              className="p-5 sm:p-6 border flex flex-col justify-between gap-5 shadow-theme-card"
              style={{
                backgroundColor: palette.card,
                borderColor: palette.border,
                borderRadius: activeTheme.radiusCard,
              }}
            >
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span
                    className={`p-2 border shrink-0 ${activeTheme.iconContainerClass}`}
                    style={{
                      backgroundColor: palette.sidebarSoftBg,
                      borderColor: palette.border,
                      color: palette.primary,
                    }}
                  >
                    <Bot className="w-5 h-5" />
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold">
                    Trợ lý AI H2 — Đặt món &amp; Hỗ trợ 2 tầng
                  </h3>
                </div>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: palette.inkMuted }}>
                  Tự động nhận diện số lượng, 53 công thức món và số bàn mục tiêu trong chưa đầy 1 giây; đồng thời hướng dẫn sửa lỗi 1-Click cho nhân viên mới.
                </p>
              </div>

              <div
                className="p-4 border space-y-3"
                style={{
                  backgroundColor: palette.canvas,
                  borderColor: palette.border,
                  borderRadius: activeTheme.radiusCard,
                }}
              >
                <div className="flex items-center justify-between text-[11px]" style={{ color: palette.inkMuted }}>
                  <span>Khung nhập lệnh AI</span>
                  <span className="font-bold" style={{ color: palette.accent }}>● Rule Engine + Gemini</span>
                </div>
                <div
                  className="px-3.5 py-2.5 rounded-lg border text-sm font-semibold min-h-[42px] flex items-center"
                  style={{
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                    color: palette.primary,
                  }}
                >
                  <span>{typedText}</span>
                  <span
                    className="inline-block w-0.5 h-4 ml-1 animate-pulse"
                    style={{ backgroundColor: palette.primary }}
                  />
                </div>
                <div
                  className="p-3 rounded-xl border transition-opacity duration-300"
                  style={{
                    backgroundColor: palette.sidebarSoftBg,
                    borderColor: palette.border,
                    opacity: aiResultReady ? 1 : 0.55,
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-bold mb-1" style={{ color: palette.primary }}>
                    <span>Phiếu xem trước lệnh gọi món</span>
                    <span>Bàn 03</span>
                  </div>
                  <div className="text-xs" style={{ color: palette.ink }}>
                    ✓ Đã nhận diện: <strong>3× Trà sữa khoai môn</strong> · Size M · 100% đường
                  </div>
                </div>
              </div>
            </div>

            {/* Feature 2: Vòng Quay Gacha Đồ Uống */}
            <div
              className="p-5 sm:p-6 border flex flex-col justify-between gap-5 shadow-theme-card"
              style={{
                backgroundColor: palette.card,
                borderColor: palette.border,
                borderRadius: activeTheme.radiusCard,
              }}
            >
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span
                    className={`p-2 border shrink-0 ${activeTheme.iconContainerClass}`}
                    style={{
                      backgroundColor: palette.sidebarSoftBg,
                      borderColor: palette.border,
                      color: palette.primary,
                    }}
                  >
                    <Sparkles className="w-5 h-5" />
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold">
                    Vòng Quay Gacha Đồ Uống cho khách QR
                  </h3>
                </div>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: palette.inkMuted }}>
                  Giải quyết nỗi băn khoăn “hôm nay uống gì?” tại bàn với cơ chế mở hòm đồ uống ngẫu nhiên theo 4 cấp độ hiếm đầy thú vị.
                </p>
              </div>

              <div
                className="p-4 border flex flex-col sm:flex-row items-center justify-between gap-4"
                style={{
                  backgroundColor: palette.canvas,
                  borderColor: palette.border,
                  borderRadius: activeTheme.radiusCard,
                }}
              >
                <div className="space-y-1.5 text-center sm:text-left min-w-0">
                  <span
                    className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border"
                    style={{
                      backgroundColor: palette.sidebarSoftBg,
                      borderColor: palette.border,
                      color: palette.primary,
                    }}
                  >
                    Độ hiếm: {currentGacha.rarity}
                  </span>
                  <div className="text-sm sm:text-base font-extrabold">{currentGacha.name}</div>
                  <div className="text-sm font-bold num-tabular" style={{ color: palette.accent }}>
                    {currentGacha.price}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSpinGacha}
                  disabled={isSpinningGacha}
                  className="w-full sm:w-auto px-4 min-h-[44px] font-bold text-xs sm:text-sm shadow-xs transition-opacity hover:opacity-95 shrink-0 disabled:opacity-60"
                  style={{
                    backgroundColor: palette.primary,
                    color: palette.primaryTextOnPrimary,
                    borderRadius: activeTheme.radiusButton,
                  }}
                >
                  {isSpinningGacha ? 'Đang quay…' : 'Quay thử ngay ✨'}
                </button>
              </div>
            </div>

            {/* Feature 3: Đổi trực tiếp 3 Themes toàn hệ thống (đồng bộ 100% với app!) */}
            <div
              className="p-5 sm:p-6 border flex flex-col justify-between gap-5 shadow-theme-card"
              style={{
                backgroundColor: palette.card,
                borderColor: palette.border,
                borderRadius: activeTheme.radiusCard,
              }}
            >
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span
                    className={`p-2 border shrink-0 ${activeTheme.iconContainerClass}`}
                    style={{
                      backgroundColor: palette.sidebarSoftBg,
                      borderColor: palette.border,
                      color: palette.primary,
                    }}
                  >
                    <Palette className="w-5 h-5" />
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold">
                    Bộ 3 Themes Đồng Bộ Toàn Hệ Thống
                  </h3>
                </div>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: palette.inkMuted }}>
                  Bấm thử bên dưới để đổi thật bảng màu chuẩn tương phản WCAG, hình khối bề mặt và bộ icon chức năng — tự động lưu đồng bộ cho cả bên trong ứng dụng.
                </p>
              </div>

              <div
                className="p-4 border-2 space-y-3 transition-colors duration-200"
                style={{
                  backgroundColor: palette.canvas,
                  borderColor: palette.primary,
                  borderRadius: activeTheme.radiusCard,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold">
                    Đang dùng: {activeTheme.name}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {THEME_IDS.map((id) => {
                      const def = THEMES_REGISTRY[id];
                      const selected = activeTheme.id === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleSelectTheme(id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors"
                          style={
                            selected
                              ? {
                                backgroundColor: palette.primary,
                                color: palette.primaryTextOnPrimary,
                                borderColor: palette.primary,
                              }
                              : {
                                backgroundColor: palette.card,
                                color: palette.ink,
                                borderColor: palette.border,
                              }
                          }
                        >
                          {selected && <Check className="w-3 h-3" />}
                          <span>{def.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Responsive KPI Grid: 1 cột trên mobile rất nhỏ, 3 cột trên sm+ */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs num-tabular">
                  <div
                    className="p-2.5 border"
                    style={{
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                      borderRadius: activeTheme.radiusCard,
                    }}
                  >
                    <div className="text-[10px]" style={{ color: palette.inkMuted }}>Doanh thu ca</div>
                    <div className="font-extrabold">4.850.000 ₫</div>
                  </div>
                  <div
                    className="p-2.5 border"
                    style={{
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                      borderRadius: activeTheme.radiusCard,
                    }}
                  >
                    <div className="text-[10px]" style={{ color: palette.inkMuted }}>Đơn đã xong</div>
                    <div className="font-extrabold">68 đơn</div>
                  </div>
                  <div
                    className="p-2.5 border"
                    style={{
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                      borderRadius: activeTheme.radiusCard,
                    }}
                  >
                    <div className="text-[10px]" style={{ color: palette.inkMuted }}>Lãi gộp BOM</div>
                    <div className="font-extrabold" style={{ color: palette.accent }}>+68.4%</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Feature 4: Đối soát SePay VietQR & In nhiệt ESC/POS */}
            <div
              className="p-5 sm:p-6 border flex flex-col justify-between gap-5 shadow-theme-card"
              style={{
                backgroundColor: palette.card,
                borderColor: palette.border,
                borderRadius: activeTheme.radiusCard,
              }}
            >
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span
                    className={`p-2 border shrink-0 ${activeTheme.iconContainerClass}`}
                    style={{
                      backgroundColor: palette.sidebarSoftBg,
                      borderColor: palette.border,
                      color: palette.primary,
                    }}
                  >
                    <Printer className="w-5 h-5" />
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold">
                    Đối soát SePay VietQR &amp; Cầu In Nhiệt LAN
                  </h3>
                </div>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: palette.inkMuted }}>
                  Tự động tạo mã VietQR động kèm cú pháp bàn, lắng nghe Webhook ngân hàng báo khớp tiền tức thì và đẩy lệnh in bill/tem không cần chọn máy in thủ công.
                </p>
              </div>

              <div
                className="p-4 border flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left"
                style={{
                  backgroundColor: palette.canvas,
                  borderColor: palette.border,
                  borderRadius: activeTheme.radiusCard,
                }}
              >
                <div className="relative w-20 h-20 rounded-xl bg-white p-2 flex items-center justify-center shrink-0 overflow-hidden border border-black/10">
                  <QrCode className="w-14 h-14 text-slate-900" />
                  {qrStep === 'scan' && (
                    <span
                      className="h2-qr-scan-line absolute left-1 right-1 top-0 h-0.5"
                      style={{ backgroundColor: palette.primary }}
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-xs font-mono" style={{ color: palette.inkMuted }}>
                    Nội dung CK: H2 BAN03
                  </div>
                  <div className="text-base font-extrabold num-tabular">84.000 ₫</div>
                  {qrStep === 'matched' ? (
                    <div
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold"
                      style={{
                        backgroundColor: palette.sidebarSoftBg,
                        borderColor: palette.border,
                        color: palette.accent,
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Đã khớp SePay Webhook &amp; In bill!</span>
                    </div>
                  ) : (
                    <div
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold"
                      style={{
                        backgroundColor: palette.card,
                        borderColor: palette.border,
                        color: palette.primary,
                      }}
                    >
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>Đang chờ khách quét mã VietQR…</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 4: KIẾN TRÚC & CTA CUỐI TRANG                             */}
      {/* ================================================================= */}
      <section
        id="architecture"
        className="py-12 sm:py-16 border-t"
        style={{
          backgroundColor: palette.card,
          borderColor: palette.border,
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 mb-10 sm:mb-12">
            {[
              {
                icon: ShieldCheck,
                title: 'Giao dịch ACID & Khóa OCC',
                desc: 'Đảm bảo nhất quán tồn kho và chống ghi đè giỏ hàng khi nhiều thu ngân thao tác cùng lúc.',
              },
              {
                icon: Layers,
                title: 'Phân quyền RBAC & Audit Log',
                desc: 'Phân tách rõ Quản lý, Thu ngân, Bếp KDS kèm khóa bảo vệ dữ liệu PIN và sao lưu Snapshot 1-Click.',
              },
              {
                icon: BarChart3,
                title: 'Báo cáo BI & Định mức BOM',
                desc: 'Theo dõi doanh thu, giá vốn COGS và lợi nhuận gộp từng ly trà sữa theo thời gian thực.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="p-5 border shadow-theme-card"
                  style={{
                    backgroundColor: palette.canvas,
                    borderColor: palette.border,
                    borderRadius: activeTheme.radiusCard,
                  }}
                >
                  <Icon className="w-6 h-6 mb-3" style={{ color: palette.primary }} />
                  <h3 className="font-bold text-base mb-1.5">{item.title}</h3>
                  <p className="text-xs sm:text-sm leading-relaxed" style={{ color: palette.inkMuted }}>
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <div
            className="p-6 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 shadow-md"
            style={{
              backgroundColor: palette.sidebarActiveBg,
              color: palette.sidebarActiveText,
              borderRadius: activeTheme.radiusCard,
            }}
          >
            <div className="text-center md:text-left">
              <h2 className="text-xl sm:text-3xl font-extrabold">
                Sẵn sàng trải nghiệm H2 MilkTea &amp; Roastery?
              </h2>
              <p className="text-xs sm:text-sm opacity-90 mt-1.5">
                Tạo tài khoản mới trong 30 giây hoặc đăng nhập trực tiếp vào hệ thống quản trị.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full md:w-auto shrink-0">
              <Link
                href="/register"
                className="px-5 min-h-[46px] inline-flex items-center justify-center font-extrabold text-sm shadow-xs transition-opacity hover:opacity-95"
                style={{
                  backgroundColor: '#FFFFFF',
                  color: palette.sidebarActiveBg,
                  borderRadius: activeTheme.radiusButton,
                }}
              >
                Đăng ký tài khoản
              </Link>
              <Link
                href="/login"
                className="px-5 min-h-[46px] inline-flex items-center justify-center font-bold text-sm border border-white/40 hover:bg-white/10 transition-colors"
                style={{
                  color: palette.sidebarActiveText,
                  borderRadius: activeTheme.radiusButton,
                }}
              >
                Đăng nhập ngay →
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer
        className="py-6 border-t text-center text-xs"
        style={{
          backgroundColor: palette.canvas,
          borderColor: palette.border,
          color: palette.inkMuted,
        }}
      >
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© 2026 H2 MilkTea &amp; Roastery — Hệ thống Quản trị Chuỗi F&amp;B &amp; POS/ERP</span>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link href="/privacy" className="underline hover:opacity-80 font-semibold">
              Chính sách bảo mật
            </Link>
            <span>·</span>
            <span>Hỗ trợ kỹ thuật: 0985561909 · Trần Văn Tiến / Trần Văn Hà</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
