'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ChefHat,
  Coffee,
  CreditCard,
  Layers,
  LogIn,
  Package,
  Palette,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  UserPlus,
  Zap,
} from 'lucide-react';
import authUtils from '@/utils/authUtils';

const WORKFLOW_STEPS = [
  {
    id: 0,
    step: '01',
    title: 'Đặt món QR & AI tại bàn',
    shortTitle: 'QR & AI Order',
    icon: QrCode,
    accent: '#D97706',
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
    icon: CreditCard,
    accent: '#9A3412',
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
    shortTitle: 'Bếp KDS & LAN Print',
    icon: ChefHat,
    accent: '#B45309',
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
    icon: Package,
    accent: '#15803D',
    badge: '129 Định mức BOM',
    summary:
      'Ngay khi xuất hóa đơn, hệ thống tự động khấu trừ 129 định mức nguyên liệu theo cơ chế Non-blocking, cập nhật giá vốn COGS và biên lợi nhuận gộp tức thì.',
    liveTitle: 'Sổ Kho Nguyên Liệu • Auto BOM',
    liveItems: [
      '-300ml Cốt Ô Long · -50g Bột sữa · -80g Trân châu',
      'Giá vốn COGS: 38.400 ₫ · Biên lãi gộp: +70.2%',
    ],
    liveStatus: 'Đã đồng bộ TiDB Cloud & Báo cáo Doanh thu BI',
  },
];

