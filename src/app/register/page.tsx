'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Coffee,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';

export default function RegisterPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    inviteCode: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (!formData.fullName.trim() || !formData.username.trim() || !formData.password) {
      toast.error('Vui lòng nhập đầy đủ Họ tên, Tên đăng nhập và Mật khẩu.');
      return;
    }

    if (formData.password.length < 6) {
      toast.error('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      toast.error('Mật khẩu nhập lại không khớp.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: formData.fullName.trim(),
          username: formData.username.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          inviteCode: formData.inviteCode.trim(),
          password: formData.password,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || 'Đăng ký tài khoản thất bại.');
        return;
      }

      // Tài khoản mới mặc định chưa có Hồ sơ Doanh nghiệp -> xóa cache cũ (nếu có) và gắn cảnh báo vào Thông báo
      try {
        localStorage.removeItem('h2_business_tenant_profile');
        const { ensureBusinessProfileNotification } = await import('@/utils/notificationStore');
        ensureBusinessProfileNotification();
      } catch {}

      toast.success(data.message || 'Đăng ký thành công! Vui lòng chờ Admin phê duyệt quyền trước khi đăng nhập.');
      setTimeout(() => {
        router.push('/login');
      }, 900);
    } catch {
      toast.error('Không thể kết nối tới máy chủ. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#1C1613] text-[#FAF7F2] relative flex flex-col">
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, rgba(154, 52, 18, 0.45), transparent 45%), radial-gradient(circle at 80% 80%, rgba(21, 128, 61, 0.25), transparent 45%)',
        }}
      />

      {/* Top bar */}
      <header className="relative z-10 border-b border-[#342924] bg-[#1C1613]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="w-9 h-9 rounded-xl bg-[#9A3412] border border-amber-500/30 flex items-center justify-center text-[#FAF7F2]">
              <Coffee className="w-5 h-5" />
            </span>
            <span className="font-extrabold text-lg tracking-tight text-[#FAF7F2]">
              H2 MilkTea <span className="text-[#D97706]">&amp; Roastery</span>
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-stone-300 hover:text-white px-3 py-2 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Trang chủ
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#FAF7F2] bg-[#2A211D] hover:bg-[#3A2E29] border border-[#4A3B34] px-4 py-2 rounded-xl transition-colors"
            >
              Đăng nhập
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-8 items-center">
          {/* Left Pitch */}
          <div className="lg:col-span-6 space-y-6 hidden lg:block">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#2A211D] border border-[#3E312B] text-amber-300 text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Tài khoản Trải nghiệm Hệ thống POS/ERP
            </span>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
              Khởi tạo tài khoản nhân sự trong <span className="text-[#D97706]">30 giây</span>
            </h1>
            <p className="text-stone-300 text-sm leading-relaxed">
              Tài khoản mới được xác thực qua mã mời cửa hàng và đồng bộ Supabase Auth ở trạng thái Chờ duyệt để Quản trị viên cấp đúng quyền vận hành RBAC.
            </p>
            <ul className="space-y-3 text-sm text-stone-200">
              {[
                'Bảo vệ phân quyền RBAC chặt chẽ ngay từ bước khởi tạo tài khoản',
                'Yêu cầu mã mời nội bộ từ Quản trị viên hoặc Quản lý cửa hàng',
                'Admin sẽ cấp đúng vai trò Thu ngân, Pha chế KDS hoặc Quản lý trên /nhanvien',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-6 w-full max-w-md mx-auto">
            <Card className="bg-[#FAF7F2] text-[#1C1613] shadow-2xl rounded-2xl border border-[#E7E0D6] overflow-hidden">
              <CardContent className="p-6 sm:p-8">
                <div className="mb-6 text-center">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-900/10 text-[#9A3412] text-[11px] font-bold uppercase tracking-wider mb-2">
                    <UserPlus className="w-3.5 h-3.5" />
                    Đăng ký tài khoản mới
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#1C1613]">
                    Tạo tài khoản H2 MilkTea
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 mt-1">
                    Nhập thông tin cơ bản để bắt đầu sử dụng hệ thống
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-fullName" className="text-xs sm:text-sm font-bold text-stone-800 flex items-center">
                      <User className="w-4 h-4 mr-1.5 text-[#9A3412]" />
                      Họ và tên <span className="text-red-500 ml-1">*</span>
                    </Label>
                    <Input
                      id="reg-fullName"
                      name="fullName"
                      type="text"
                      required
                      autoFocus
                      placeholder="VD: Nguyễn Minh Anh…"
                      className="h-11 bg-white border-stone-300 rounded-xl focus:ring-[#9A3412]"
                      value={formData.fullName}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-username" className="text-xs sm:text-sm font-bold text-stone-800 flex items-center">
                      <User className="w-4 h-4 mr-1.5 text-[#9A3412]" />
                      Tên đăng nhập <span className="text-red-500 ml-1">*</span>
                    </Label>
                    <Input
                      id="reg-username"
                      name="username"
                      type="text"
                      required
                      autoComplete="username"
                      placeholder="Không dấu, viết liền (VD: minhanh01)…"
                      className="h-11 bg-white border-stone-300 rounded-xl focus:ring-[#9A3412]"
                      value={formData.username}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-email" className="text-xs sm:text-sm font-bold text-stone-800 flex items-center">
                        <Mail className="w-3.5 h-3.5 mr-1.5 text-[#9A3412]" />
                        Email (tuỳ chọn)
                      </Label>
                      <Input
                        id="reg-email"
                        name="email"
                        type="email"
                        placeholder="email@gmail.com"
                        className="h-10 bg-white border-stone-300 rounded-xl text-sm"
                        value={formData.email}
                        onChange={handleChange}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-phone" className="text-xs sm:text-sm font-bold text-stone-800 flex items-center">
                        <Phone className="w-3.5 h-3.5 mr-1.5 text-[#9A3412]" />
                        Số điện thoại
                      </Label>
                      <Input
                        id="reg-phone"
                        name="phone"
                        type="tel"
                        placeholder="09xxxxxxxx"
                        className="h-10 bg-white border-stone-300 rounded-xl text-sm"
                        value={formData.phone}
                        onChange={handleChange}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-inviteCode" className="text-xs sm:text-sm font-bold text-stone-800 flex items-center">
                      <ShieldCheck className="w-4 h-4 mr-1.5 text-[#9A3412]" />
                      Mã mời cửa hàng <span className="text-red-500 ml-1">*</span>
                    </Label>
                    <Input
                      id="reg-inviteCode"
                      name="inviteCode"
                      type="text"
                      required
                      placeholder="Nhập mã mời nội bộ do Admin cung cấp…"
                      className="h-10 bg-white border-stone-300 rounded-xl text-sm"
                      value={formData.inviteCode}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-password" className="text-xs sm:text-sm font-bold text-stone-800 flex items-center">
                      <Lock className="w-4 h-4 mr-1.5 text-[#9A3412]" />
                      Mật khẩu <span className="text-red-500 ml-1">*</span>
                    </Label>
                    <div className="relative">
                      <Input
                        id="reg-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        placeholder="Tối thiểu 6 ký tự…"
                        className="h-11 pr-11 bg-white border-stone-300 rounded-xl focus:ring-[#9A3412]"
                        value={formData.password}
                        onChange={handleChange}
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-400 hover:text-stone-700"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-confirm" className="text-xs sm:text-sm font-bold text-stone-800 flex items-center">
                      <Lock className="w-4 h-4 mr-1.5 text-[#9A3412]" />
                      Nhập lại mật khẩu <span className="text-red-500 ml-1">*</span>
                    </Label>
                    <Input
                      id="reg-confirm"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      placeholder="Nhập lại mật khẩu…"
                      className="h-11 bg-white border-stone-300 rounded-xl focus:ring-[#9A3412]"
                      value={formData.confirmPassword}
                      onChange={handleChange}
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-[#9A3412] hover:bg-[#7C2D12] text-white rounded-xl py-3.5 text-base font-bold shadow-md mt-2"
                  >
                    {loading ? (
                      <span className="flex items-center justify-center gap-2">
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Đang tạo tài khoản…
                      </span>
                    ) : (
                      <span className="flex items-center justify-center gap-2">
                        <UserPlus className="w-4 h-4" />
                        Đăng ký tài khoản
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    )}
                  </Button>
                </form>

                <div className="mt-6 pt-4 border-t border-stone-200 text-center text-xs sm:text-sm text-stone-600">
                  Đã có tài khoản?{' '}
                  <Link href="/login" className="font-bold text-[#9A3412] hover:text-[#7C2D12] underline underline-offset-2">
                    Đăng nhập ngay
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
