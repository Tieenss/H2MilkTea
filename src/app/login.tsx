'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import authUtils from '@/utils/authUtils';
import config from '@/config/config';
import { toast } from 'react-hot-toast';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { 
    Eye, 
    EyeOff, 
    User, 
    Lock, 
    ArrowRight, 
    Coffee, 
    Youtube, 
    Facebook,
    Shield,
    Zap,
    BarChart3,
    CreditCard,
    Users,
    Globe,
    TrendingUp,
    Mail,
    Phone,
    KeyRound,
    ArrowLeft,
    CheckCircle2,
    RefreshCw
} from 'lucide-react';

const LoginPage = () => {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [formData, setFormData] = useState({
        username: '',
        password: ''
    });

    // State cho luồng Quên mật khẩu (3 bước: request -> verify_otp -> reset_password)
    const [forgotMode, setForgotMode] = useState(false);
    const [forgotStep, setForgotStep] = useState<'request' | 'otp' | 'reset'>('request');
    const [otpMethod, setOtpMethod] = useState<'phone' | 'email'>('email');
    const [forgotContact, setForgotContact] = useState('');
    const [forgotUsername, setForgotUsername] = useState('');
    const [resolvedUsername, setResolvedUsername] = useState('');
    const [destinationMasked, setDestinationMasked] = useState('');
    const [deliveryMessage, setDeliveryMessage] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
    const [forgotLoading, setForgotLoading] = useState(false);

    const openForgotPassword = () => {
        setForgotMode(true);
        setForgotStep('request');
        setForgotUsername(formData.username || '');
        setForgotContact('');
        setOtpCode('');
        setDeliveryMessage('');
        setNewPassword('');
        setConfirmNewPassword('');
    };

    const closeForgotPassword = () => {
        setForgotMode(false);
        setForgotStep('request');
        setOtpCode('');
        setDeliveryMessage('');
        setNewPassword('');
        setConfirmNewPassword('');
    };

    const handleSendOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!forgotContact.trim()) {
            toast.error(
                otpMethod === 'email'
                    ? 'Vui lòng nhập Gmail / Email đã đăng ký!'
                    : 'Vui lòng nhập Số điện thoại đã đăng ký!'
            );
            return;
        }
        setForgotLoading(true);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'send_otp',
                    method: otpMethod,
                    contact: forgotContact.trim(),
                    username: forgotUsername.trim() || undefined,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.error || 'Không thể gửi mã OTP!');
            }
            setResolvedUsername(json.username);
            setDestinationMasked(json.destinationMasked || forgotContact.trim());
            setDeliveryMessage(json.message || '');
            setForgotStep('otp');
            toast.success(json.message || 'Đã gửi mã xác nhận OTP!');
        } catch (err: any) {
            toast.error(err.message || 'Lỗi khi gửi mã OTP!');
        } finally {
            setForgotLoading(false);
        }
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!otpCode.trim() || otpCode.trim().length < 6) {
            toast.error('Vui lòng nhập đủ 6 chữ số mã OTP!');
            return;
        }
        setForgotLoading(true);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'verify_otp',
                    username: resolvedUsername,
                    otp: otpCode.trim(),
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.error || 'Mã OTP không chính xác!');
            }
            setForgotStep('reset');
            toast.success('Xác thực OTP thành công! Vui lòng nhập mật khẩu mới.');
        } catch (err: any) {
            toast.error(err.message || 'Xác thực OTP thất bại!');
        } finally {
            setForgotLoading(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newPassword || !confirmNewPassword) {
            toast.error('Vui lòng nhập đầy đủ 2 lần mật khẩu mới!');
            return;
        }
        if (newPassword.length < 6) {
            toast.error('Mật khẩu mới phải có ít nhất 6 ký tự!');
            return;
        }
        if (newPassword !== confirmNewPassword) {
            toast.error('Mật khẩu mới nhập 2 lần không khớp nhau!');
            return;
        }
        setForgotLoading(true);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'reset_password',
                    username: resolvedUsername,
                    otp: otpCode.trim(),
                    newPassword,
                    confirmPassword: confirmNewPassword,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.error || 'Đổi mật khẩu thất bại!');
            }
            toast.success('Đổi mật khẩu mới thành công! Vui lòng đăng nhập lại.');
            setFormData({
                username: resolvedUsername,
                password: '',
            });
            closeForgotPassword();
        } catch (err: any) {
            toast.error(err.message || 'Lỗi khi đặt lại mật khẩu!');
        } finally {
            setForgotLoading(false);
        }
    };

    useEffect(() => {
        setMounted(true);
        
        // Kiểm tra nếu đã đăng nhập
        if (authUtils.isAuthenticated()) {
            const returnUrl = searchParams?.get('returnUrl') || config.ROUTES.DASHBOARD;
            router.push(returnUrl);
            return;
        }

        if (searchParams?.get('kicked') === 'true') {
            toast.error('Tài khoản đã được đăng nhập từ một thiết bị khác. Phiên trên thiết bị này đã kết thúc!', { duration: 6000, id: 'kicked-toast' });
        }

        // Lưu returnUrl từ URL params
        const returnUrl = searchParams?.get('returnUrl');
        if (returnUrl && typeof window !== 'undefined') {
            authUtils.saveReturnUrl(returnUrl);
        }
    }, [router, searchParams]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        
        if (!formData.username.trim() || !formData.password.trim()) {
            toast.error('Vui lòng nhập đầy đủ thông tin đăng nhập!');
            return;
        }

        setLoading(true);
        try {
            const user = await authUtils.login(formData.username, formData.password);
            console.log('Login successful:', user);
            
            // Hiển thị tên người dùng từ data
            const displayName = (user as any)?.['Họ và Tên'] || (user as any)?.username || formData.username;
            toast.success(`Chào mừng ${displayName} đến với H2 MilkTea!`);

            // Đợi một chút để cookie được set
            await new Promise(resolve => setTimeout(resolve, 100));

            // Lấy returnUrl từ authUtils hoặc searchParams
            let returnUrl = authUtils.getAndClearReturnUrl();
            
            // Nếu có returnUrl trong URL params, ưu tiên sử dụng
            if (searchParams?.get('returnUrl')) {
                returnUrl = decodeURIComponent(searchParams.get('returnUrl')!);
            }

            console.log('Redirecting to:', returnUrl);

            // Sử dụng window.location thay vì router.push để tránh conflict với middleware
            window.location.href = returnUrl;
            
        } catch (error: any) {
            console.error('Login error:', error);
            toast.error(error.message || 'Đăng nhập thất bại!');
        } finally {
            setLoading(false);
        }
    };

    // Features data — Editorial Specialty F&B & Enterprise ERP metrics
    const features = [
        {
            icon: BarChart3,
            title: 'Báo cáo & Phân tích Đa chiều',
            description: 'Theo dõi doanh thu, giá vốn COGS và biên lợi nhuận gộp theo thời gian thực.',
        },
        {
            icon: Shield,
            title: 'Giao dịch ACID & Khóa OCC',
            description: 'Chống xung đột giỏ hàng đa thiết bị và bảo toàn tồn kho tuyệt đối trên TiDB Cloud.',
        },
        {
            icon: Zap,
            title: 'Định mức BOM Tự động (129 dòng)',
            description: 'Khấu trừ nguyên liệu pha chế tự động ngay khi xuất hóa đơn với cơ chế Non-blocking.',
        },
        {
            icon: CreditCard,
            title: 'Đối soát SePay VietQR & In nhiệt',
            description: 'Tự động khớp lệnh chuyển khoản ngân hàng và kết nối cầu in LAN ESC/POS.',
        },
        {
            icon: Users,
            title: 'Phân quyền RBAC & Chấm công GPS',
            description: 'Kiểm soát quyền truy cập chi tiết theo vai trò Quản lý, Thu ngân, Pha chế KDS.',
        },
        {
            icon: TrendingUp,
            title: 'Gợi ý Món AI & Đặt món QR tại bàn',
            description: 'Thực đơn điện tử quét mã QR chống giả mạo HMAC tích hợp trợ lý AI tư vấn.',
        }
    ];

    // Social media links
    const socialLinks = [
        {
            name: 'YouTube',
            icon: Youtube,
            url: 'https://www.youtube.com/maillvn',
            color: 'bg-red-500 hover:bg-red-600',
            description: 'Video hướng dẫn sử dụng'
        },
        {
            name: 'Facebook',
            icon: Facebook,
            url: 'https://www.facebook.com/maillovn',
            color: 'bg-blue-600 hover:bg-blue-700',
            description: 'Cộng đồng người dùng'
        },
    ];

    const handleSocialClick = (url: string, name: string) => {
        window.open(url, '_blank', 'noopener,noreferrer');
        toast.success(`Đang mở ${name}...`);
    };

    if (!mounted) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#1C1613]">
                <div className="w-10 h-10 border-4 border-amber-200/30 border-t-[#D97706] rounded-full animate-spin"></div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#1C1613] text-[#FAF7F2] relative flex flex-col selection:bg-[#9A3412] selection:text-white">
            {/* Subtle Warm Roastery Radial Backdrop */}
            <div
                className="absolute inset-0 pointer-events-none opacity-25"
                style={{
                    backgroundImage:
                        'radial-gradient(circle at 20% 20%, rgba(154, 52, 18, 0.45), transparent 45%), radial-gradient(circle at 80% 80%, rgba(21, 128, 61, 0.25), transparent 45%)',
                }}
            />

            {/* Top Navigation Bar */}
            <header className="relative z-10 border-b border-[#342924] bg-[#1C1613]/90 backdrop-blur-md">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
                    <Link href="/" className="flex items-center gap-2.5 shrink-0">
                        <span className="w-9 h-9 rounded-xl bg-[#9A3412] border border-amber-500/30 flex items-center justify-center text-[#FAF7F2]">
                            <Coffee className="w-5 h-5" />
                        </span>
                        <span className="font-extrabold text-base sm:text-lg tracking-tight text-[#FAF7F2]">
                            H2 MilkTea <span className="text-[#D97706]">&amp; Roastery</span>
                        </span>
                    </Link>

                    <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-stone-300 hover:text-white px-3 py-2 rounded-lg transition-colors"
                        >
                            <ArrowLeft className="w-4 h-4 text-amber-400" />
                            <span>Trang chủ</span>
                        </Link>
                        <Link
                            href="/register"
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#FAF7F2] bg-[#9A3412] hover:bg-[#7C2D12] px-4 py-2 rounded-xl transition-colors"
                        >
                            <span>Đăng ký tài khoản</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                    </div>
                </div>
            </header>

            {/* Centered Unified Split-Card Container */}
            <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
                <div className="w-full max-w-4xl rounded-3xl overflow-hidden shadow-2xl border border-[#3E312B] grid lg:grid-cols-12 bg-[#241C19]">
                    {/* Left Panel — Compact Brand & Live Status (5 cols, hidden on mobile) */}
                    <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-8 bg-gradient-to-b from-[#2A201C] to-[#1E1714] border-r border-[#3A2E29]">
                        <div className="space-y-6">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1C1613] border border-[#3E312B] text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                                POS &amp; ERP v2.4
                            </div>

                            <div className="space-y-2.5">
                                <h1 className="text-2xl font-extrabold tracking-tight text-[#FAF7F2] leading-snug">
                                    Chào mừng trở lại <span className="text-[#D97706]">H2 MilkTea</span>
                                </h1>
                                <p className="text-xs text-stone-300 leading-relaxed">
                                    Đăng nhập vào không gian làm việc thống nhất cho Quản lý, Thu ngân POS và Trạm pha chế Bếp KDS.
                                </p>
                            </div>

                            <div className="space-y-3 pt-2">
                                {[
                                    { icon: Zap, title: 'POS & Khóa OCC thời gian thực', desc: 'Đồng bộ giỏ hàng đa thiết bị, đối soát SePay VietQR.' },
                                    { icon: BarChart3, title: 'Định mức BOM & Báo cáo COGS', desc: 'Khấu trừ tự động 129 định mức nguyên liệu pha chế.' },
                                    { icon: Shield, title: 'Phân quyền RBAC chặt chẽ', desc: 'Bảo toàn dữ liệu & lịch sử thao tác theo ca làm việc.' },
                                ].map((item) => {
                                    const IconComp = item.icon;
                                    return (
                                        <div key={item.title} className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#1C1613]/80 border border-[#362B26]">
                                            <div className="w-9 h-9 rounded-xl bg-[#9A3412]/25 border border-[#9A3412]/50 flex items-center justify-center text-amber-400 shrink-0">
                                                <IconComp className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-[#FAF7F2]">{item.title}</div>
                                                <div className="text-[11px] text-stone-400 mt-0.5 leading-relaxed">{item.desc}</div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="pt-6 border-t border-[#362B26] flex items-center justify-between">
                            <div className="flex items-center gap-2 text-xs text-stone-400">
                                <Globe className="w-4 h-4 text-amber-400" />
                                <span>Kênh hỗ trợ:</span>
                            </div>
                            <div className="flex items-center gap-2">
                                {socialLinks.map((social) => {
                                    const IconComponent = social.icon;
                                    return (
                                        <button
                                            key={social.name}
                                            type="button"
                                            onClick={() => handleSocialClick(social.url, social.name)}
                                            aria-label={social.description}
                                            className="w-9 h-9 bg-[#1C1613] border border-[#3E312B] hover:border-amber-500/50 rounded-xl flex items-center justify-center transition-colors"
                                            title={social.description}
                                        >
                                            <IconComponent className="w-4 h-4 text-stone-300" />
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* Right Panel — Clean Steamed Milk Login Form (7 cols) */}
                    <div className="lg:col-span-7 bg-[#FAF7F2] text-[#1C1613] p-6 sm:p-10 flex flex-col justify-center">
                        <div className="w-full max-w-md mx-auto">
                            <Card className="bg-transparent shadow-none border-none">
                                <CardContent className="p-0">
                                    
                                    {!forgotMode ? (
                                        <>
                                            {/* Header text on Card */}
                                            <div className="mb-7 text-center">
                                                <span className="inline-block px-3 py-1 rounded-full bg-amber-900/10 text-[#9A3412] text-[11px] font-bold uppercase tracking-wider mb-2.5">
                                                    Cổng thông tin nhân sự
                                                </span>
                                                <h2 className="text-2xl font-extrabold text-[#1C1613] tracking-tight">Đăng nhập hệ thống</h2>
                                                <p className="text-xs sm:text-sm text-stone-600 mt-1">Sử dụng tài khoản Quản lý, Thu ngân hoặc Bếp KDS</p>
                                            </div>

                                            {/* Return URL Alert */}
                                            {searchParams?.get('returnUrl') && (
                                                <div className="mb-5 p-3.5 bg-amber-50 border border-amber-200 border-l-4 border-l-[#9A3412] rounded-xl">
                                                    <div className="flex items-center gap-2.5">
                                                        <Shield className="w-4 h-4 text-[#9A3412] shrink-0" />
                                                        <p className="text-xs sm:text-sm font-semibold text-stone-800">
                                                            Yêu cầu xác thực quyền truy cập phân hệ
                                                        </p>
                                                    </div>
                                                </div>
                                            )}

                                            <form onSubmit={handleSubmit} className="space-y-4">
                                                {/* Username Field */}
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="login-username" className="text-sm font-bold text-stone-800 flex items-center gap-2">
                                                        <User className="w-4 h-4 text-[#9A3412]" />
                                                        <span>Tên đăng nhập</span>
                                                    </Label>
                                                    <Input
                                                        id="login-username"
                                                        name="username"
                                                        type="text"
                                                        required
                                                        autoFocus
                                                        autoComplete="username"
                                                        placeholder="Nhập tên đăng nhập (VD: Admin)…"
                                                        className="h-12 px-4 text-base bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#9A3412] focus:border-[#9A3412] transition-colors"
                                                        value={formData.username}
                                                        onChange={handleChange}
                                                    />
                                                </div>

                                                {/* Password Field */}
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="login-password" className="text-sm font-bold text-stone-800 flex items-center gap-2">
                                                        <Lock className="w-4 h-4 text-[#9A3412]" />
                                                        <span>Mật khẩu</span>
                                                    </Label>
                                                    <div className="relative">
                                                        <Input
                                                            id="login-password"
                                                            name="password"
                                                            type={showPassword ? 'text' : 'password'}
                                                            required
                                                            autoComplete="current-password"
                                                            placeholder="Nhập mật khẩu…"
                                                            className="h-12 pl-4 pr-12 text-base bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#9A3412] focus:border-[#9A3412] transition-colors"
                                                            value={formData.password}
                                                            onChange={handleChange}
                                                        />
                                                        <button
                                                            type="button"
                                                            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                                                            className="absolute inset-y-0 right-0 px-3.5 flex items-center text-stone-400 hover:text-stone-700 transition-colors"
                                                            onClick={() => setShowPassword(!showPassword)}
                                                        >
                                                            {showPassword ? (
                                                                <EyeOff className="h-5 w-5" />
                                                            ) : (
                                                                <Eye className="h-5 w-5" />
                                                            )}
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Remember Me */}
                                                <div className="flex items-center justify-between pt-1">
                                                    <div className="flex items-center">
                                                        <input
                                                            id="remember-me"
                                                            name="remember-me"
                                                            type="checkbox"
                                                            className="h-4 w-4 text-[#9A3412] focus:ring-[#9A3412] border-stone-300 rounded cursor-pointer"
                                                        />
                                                        <label htmlFor="remember-me" className="ml-2 text-xs sm:text-sm text-stone-700 font-medium cursor-pointer">
                                                            Ghi nhớ đăng nhập
                                                        </label>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={openForgotPassword}
                                                        className="text-xs sm:text-sm text-[#9A3412] hover:text-[#7C2D12] font-semibold transition-colors cursor-pointer"
                                                    >
                                                        Quên mật khẩu?
                                                    </button>
                                                </div>

                                                {/* Submit Button */}
                                                <Button
                                                    type="submit"
                                                    disabled={loading}
                                                    className="w-full h-12 bg-[#9A3412] hover:bg-[#7C2D12] text-white rounded-xl text-base font-bold transition-colors duration-200 shadow-md mt-2"
                                                >
                                                    {loading ? (
                                                        <span className="flex items-center justify-center gap-2">
                                                            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                            Đang xác thực…
                                                        </span>
                                                    ) : (
                                                        <span className="flex items-center justify-center gap-2">
                                                            <Shield className="w-4 h-4" />
                                                            <span>Đăng nhập hệ thống</span>
                                                            <ArrowRight className="w-4 h-4" />
                                                        </span>
                                                    )}
                                                </Button>
                                            </form>
                                        </>
                                    ) : (
                                        <div className="space-y-5">
                                            {/* Header Quên mật khẩu */}
                                            <div className="flex items-center justify-between">
                                                <button
                                                    type="button"
                                                    onClick={closeForgotPassword}
                                                    className="inline-flex items-center text-xs sm:text-sm font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                                                >
                                                    <ArrowLeft className="w-4 h-4 mr-1" />
                                                    Quay lại đăng nhập
                                                </button>
                                                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                                                    {forgotStep === 'request'
                                                        ? 'Bước 1/3: Nhận OTP'
                                                        : forgotStep === 'otp'
                                                        ? 'Bước 2/3: Xác nhận OTP'
                                                        : 'Bước 3/3: Mật khẩu mới'}
                                                </span>
                                            </div>

                                            <div className="text-center">
                                                <h2 className="text-xl sm:text-2xl font-bold text-gray-800">
                                                    {forgotStep === 'request'
                                                        ? 'Quên mật khẩu'
                                                        : forgotStep === 'otp'
                                                        ? 'Nhập mã xác nhận OTP'
                                                        : 'Thiết lập mật khẩu mới'}
                                                </h2>
                                                <p className="text-xs sm:text-sm text-gray-500 mt-1">
                                                    {forgotStep === 'request'
                                                        ? 'Chọn phương thức nhận mã OTP qua Gmail hoặc Số điện thoại đăng ký'
                                                        : forgotStep === 'otp'
                                                        ? `Mã xác nhận 6 số đã được gửi tới ${destinationMasked}`
                                                        : `Đặt lại mật khẩu cho tài khoản: ${resolvedUsername}`}
                                                </p>
                                            </div>

                                            {/* BƯỚC 1: CHỌN GỬI OTP QUA GMAIL HOẶC SĐT */}
                                            {forgotStep === 'request' && (
                                                <form onSubmit={handleSendOtp} className="space-y-4">
                                                    <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setOtpMethod('email');
                                                                setForgotContact('');
                                                            }}
                                                            className={`flex items-center justify-center py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                                                                otpMethod === 'email'
                                                                    ? 'bg-white text-blue-600 shadow-sm'
                                                                    : 'text-gray-600 hover:text-gray-900'
                                                            }`}
                                                        >
                                                            <Mail className="w-4 h-4 mr-1.5" />
                                                            Qua Gmail
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setOtpMethod('phone');
                                                                setForgotContact('');
                                                            }}
                                                            className={`flex items-center justify-center py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                                                                otpMethod === 'phone'
                                                                    ? 'bg-white text-blue-600 shadow-sm'
                                                                    : 'text-gray-600 hover:text-gray-900'
                                                            }`}
                                                        >
                                                            <Phone className="w-4 h-4 mr-1.5" />
                                                            Qua Số điện thoại
                                                        </button>
                                                    </div>

                                                    <div className="space-y-1.5">
                                                        <Label className="text-xs sm:text-sm font-bold text-gray-700 flex items-center">
                                                            <User className="w-4 h-4 mr-1.5 text-blue-600" />
                                                            Tên đăng nhập (không bắt buộc)
                                                        </Label>
                                                        <Input
                                                            type="text"
                                                            placeholder="VD: admin, thungan, bep..."
                                                            className="py-2.5 text-sm bg-white border-2 border-gray-200 rounded-xl focus:border-blue-500"
                                                            value={forgotUsername}
                                                            onChange={(e) => setForgotUsername(e.target.value)}
                                                        />
                                                    </div>

                                                    <div className="space-y-1.5">
                                                        <Label className="text-xs sm:text-sm font-bold text-gray-700 flex items-center">
                                                            {otpMethod === 'email' ? (
                                                                <>
                                                                    <Mail className="w-4 h-4 mr-1.5 text-blue-600" />
                                                                    Địa chỉ Gmail / Email đăng ký <span className="text-red-500 ml-1">*</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Phone className="w-4 h-4 mr-1.5 text-blue-600" />
                                                                    Số điện thoại đăng ký <span className="text-red-500 ml-1">*</span>
                                                                </>
                                                            )}
                                                        </Label>
                                                        <Input
                                                            type={otpMethod === 'email' ? 'email' : 'tel'}
                                                            required
                                                            autoFocus
                                                            placeholder={
                                                                otpMethod === 'email'
                                                                    ? 'Nhập Gmail đã đăng ký (VD: admin@gmail.com)'
                                                                    : 'Nhập SĐT đã đăng ký (VD: 0901234567)'
                                                            }
                                                            className="py-3 text-base bg-white border-2 border-gray-300 rounded-xl focus:border-blue-500"
                                                            value={forgotContact}
                                                            onChange={(e) => setForgotContact(e.target.value)}
                                                        />
                                                    </div>

                                                    <Button
                                                        type="submit"
                                                        disabled={forgotLoading}
                                                        className="w-full bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 text-white rounded-xl py-3.5 text-base font-bold shadow-lg"
                                                    >
                                                        {forgotLoading ? 'Đang gửi mã OTP...' : 'Gửi mã xác nhận OTP'}
                                                    </Button>
                                                </form>
                                            )}

                                            {/* BƯỚC 2: NHẬP MÃ XÁC NHẬN OTP */}
                                            {forgotStep === 'otp' && (
                                                <form onSubmit={handleVerifyOtp} className="space-y-4">
                                                    <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs sm:text-sm text-blue-900">
                                                        <div className="font-bold flex items-center text-blue-800">
                                                            <CheckCircle2 className="w-4 h-4 mr-1.5 text-blue-600 flex-shrink-0" />
                                                            Đã gửi mã xác thực bảo mật:
                                                        </div>
                                                        <p className="mt-1 leading-relaxed">
                                                            {deliveryMessage || `Mã OTP 6 chữ số đã được gửi tới ${destinationMasked}. Vui lòng kiểm tra hộp thư đến (hoặc mục Thư rác/Spam) và tin nhắn điện thoại của bạn.`}
                                                        </p>
                                                    </div>

                                                    <div className="space-y-2">
                                                        <Label className="text-sm font-bold text-gray-700 flex items-center">
                                                            <KeyRound className="w-4 h-4 mr-2 text-blue-600" />
                                                            Mã xác nhận OTP (6 số) hoặc Link xác thực trong Email
                                                        </Label>
                                                        <Input
                                                            type="text"
                                                            required
                                                            autoFocus
                                                            placeholder="Nhập 6 số OTP (hoặc dán Link xác nhận từ Email)"
                                                            className="py-3 text-center font-mono text-base font-bold bg-white border-2 border-gray-300 rounded-xl focus:border-blue-500"
                                                            value={otpCode}
                                                            onChange={(e) => setOtpCode(e.target.value.trim())}
                                                        />
                                                    </div>

                                                    <div className="flex items-center justify-between text-xs text-gray-500">
                                                        <span>Hiệu lực trong 5 phút</span>
                                                        <button
                                                            type="button"
                                                            onClick={handleSendOtp}
                                                            disabled={forgotLoading}
                                                            className="inline-flex items-center text-blue-600 hover:text-blue-800 font-semibold"
                                                        >
                                                            <RefreshCw className="w-3.5 h-3.5 mr-1" />
                                                            Gửi lại mã OTP
                                                        </button>
                                                    </div>

                                                    <Button
                                                        type="submit"
                                                        disabled={forgotLoading}
                                                        className="w-full bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 text-white rounded-xl py-3.5 text-base font-bold shadow-lg"
                                                    >
                                                        {forgotLoading ? 'Đang kiểm tra...' : 'Xác nhận mã OTP'}
                                                    </Button>
                                                </form>
                                            )}

                                            {/* BƯỚC 3: NHẬP MẬT KHẨU MỚI 2 LẦN */}
                                            {forgotStep === 'reset' && (
                                                <form onSubmit={handleResetPassword} className="space-y-4">
                                                    <div className="space-y-1.5">
                                                        <Label className="text-sm font-bold text-gray-700 flex items-center">
                                                            <Lock className="w-4 h-4 mr-2 text-blue-600" />
                                                            Mật khẩu mới <span className="text-red-500 ml-1">*</span>
                                                        </Label>
                                                        <div className="relative">
                                                            <Input
                                                                type={showNewPassword ? 'text' : 'password'}
                                                                required
                                                                autoFocus
                                                                placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)"
                                                                className="pl-4 pr-10 py-3 text-base bg-white border-2 border-gray-300 rounded-xl focus:border-blue-500"
                                                                value={newPassword}
                                                                onChange={(e) => setNewPassword(e.target.value)}
                                                            />
                                                            <button
                                                                type="button"
                                                                className="absolute inset-y-0 right-0 pr-3 flex items-center"
                                                                onClick={() => setShowNewPassword(!showNewPassword)}
                                                                tabIndex={-1}
                                                            >
                                                                {showNewPassword ? (
                                                                    <EyeOff className="h-5 w-5 text-gray-400" />
                                                                ) : (
                                                                    <Eye className="h-5 w-5 text-gray-400" />
                                                                )}
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <div className="space-y-1.5">
                                                        <Label className="text-sm font-bold text-gray-700 flex items-center">
                                                            <Lock className="w-4 h-4 mr-2 text-blue-600" />
                                                            Nhập lại mật khẩu mới <span className="text-red-500 ml-1">*</span>
                                                        </Label>
                                                        <div className="relative">
                                                            <Input
                                                                type={showConfirmNewPassword ? 'text' : 'password'}
                                                                required
                                                                placeholder="Nhập lại mật khẩu mới"
                                                                className="pl-4 pr-10 py-3 text-base bg-white border-2 border-gray-300 rounded-xl focus:border-blue-500"
                                                                value={confirmNewPassword}
                                                                onChange={(e) => setConfirmNewPassword(e.target.value)}
                                                            />
                                                            <button
                                                                type="button"
                                                                className="absolute inset-y-0 right-0 pr-3 flex items-center"
                                                                onClick={() => setShowConfirmNewPassword(!showConfirmNewPassword)}
                                                                tabIndex={-1}
                                                            >
                                                                {showConfirmNewPassword ? (
                                                                    <EyeOff className="h-5 w-5 text-gray-400" />
                                                                ) : (
                                                                    <Eye className="h-5 w-5 text-gray-400" />
                                                                )}
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <Button
                                                        type="submit"
                                                        disabled={forgotLoading}
                                                        className="w-full bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 text-white rounded-xl py-3.5 text-base font-bold shadow-lg"
                                                    >
                                                        {forgotLoading ? 'Đang đổi mật khẩu...' : 'Xác nhận đổi mật khẩu'}
                                                    </Button>
                                                </form>
                                            )}
                                        </div>
                                    )}

                                    {/* Footer */}
                                    <div className="mt-6 sm:mt-8 pt-4 border-t border-stone-200 text-center space-y-2.5">
                                        <p className="text-xs sm:text-sm text-stone-700">
                                            Chưa có tài khoản?{' '}
                                            <Link href="/register" className="text-[#9A3412] font-bold hover:text-[#7C2D12] underline underline-offset-2">
                                                Đăng ký tài khoản ngay
                                            </Link>
                                        </p>
                                        <p className="text-xs text-stone-500">
                                            Cần hỗ trợ?{' '}
                                            <span className="font-semibold text-stone-700">
                                                0985561909 - Trần Văn Hà
                                            </span>
                                        </p>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default LoginPage;