const GACHA_POOL = [
  { name: 'Trà sữa Ô Long Rang Kem Cheese', price: '45.000 ₫', rarity: 'Cực phẩm', color: 'text-amber-300 border-amber-400/50 bg-amber-500/15' },
  { name: 'Trà sữa Khoai Môn Trân Châu Trắng', price: '42.000 ₫', rarity: 'Hiếm', color: 'text-purple-300 border-purple-400/50 bg-purple-500/15' },
  { name: 'Matcha Uji Latte Đậu Đỏ', price: '48.000 ₫', rarity: 'Cực phẩm', color: 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15' },
  { name: 'Trà Đào Cam Sả Ủ Lạnh', price: '38.000 ₫', rarity: 'Thường', color: 'text-orange-300 border-orange-400/50 bg-orange-500/15' },
  { name: 'Cà Phê Muối Kem Béo H2', price: '35.000 ₫', rarity: 'Hiếm', color: 'text-amber-200 border-amber-300/40 bg-amber-900/30' },
];

const AI_DEMO_PROMPT = 'Đặt 3 trà sữa khoai môn vào bàn 3';

export default function LandingPage() {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  // Interactive Feature 1: AI Typing animation
  const [typedLen, setTypedLen] = useState(0);
  // Interactive Feature 2: Mini Gacha
  const [gachaIndex, setGachaIndex] = useState(0);
  const [isSpinningGacha, setIsSpinningGacha] = useState(false);
  // Interactive Feature 3: Mini Concept A / B switcher
  const [previewConcept, setPreviewConcept] = useState<'tea' | 'slate'>('tea');
  // Interactive Feature 4: SePay VietQR simulation pulse
  const [qrStep, setQrStep] = useState<'scan' | 'matched'>('scan');

  useEffect(() => {
    try {
      const authed = authUtils.isAuthenticated();
      setIsLoggedIn(authed);
      if (authed) {
        router.replace('/dashboard');
        return;
      }
    } catch {
      setIsLoggedIn(false);
    }
    // Đảm bảo không bị kẹt khóa cuộn nếu vừa chuyển trang từ modal/dashboard
    if (typeof document !== 'undefined') {
      document.documentElement.style.overflowY = '';
      document.body.style.overflow = '';
    }
  }, [router]);

  // Auto-cycle workflow diagram steps
  useEffect(() => {
    if (!autoPlay) return;
    const id = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % WORKFLOW_STEPS.length);
    }, 3200);
    return () => clearInterval(id);
  }, [autoPlay]);

  // Loop AI typing demo
  useEffect(() => {
    const id = setInterval(() => {
      setTypedLen((prev) => {
        if (prev >= AI_DEMO_PROMPT.length + 18) return 0;
        return prev + 1;
      });
    }, 85);
    return () => clearInterval(id);
  }, []);

  // Loop SePay QR scan -> matched
  useEffect(() => {
    const id = setInterval(() => {
      setQrStep((prev) => (prev === 'scan' ? 'matched' : 'scan'));
    }, 2800);
    return () => clearInterval(id);
  }, []);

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

  const currentStep = WORKFLOW_STEPS[activeStep];
  const CurrentStepIcon = currentStep.icon;
  const typedText = AI_DEMO_PROMPT.slice(0, Math.min(typedLen, AI_DEMO_PROMPT.length));
  const aiResultReady = typedLen >= AI_DEMO_PROMPT.length + 3;
  const currentGacha = GACHA_POOL[gachaIndex];

  return (
    <div className="min-h-screen bg-[#1C1613] text-[#FAF7F2] selection:bg-[#9A3412] selection:text-white overflow-x-clip">
      <style jsx global>{`
        @keyframes h2PacketFlow {
          0% { stroke-dashoffset: 48; }
          100% { stroke-dashoffset: 0; }
        }
        @keyframes h2QrScanLine {
          0%, 100% { transform: translateY(4px); }
          50% { transform: translateY(72px); }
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
      {/* TOP STICKY NAVBAR (Đăng nhập & Đăng ký ở góc trên bên phải)        */}
      {/* ================================================================= */}
      <header className="sticky top-0 z-50 border-b border-[#342924] bg-[#1C1613]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="w-9 h-9 rounded-xl bg-[#9A3412] border border-amber-500/30 flex items-center justify-center text-[#FAF7F2] shadow-sm">
              <Coffee className="w-5 h-5" />
            </span>
            <div className="leading-tight">
              <span className="font-extrabold text-base sm:text-lg tracking-tight text-[#FAF7F2]">
                H2 MilkTea <span className="text-[#D97706]">&amp; Roastery</span>
              </span>
              <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Enterprise POS &amp; ERP Platform
              </span>
            </div>
          </Link>

          {/* Center Anchor Links */}
          <nav aria-label="Điều hướng trang chủ" className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-300">
            <a href="#overview" className="hover:text-amber-300 transition-colors">Tổng quan</a>
            <a href="#workflow" className="hover:text-amber-300 transition-colors">Luồng vận hành</a>
            <a href="#features" className="hover:text-amber-300 transition-colors">Tính năng động</a>
            <a href="#architecture" className="hover:text-amber-300 transition-colors">Kiến trúc</a>
          </nav>

          {/* Top-Right Auth Buttons */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {isLoggedIn ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs sm:text-sm font-bold shadow-md transition-colors"
              >
                <Store className="w-4 h-4" />
                <span>Vào Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl border border-[#4A3B34] bg-[#251D1A] hover:bg-[#322723] text-[#FAF7F2] text-xs sm:text-sm font-semibold transition-colors"
                >
                  <LogIn className="w-4 h-4 text-amber-400" />
                  <span>Đăng nhập</span>
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs sm:text-sm font-bold shadow-md transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Đăng ký tài khoản</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ================================================================= */}
      {/* SECTION 1: HERO SECTION + ANIMATED LIVE ORDER STAGE                */}
      {/* ================================================================= */}
      <section id="overview" className="relative pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div
          className="absolute inset-0 pointer-events-none opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 18% 22%, rgba(154, 52, 18, 0.45), transparent 46%), radial-gradient(circle at 82% 72%, rgba(21, 128, 61, 0.25), transparent 46%)',
          }}
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Hero Left Copy */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#2A211D] border border-[#3E312B] text-amber-300 text-xs font-semibold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Specialty Tea Roastery &amp; Enterprise POS/ERP • v2.4
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.14] text-[#FAF7F2]">
                Vận hành Chuỗi Trà Sữa <span className="text-[#D97706]">Thông minh &amp; Đồng bộ Thời gian thực</span>
              </h1>

              <p className="text-sm sm:text-base text-stone-300 leading-relaxed max-w-xl">
                Nền tảng POS/ERP khép kín từ <strong className="text-white">Đặt món QR tích hợp Trợ lý AI</strong>,{' '}
                <strong className="text-white">Thu ngân POS khóa OCC</strong>,{' '}
                <strong className="text-white">Điều phối Bếp KDS</strong> đến{' '}
                <strong className="text-white">Khấu trừ Kho BOM 129 định mức</strong> và đối soát <strong className="text-white">SePay VietQR</strong> tự động.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={isLoggedIn ? '/dashboard' : '/register'}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] text-white font-bold text-sm sm:text-base shadow-lg transition-colors"
                >
                  <span>{isLoggedIn ? 'Mở Bảng điều khiển' : 'Đăng ký trải nghiệm ngay'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <a
                  href="#workflow"
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-[#251D1A] hover:bg-[#332824] border border-[#42352E] text-stone-100 font-semibold text-sm sm:text-base transition-colors"
                >
                  <span>Xem luồng hoạt động</span>
                </a>
              </div>

              {/* 4 Architecture Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                {[
                  { value: '15', label: 'Phân hệ ERP' },
                  { value: '53', label: 'Thực đơn Chuẩn' },
                  { value: '129', label: 'Định mức BOM' },
                  { value: '100%', label: 'ACID TiDB Sync' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="px-3.5 py-3 rounded-xl bg-[#241C19] border border-[#3A2E29]"
                  >
                    <div className="text-xl font-extrabold text-amber-400 num-tabular">{stat.value}</div>
                    <div className="text-[11px] text-stone-300 font-medium mt-0.5">{stat.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Hero Right: Animated Live Order Lifecycle Preview */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-[#241C19] border border-[#3E312B] shadow-2xl overflow-hidden">
                {/* Window Bar */}
                <div className="px-4 py-3 bg-[#1F1815] border-b border-[#342924] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                    <span className="ml-2 text-xs font-semibold text-stone-300">
                      Mô phỏng Luồng Đơn Hàng Thời Gian Thực
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAutoPlay((p) => !p)}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#2E241F] border border-[#44362F] text-amber-300 hover:bg-[#3A2E29] transition-colors"
                  >
                    {autoPlay ? '● Đang chạy tự động' : '▶ Tiếp tục chạy'}
                  </button>
                </div>

                {/* Step Selector Pills */}
                <div className="px-4 pt-4 grid grid-cols-4 gap-1.5">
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
                        className={`px-2 py-2 rounded-xl text-left border transition-all ${
                          active
                            ? 'bg-[#9A3412] border-amber-500/50 text-white shadow-sm'
                            : 'bg-[#1D1613] border-[#342924] text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        <div className="text-[10px] font-bold opacity-80">Bước {st.step}</div>
                        <div className="text-[11px] font-bold truncate">{st.shortTitle}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Animated Live Card Content */}
                <div className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-white shadow-md shrink-0 transition-colors duration-300"
                        style={{ backgroundColor: currentStep.accent }}
                      >
                        <CurrentStepIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                          {currentStep.badge}
                        </span>
                        <h3 className="text-base font-extrabold text-white">{currentStep.liveTitle}</h3>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-[#1C1613] border border-[#3A2E29] text-emerald-400">
                      LIVE
                    </span>
                  </div>

                  {/* Animated Progress Strip */}
                  <div className="w-full h-1.5 rounded-full bg-[#181210] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#9A3412] via-[#D97706] to-[#15803D] transition-all duration-500"
                      style={{ width: `${((activeStep + 1) / WORKFLOW_STEPS.length) * 100}%` }}
                    />
                  </div>

                  {/* Live Event Lines */}
                  <div className="space-y-2.5">
                    {currentStep.liveItems.map((line) => (
                      <div
                        key={line}
                        className="p-3 rounded-xl bg-[#1A1412] border border-[#342924] flex items-center gap-2.5 text-xs sm:text-sm text-stone-200"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{line}</span>
                      </div>
                    ))}
                  </div>

                  <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/50 border border-emerald-800/60 text-emerald-300 text-xs font-semibold flex items-center gap-2">
                    <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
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
      <section id="workflow" className="py-16 lg:py-20 bg-[#FAF7F2] text-[#1C1613] border-y border-[#E7E0D6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto text-center mb-12">
            <span className="inline-block px-3.5 py-1 rounded-full bg-[#9A3412]/10 text-[#9A3412] text-xs font-bold uppercase tracking-wider mb-3">
              Sơ đồ Luồng Vận Hành Khép Kín
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1C1613]">
              Từ ly trà khách đặt đến báo cáo lãi gộp trong <span className="text-[#9A3412]">4 bước tự động</span>
            </h2>
            <p className="text-sm sm:text-base text-stone-600 mt-3">
              Bấm vào từng trạm bên dưới để xem dữ liệu di chuyển xuyên suốt giữa Khách hàng, Quầy POS, Bếp KDS và Kho nguyên liệu.
            </p>
          </div>

          {/* Animated SVG Flow Connector (Desktop) */}
          <div className="hidden lg:block relative mb-6 px-12">
            <svg viewBox="0 0 1000 32" className="w-full h-8 overflow-visible" aria-hidden="true">
              <line x1="60" y1="16" x2="940" y2="16" stroke="#E7E0D6" strokeWidth="4" strokeLinecap="round" />
              <line
                x1="60"
                y1="16"
                x2="940"
                y2="16"
                stroke="#9A3412"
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
                    fill={activeStep === i ? '#9A3412' : '#FFFFFF'}
                    stroke="#9A3412"
                    strokeWidth="3"
                  />
                </g>
              ))}
            </svg>
          </div>

          {/* 4 Workflow Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {WORKFLOW_STEPS.map((st, idx) => {
              const IconComp = st.icon;
              const isSelected = activeStep === idx;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setAutoPlay(false);
                    setActiveStep(idx);
                  }}
                  className={`text-left p-6 rounded-2xl border-2 transition-all flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'bg-white border-[#9A3412] shadow-lg'
                      : 'bg-white/80 border-[#E7E0D6] hover:border-[#9A3412]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-white shadow-xs"
                        style={{ backgroundColor: st.accent }}
                      >
                        <IconComp className="w-5 h-5" />
                      </span>
                      <span className="text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 num-tabular">
                        Bước {st.step}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#1C1613] mb-2">{st.title}</h3>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">{st.summary}</p>
                  </div>
                  <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-[#9A3412]">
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
      {/* SECTION 3: ANIMATION TRÌNH DIỄN CÁC TÍNH NĂNG THÚ VỊ              */}
      {/* ================================================================= */}
      <section id="features" className="py-16 lg:py-24 bg-[#1C1613] text-[#FAF7F2]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto text-center mb-12">
            <span className="inline-block px-3.5 py-1 rounded-full bg-[#2A211D] border border-[#3E312B] text-amber-300 text-xs font-bold uppercase tracking-wider mb-3">
              Trải Nghiệm Tương Tác Trực Tiếp
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
              Các tính năng nổi bật <span className="text-[#D97706]">hoạt động thực tế</span>
            </h2>
            <p className="text-sm sm:text-base text-stone-300 mt-3">
              Tất cả các mô phỏng bên dưới đều là tính năng thực có sẵn trong hệ thống H2MilkTea — bạn có thể bấm tương tác trực tiếp ngay tại đây.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Feature 1: Trợ lý AI Gọi Món (Live Typing Animation) */}
            <div className="p-6 rounded-2xl bg-[#241C19] border border-[#3A2E29] flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="p-2 rounded-xl bg-[#9A3412]/25 border border-[#9A3412]/50 text-amber-400">
                    <Bot className="w-5 h-5" />
                  </span>
                  <h3 className="text-lg font-extrabold">Trợ lý AI H2 — Đặt món bằng tiếng Việt tự nhiên</h3>
                </div>
                <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                  Tự động nhận diện số lượng, tên món chính xác trong 53 công thức và số bàn mục tiêu để lên phiếu xem trước trong chưa đầy 1 giây.
                </p>
              </div>

              <div className="rounded-xl bg-[#181210] border border-[#342924] p-4 space-y-3">
                <div className="flex items-center justify-between text-[11px] text-stone-400">
                  <span>Khung nhập lệnh AI</span>
                  <span className="text-emerald-400 font-semibold">● Rule Engine + RAG</span>
                </div>
                <div className="px-3.5 py-2.5 rounded-lg bg-[#241C19] border border-[#42352E] text-sm font-medium text-amber-200 min-h-[42px] flex items-center">
                  <span>{typedText}</span>
                  <span className="inline-block w-0.5 h-4 bg-amber-400 ml-1 animate-pulse" />
                </div>
                <div
                  className={`p-3 rounded-xl border transition-all duration-300 ${
                    aiResultReady
                      ? 'bg-emerald-950/50 border-emerald-700/70 opacity-100'
                      : 'bg-[#1F1815] border-[#342924] opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-300 mb-1">
                    <span>Phiếu xem trước lệnh gọi món</span>
                    <span>Bàn 03</span>
                  </div>
                  <div className="text-xs text-stone-200">
                    ✓ Đã nhận diện: <strong>3× Trà sữa khoai môn</strong> · Size M · 100% đường
                  </div>
                </div>
              </div>
            </div>

            {/* Feature 2: Vòng Quay Gacha Đồ Uống (Interactive Mini-Gacha) */}
            <div className="p-6 rounded-2xl bg-[#241C19] border border-[#3A2E29] flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300">
                    <Sparkles className="w-5 h-5" />
                  </span>
                  <h3 className="text-lg font-extrabold">Vòng Quay Gacha Đồ Uống cho khách QR</h3>
                </div>
                <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                  Giải quyết nỗi băn khoăn “hôm nay uống gì?” tại bàn với cơ chế mở hòm đồ uống ngẫu nhiên theo 4 cấp độ hiếm đầy thú vị.
                </p>
              </div>

              <div className="rounded-xl bg-[#181210] border border-[#342924] p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="space-y-1.5 text-center sm:text-left">
                  <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${currentGacha.color}`}>
                    Độ hiếm: {currentGacha.rarity}
                  </span>
                  <div className="text-base font-extrabold text-white">{currentGacha.name}</div>
                  <div className="text-sm font-bold text-amber-400 num-tabular">{currentGacha.price}</div>
                </div>
                <button
                  type="button"
                  onClick={handleSpinGacha}
                  disabled={isSpinningGacha}
                  className="px-4 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs sm:text-sm font-bold shadow-md transition-colors shrink-0 disabled:opacity-60"
                >
                  {isSpinningGacha ? 'Đang quay…' : 'Quay thử ngay ✨'}
                </button>
              </div>
            </div>

            {/* Feature 3: Chuyển đổi Giao diện 1-Click (Concept A <-> Concept B) */}
            <div className="p-6 rounded-2xl bg-[#241C19] border border-[#3A2E29] flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="p-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300">
                    <Palette className="w-5 h-5" />
                  </span>
                  <h3 className="text-lg font-extrabold">Hệ thống Theme Kép 1-Click (Concept A ⇄ B)</h3>
                </div>
                <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                  Chuyển đổi tức thì toàn hệ thống giữa tông <strong>Specialty Tea &amp; Roastery</strong> ấm áp và <strong>Modern Slate &amp; Indigo ERP</strong> chuẩn doanh nghiệp.
                </p>
              </div>

              <div
                className="rounded-xl p-4 border-2 transition-colors duration-300 space-y-3"
                style={{
                  backgroundColor: previewConcept === 'tea' ? '#FAF7F2' : '#F8FAFC',
                  borderColor: previewConcept === 'tea' ? '#9A3412' : '#4F46E5',
                  color: previewConcept === 'tea' ? '#1C1613' : '#0F172A',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold">
                    {previewConcept === 'tea' ? 'Concept A — Specialty Tea' : 'Concept B — Modern Slate ERP'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewConcept('tea')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                        previewConcept === 'tea' ? 'bg-[#9A3412] text-white' : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      Concept A
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewConcept('slate')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                        previewConcept === 'slate' ? 'bg-[#4F46E5] text-white' : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      Concept B
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs num-tabular">
                  <div className="p-2 rounded-lg bg-white border border-black/10">
                    <div className="text-[10px] opacity-65">Doanh thu ca</div>
                    <div className="font-extrabold">4.850.000 ₫</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-black/10">
                    <div className="text-[10px] opacity-65">Đơn đã xong</div>
                    <div className="font-extrabold">68 đơn</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-black/10">
                    <div className="text-[10px] opacity-65">Lãi gộp BOM</div>
                    <div className="font-extrabold text-emerald-700">+68.4%</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Feature 4: Đối soát SePay VietQR & In nhiệt ESC/POS */}
            <div className="p-6 rounded-2xl bg-[#241C19] border border-[#3A2E29] flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="p-2 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300">
                    <Printer className="w-5 h-5" />
                  </span>
                  <h3 className="text-lg font-extrabold">Đối soát SePay VietQR &amp; Cầu In Nhiệt LAN</h3>
                </div>
                <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                  Tự động tạo mã VietQR động kèm cú pháp bàn, lắng nghe Webhook ngân hàng báo khớp tiền tức thì và đẩy lệnh in bill/tem không cần chọn máy in thủ công.
                </p>
              </div>

              <div className="rounded-xl bg-[#181210] border border-[#342924] p-4 flex items-center gap-4">
                <div className="relative w-20 h-20 rounded-xl bg-white p-2 flex items-center justify-center shrink-0 overflow-hidden">
                  <QrCode className="w-14 h-14 text-[#1C1613]" />
                  {qrStep === 'scan' && (
                    <span className="h2-qr-scan-line absolute left-1 right-1 top-0 h-0.5 bg-[#9A3412] shadow-[0_0_8px_#D97706]" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-xs font-mono text-stone-400">Nội dung CK: H2 BAN03</div>
                  <div className="text-base font-extrabold text-white num-tabular">84.000 ₫</div>
                  {qrStep === 'matched' ? (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950 border border-emerald-700 text-emerald-300 text-xs font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đã khớp SePay Webhook &amp; In bill!
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/70 border border-amber-700/60 text-amber-300 text-xs font-semibold">
                      <Zap className="w-3.5 h-3.5" />
                      Đang chờ khách quét mã VietQR…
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
      <section id="architecture" className="py-16 bg-[#241C19] border-t border-[#342924]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid sm:grid-cols-3 gap-5 mb-12">
            {[
              {
                icon: ShieldCheck,
                title: 'Giao dịch ACID & Khóa OCC',
                desc: 'Đảm bảo nhất quán tồn kho và chống ghi đè giỏ hàng khi nhiều thu ngân thao tác cùng lúc.',
              },
              {
                icon: Layers,
                title: 'Phân quyền RBAC & Audit Log',
                desc: 'Phân tách rõ Quản lý, Thu ngân, Bếp KDS kèm khóa bảo vệ dữ liệu PIN và khôi phục Snapshot 1-Click.',
              },
              {
                icon: BarChart3,
                title: 'Báo cáo BI & Định mức BOM',
                desc: 'Theo dõi doanh thu, giá vốn COGS và lợi nhuận gộp từng ly trà sữa theo thời gian thực.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="p-5 rounded-2xl bg-[#1C1613] border border-[#3A2E29]">
                  <Icon className="w-6 h-6 text-amber-400 mb-3" />
                  <h3 className="font-bold text-base text-white mb-1.5">{item.title}</h3>
                  <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-gradient-to-r from-[#9A3412] to-[#7C2D12] p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl">
            <div className="text-center md:text-left">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                Sẵn sàng trải nghiệm H2 MilkTea &amp; Roastery?
              </h2>
              <p className="text-sm text-amber-100 mt-1.5">
                Tạo tài khoản mới trong 30 giây hoặc đăng nhập trực tiếp vào hệ thống quản trị.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
              <Link
                href="/register"
                className="px-5 py-3 rounded-xl bg-white text-[#9A3412] hover:bg-amber-50 font-extrabold text-sm shadow-md transition-colors"
              >
                Đăng ký tài khoản
              </Link>
              <Link
                href="/login"
                className="px-5 py-3 rounded-xl bg-[#1C1613] text-white hover:bg-black/80 font-bold text-sm border border-white/15 transition-colors"
              >
                Đăng nhập ngay →
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="py-6 bg-[#16110F] border-t border-[#2E241F] text-center text-xs text-stone-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© 2026 H2 MilkTea &amp; Roastery — Hệ thống Quản trị Chuỗi F&amp;B &amp; POS/ERP</span>
          <span>Hỗ trợ kỹ thuật: 0985561909 · Trần Văn Tiến / Trần Văn Hà</span>
        </div>
      </footer>
    </div>
  );
}
