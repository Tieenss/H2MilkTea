'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Save,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { DatePicker } from '@/components/ui/DatePicker';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { toast } from 'sonner';
import authUtils from '@/utils/authUtils';
import {
  ensureBusinessProfileNotification,
  resolveBusinessProfileNotification,
} from '@/utils/notificationStore';

interface UserData {
  username: string;
  password?: string;
  'Họ và Tên': string;
  'Chức vụ': string;
  'Phòng': string;
  'Email': string;
  'Image': string;
  'Phân quyền': string;
  'Quyền View': string;
  'Số điện thoại': string;
  'Địa chỉ': string;
  'Ngày sinh': string;
  'Ngày vào làm': string;
  'Ghi chú': string;
  [key: string]: unknown;
}

interface FormData {
  'Họ và Tên': string;
  'Chức vụ': string;
  'Phòng': string;
  'Email': string;
  'Image': string;
  'Quyền View': string;
  'Số điện thoại': string;
  'Địa chỉ': string;
  'Ngày sinh': string;
  'Ngày vào làm': string;
  'Ghi chú': string;
}

interface PasswordData {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const ProfileSkeleton = () => (
  <div className="max-w-3xl mx-auto py-4 space-y-6 animate-pulse">
    <div className="flex items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-slate-800">
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-stone-200 dark:bg-slate-800" />
        <div className="space-y-2">
          <div className="h-5 w-36 rounded bg-stone-200 dark:bg-slate-800" />
          <div className="h-3.5 w-24 rounded bg-stone-200/80 dark:bg-slate-800/80" />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="h-9 w-28 rounded-lg bg-stone-200 dark:bg-slate-800" />
        <div className="h-9 w-24 rounded-lg bg-stone-200 dark:bg-slate-800" />
      </div>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="space-y-2">
          <div className="h-3.5 w-24 rounded bg-stone-200 dark:bg-slate-800" />
          <div className="h-10 w-full rounded-lg bg-stone-200/70 dark:bg-slate-800/70" />
        </div>
      ))}
    </div>
  </div>
);

const ProfilePage: React.FC = () => {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'account' | 'store'>('account');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [changePassword, setChangePassword] = useState(false);
  const [copiedTenant, setCopiedTenant] = useState(false);

  const [businessProfile, setBusinessProfile] = useState({
    businessName: '',
    brandName: '',
    taxCode: '',
    businessAddress: '',
    legalRepresentative: '',
    businessHotline: '',
    invoiceEmail: '',
    tenantId: 'STORE-H2-VN01',
    isolationMode: 'Row-Level Security (RLS) - Phân vùng độc lập',
  });
  const [editingBusiness, setEditingBusiness] = useState(false);

  const isBusinessProfileMissing =
    !businessProfile.businessName.trim() ||
    !businessProfile.brandName.trim() ||
    !businessProfile.taxCode.trim() ||
    !businessProfile.legalRepresentative.trim();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [birthDate, setBirthDate] = useState<Date | undefined>(undefined);
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const dropZoneRef = useRef<HTMLDivElement>(null);

  const [formData, setFormData] = useState<FormData>({
    'Họ và Tên': '',
    'Chức vụ': '',
    'Phòng': '',
    'Email': '',
    'Image': '',
    'Quyền View': '',
    'Số điện thoại': '',
    'Địa chỉ': '',
    'Ngày sinh': '',
    'Ngày vào làm': '',
    'Ghi chú': '',
  });

  const [passwordData, setPasswordData] = useState<PasswordData>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem('h2_business_tenant_profile');
      if (saved) {
        setBusinessProfile((prev) => ({ ...prev, ...JSON.parse(saved) }));
      }
    } catch (e) {
      console.warn('Lỗi đọc hồ sơ cửa hàng:', e);
    }
  }, []);

  const parseDate = (dateString: string): Date | undefined => {
    if (!dateString) return undefined;
    try {
      if (dateString.includes('/')) {
        const [day, month, year] = dateString.split('/');
        return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
      }
      if (dateString.includes('-')) {
        return new Date(dateString);
      }
      return new Date(dateString);
    } catch {
      return undefined;
    }
  };

  const formatDateToString = (date: Date | undefined): string => {
    if (!date) return '';
    return format(date, 'dd/MM/yyyy', { locale: vi });
  };

  useEffect(() => {
    const fetchUserData = async () => {
      try {
        setLoading(true);
        const localUser = authUtils.getUserData();
        if (!localUser || !localUser.username) {
          toast.error('Phiên đăng nhập đã hết hạn');
          router.push('/login');
          return;
        }

        const response = await authUtils.getNhanVienById(localUser.username);
        if (!response || !Array.isArray(response) || response.length === 0) {
          throw new Error('Không tìm thấy thông tin người dùng');
        }

        const user = response[0] as UserData;
        setUserData(user);
        setFormData({
          'Họ và Tên': user['Họ và Tên'] || '',
          'Chức vụ': user['Chức vụ'] || '',
          'Phòng': user['Phòng'] || '',
          'Email': user['Email'] || '',
          'Image': user['Image'] || '',
          'Quyền View': user['Quyền View'] || '',
          'Số điện thoại': user['Số điện thoại'] || '',
          'Địa chỉ': user['Địa chỉ'] || '',
          'Ngày sinh': user['Ngày sinh'] || '',
          'Ngày vào làm': user['Ngày vào làm'] || '',
          'Ghi chú': user['Ghi chú'] || '',
        });
        setBirthDate(parseDate(user['Ngày sinh']));
        setStartDate(parseDate(user['Ngày vào làm']));
        setImagePreview(user['Image'] || '');
      } catch (error) {
        console.error('Error fetching user data:', error);
        toast.error('Không thể tải thông tin tài khoản');
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [router]);

  const handleSaveBusinessProfile = () => {
    try {
      localStorage.setItem('h2_business_tenant_profile', JSON.stringify(businessProfile));
      setEditingBusiness(false);
      if (
        businessProfile.businessName.trim() &&
        businessProfile.brandName.trim() &&
        businessProfile.taxCode.trim() &&
        businessProfile.legalRepresentative.trim()
      ) {
        resolveBusinessProfileNotification();
        toast.success('Đã lưu hồ sơ cửa hàng');
      } else {
        ensureBusinessProfileNotification();
        toast.warning('Đã lưu tạm. Hãy bổ sung đủ tên đơn vị, thương hiệu, MST và người đại diện.');
      }
    } catch {
      toast.error('Không thể lưu hồ sơ cửa hàng');
    }
  };

  const handleBirthDateChange = (date: Date | undefined) => {
    setBirthDate(date);
    setFormData((prev) => ({ ...prev, 'Ngày sinh': formatDateToString(date) }));
  };

  const handleStartDateChange = (date: Date | undefined) => {
    setStartDate(date);
    setFormData((prev) => ({ ...prev, 'Ngày vào làm': formatDateToString(date) }));
  };

  const handleImageUpload = async (file: File) => {
    if (!file) return;
    try {
      const reader = new FileReader();
      reader.onloadend = () => setImagePreview(reader.result as string);
      reader.readAsDataURL(file);

      setImageFile(file);
      const toastId = toast.loading('Đang tải ảnh lên...');
      const result = await authUtils.uploadImage(file);

      if (result && result.success && result.url) {
        setFormData((prev) => ({ ...prev, Image: result.url }));
        setImagePreview(result.url);
        toast.success('Đã tải ảnh đại diện', { id: toastId });
      } else {
        throw new Error('Không thể lấy URL ảnh');
      }
    } catch (error) {
      console.error('Error uploading image:', error);
      toast.error('Lỗi tải ảnh: ' + (error as Error).message);
      setImagePreview(userData?.['Image'] || '');
    }
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = authUtils.validateImage(file);
    if (!validation.isValid) {
      toast.error(validation.errors.join('\n'));
      return;
    }
    await handleImageUpload(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const validation = authUtils.validateImage(file);
    if (!validation.isValid) {
      toast.error(validation.errors.join('\n'));
      return;
    }
    handleImageUpload(file);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setPasswordData((prev) => ({ ...prev, [name]: value }));
  };

  const validateForm = (): string[] => {
    const errors: string[] = [];
    if (!formData['Họ và Tên'].trim()) errors.push('Họ và tên không được để trống');
    if (!formData['Email'].trim()) errors.push('Email không được để trống');
    if (formData['Số điện thoại'] && !/^[0-9+\-\s()]+$/.test(formData['Số điện thoại'])) {
      errors.push('Số điện thoại không hợp lệ');
    }
    if (formData['Email'] && !/\S+@\S+\.\S+/.test(formData['Email'])) {
      errors.push('Email không hợp lệ');
    }
    return errors;
  };

  const handleSubmit = async () => {
    if (isSubmitting || !userData) return;
    try {
      setIsSubmitting(true);
      const errors = validateForm();
      if (errors.length > 0) {
        toast.error(errors.join('\n'));
        return;
      }

      let imageUrl = formData['Image'];
      if (imageFile) {
        const uploadToast = toast.loading('Đang tải ảnh lên...');
        try {
          const uploadResult = await authUtils.uploadImage(imageFile);
          if (uploadResult.success) {
            imageUrl = uploadResult.url;
            toast.success('Đã tải ảnh lên', { id: uploadToast });
          }
        } catch (error) {
          console.error('Image upload error:', error);
          toast.error('Không tải được ảnh mới, vẫn tiếp tục lưu thông tin khác', { id: uploadToast });
        }
      }

      const updatedData: UserData = {
        ...userData,
        ...formData,
        Image: imageUrl,
        username: userData.username,
        'Phân quyền': userData['Phân quyền'],
      };
      delete updatedData.password;

      const result = await authUtils.updateNhanVien(userData.username, updatedData);
      if (!Array.isArray(result) && result.success) {
        authUtils.saveAuthData(updatedData);
        toast.success('Đã lưu thay đổi');
        setEditing(false);
        setImageFile(null);
        setUserData(updatedData);
      } else {
        throw new Error((!Array.isArray(result) && result.message) || 'Cập nhật thất bại');
      }
    } catch (error) {
      console.error('Update profile error:', error);
      toast.error('Lưu thất bại: ' + ((error as Error).message || 'Lỗi không xác định'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordSubmit = async () => {
    if (isChangingPassword || !userData) return;

    if (!passwordData.currentPassword) {
      toast.error('Vui lòng nhập mật khẩu hiện tại');
      return;
    }
    if (!passwordData.newPassword || passwordData.newPassword.length < 6) {
      toast.error('Mật khẩu mới phải có ít nhất 6 ký tự');
      return;
    }
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast.error('Mật khẩu xác nhận không khớp');
      return;
    }

    try {
      setIsChangingPassword(true);
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: userData.username,
          currentPassword: passwordData.currentPassword,
          newPassword: passwordData.newPassword,
          confirmPassword: passwordData.confirmPassword,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Đổi mật khẩu thất bại');
      }

      const updatedUser = { ...userData };
      delete updatedUser.password;
      authUtils.saveAuthData(updatedUser);
      setUserData(updatedUser);
      toast.success('Đã đổi mật khẩu');
      setChangePassword(false);
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error) {
      console.error('Password change error:', error);
      toast.error((error as Error).message || 'Đổi mật khẩu thất bại');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleCancel = () => {
    if (!userData) return;
    setEditing(false);
    setImageFile(null);
    setImagePreview(userData['Image'] || '');
    setFormData({
      'Họ và Tên': userData['Họ và Tên'] || '',
      'Chức vụ': userData['Chức vụ'] || '',
      'Phòng': userData['Phòng'] || '',
      'Email': userData['Email'] || '',
      'Image': userData['Image'] || '',
      'Quyền View': userData['Quyền View'] || '',
      'Số điện thoại': userData['Số điện thoại'] || '',
      'Địa chỉ': userData['Địa chỉ'] || '',
      'Ngày sinh': userData['Ngày sinh'] || '',
      'Ngày vào làm': userData['Ngày vào làm'] || '',
      'Ghi chú': userData['Ghi chú'] || '',
    });
    setBirthDate(parseDate(userData['Ngày sinh']));
    setStartDate(parseDate(userData['Ngày vào làm']));
  };

  if (loading) {
    return <ProfileSkeleton />;
  }

  const roleLabel = userData?.['Phân quyền'] || 'Nhân viên';
  const viewPermissions = (formData['Quyền View'] || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="max-w-3xl mx-auto py-2 sm:py-4 space-y-6">
      {/* Header định danh gọn — không lặp thông tin, không thẻ thống kê thừa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200 dark:border-slate-800">
        <div className="flex items-center gap-4 min-w-0">
          <div
            ref={dropZoneRef}
            onDragEnter={(e) => {
              if (!editing) return;
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragOver={(e) => {
              if (!editing) return;
              e.preventDefault();
            }}
            onDragLeave={(e) => {
              if (!editing) return;
              if (!dropZoneRef.current?.contains(e.relatedTarget as Node)) {
                setIsDragging(false);
              }
            }}
            onDrop={(e) => {
              if (!editing) return;
              handleDrop(e);
            }}
            className="relative group shrink-0"
          >
            <Avatar className="w-16 h-16 border border-stone-200 dark:border-slate-700">
              <AvatarImage
                src={imagePreview || formData['Image']}
                alt={formData['Họ và Tên'] || userData?.username || 'Avatar'}
                className="object-cover"
              />
              <AvatarFallback className="bg-theme-soft text-theme-primary text-xl font-semibold">
                {formData['Họ và Tên']?.[0]?.toUpperCase() ||
                  userData?.username?.[0]?.toUpperCase() ||
                  'U'}
              </AvatarFallback>
            </Avatar>

            {editing && (
              <label
                className={`absolute inset-0 rounded-full flex items-center justify-center cursor-pointer transition-opacity ${
                  isDragging
                    ? 'bg-theme-primary/80 opacity-100'
                    : 'bg-black/45 opacity-0 group-hover:opacity-100'
                }`}
                title="Đổi ảnh đại diện (PNG, JPG tối đa 5MB)"
              >
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageChange}
                  disabled={isSubmitting}
                />
                <Camera className="w-5 h-5 text-white" />
              </label>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-semibold text-slate-900 dark:text-white truncate">
                {formData['Họ và Tên'] || userData?.username}
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-stone-200/80 dark:border-slate-700">
                {roleLabel}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              @{userData?.username}
              {formData['Chức vụ'] ? ` · ${formData['Chức vụ']}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setChangePassword(true)}
            className="h-9"
          >
            <KeyRound className="w-4 h-4 mr-1.5" />
            Đổi mật khẩu
          </Button>

          {activeTab === 'account' ? (
            editing ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCancel}
                  disabled={isSubmitting}
                  className="h-9"
                >
                  Hủy
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                  className="h-9 bg-theme-primary hover:opacity-90 text-white"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                      Đang lưu
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-1.5" />
                      Lưu thay đổi
                    </>
                  )}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => setEditing(true)}
                className="h-9 bg-theme-primary hover:opacity-90 text-white"
              >
                <Pencil className="w-4 h-4 mr-1.5" />
                Chỉnh sửa
              </Button>
            )
          ) : editingBusiness ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditingBusiness(false)}
                className="h-9"
              >
                Hủy
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSaveBusinessProfile}
                className="h-9 bg-theme-primary hover:opacity-90 text-white"
              >
                <Save className="w-4 h-4 mr-1.5" />
                Lưu hồ sơ
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => setEditingBusiness(true)}
              className="h-9 bg-theme-primary hover:opacity-90 text-white"
            >
              <Pencil className="w-4 h-4 mr-1.5" />
              Chỉnh sửa
            </Button>
          )}
        </div>
      </div>

      {/* Chuyển tab gọn giữa Tài khoản cá nhân & Hồ sơ cửa hàng */}
      <div className="flex items-center gap-1 border-b border-stone-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('account')}
          className={`px-3.5 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
            activeTab === 'account'
              ? 'border-theme-primary text-slate-900 dark:text-white'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          Tài khoản cá nhân
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('store')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
            activeTab === 'store'
              ? 'border-theme-primary text-slate-900 dark:text-white'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <span>Hồ sơ cửa hàng</span>
          {isBusinessProfileMissing && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-amber-500"
              title="Chưa điền đủ thông tin cửa hàng"
            />
          )}
        </button>
      </div>

      {/* TAB 1: TÀI KHOẢN CÁ NHÂN */}
      {activeTab === 'account' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-stone-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-6">
          {editing && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nhấp hoặc kéo thả ảnh trực tiếp vào ảnh đại diện phía trên để thay đổi (PNG, JPG tối đa 5MB).
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Họ và tên <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="name"
                name="Họ và Tên"
                value={formData['Họ và Tên']}
                onChange={handleInputChange}
                disabled={!editing || isSubmitting}
                placeholder="Nhập họ và tên"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Email <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="email"
                name="Email"
                type="email"
                value={formData['Email']}
                onChange={handleInputChange}
                disabled={!editing || isSubmitting}
                placeholder="email@example.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="phone" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Số điện thoại
              </Label>
              <Input
                id="phone"
                name="Số điện thoại"
                type="tel"
                value={formData['Số điện thoại']}
                onChange={handleInputChange}
                disabled={!editing || isSubmitting}
                placeholder="Nhập số điện thoại"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="position" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Chức vụ
              </Label>
              <Input
                id="position"
                name="Chức vụ"
                value={formData['Chức vụ']}
                onChange={handleInputChange}
                disabled={!editing || isSubmitting}
                placeholder="Ví dụ: Quản lý ca, Thu ngân"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="department" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Bộ phận
              </Label>
              <Input
                id="department"
                name="Phòng"
                value={formData['Phòng']}
                onChange={handleInputChange}
                disabled={!editing || isSubmitting}
                placeholder="Ví dụ: Quầy pha chế, Vận hành"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="birthDate" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Ngày sinh
              </Label>
              <DatePicker
                date={birthDate}
                onDateChange={handleBirthDateChange}
                disabled={!editing || isSubmitting}
                placeholder="Chọn ngày sinh"
                showMonthYearPicker={true}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="startDate" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Ngày vào làm
              </Label>
              <DatePicker
                date={startDate}
                onDateChange={handleStartDateChange}
                disabled={!editing || isSubmitting}
                placeholder="Chọn ngày vào làm"
                showMonthYearPicker={true}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="address" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Địa chỉ
              </Label>
              <Input
                id="address"
                name="Địa chỉ"
                value={formData['Địa chỉ']}
                onChange={handleInputChange}
                disabled={!editing || isSubmitting}
                placeholder="Nhập địa chỉ liên hệ"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="notes" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Ghi chú
              </Label>
              <Textarea
                id="notes"
                name="Ghi chú"
                value={formData['Ghi chú']}
                onChange={handleInputChange}
                disabled={!editing || isSubmitting}
                className="resize-none"
                rows={2}
                placeholder="Ghi chú thêm (nếu có)"
              />
            </div>
          </div>

          {/* Danh sách quyền truy cập hiển thị gọn, dễ đọc thay vì input bị cắt chữ */}
          {viewPermissions.length > 0 && (
            <div className="pt-4 border-t border-stone-100 dark:border-slate-800 space-y-2">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Phạm vi truy cập ({viewPermissions.length} mục)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {viewPermissions.map((perm) => (
                  <span
                    key={perm}
                    className="inline-flex items-center px-2.5 py-1 rounded-md text-xs bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HỒ SƠ CỬA HÀNG */}
      {activeTab === 'store' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-stone-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Thông tin đơn vị kinh doanh
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dùng cho hóa đơn bán hàng và chứng từ của cửa hàng.
            </p>
          </div>

          {isBusinessProfileMissing && !editingBusiness && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200">
              <span>Chưa điền đủ tên đơn vị, thương hiệu, mã số thuế và người đại diện.</span>
              <button
                type="button"
                onClick={() => setEditingBusiness(true)}
                className="font-semibold underline shrink-0 cursor-pointer"
              >
                Cập nhật
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Tên doanh nghiệp / Hộ kinh doanh
              </Label>
              <Input
                value={businessProfile.businessName}
                disabled={!editingBusiness}
                onChange={(e) =>
                  setBusinessProfile({ ...businessProfile, businessName: e.target.value })
                }
                placeholder="Tên pháp nhân kinh doanh"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Tên thương hiệu hiển thị
              </Label>
              <Input
                value={businessProfile.brandName}
                disabled={!editingBusiness}
                onChange={(e) =>
                  setBusinessProfile({ ...businessProfile, brandName: e.target.value })
                }
                placeholder="Tên in trên hóa đơn"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Mã số thuế / Số ĐKKD
              </Label>
              <Input
                value={businessProfile.taxCode}
                disabled={!editingBusiness}
                onChange={(e) =>
                  setBusinessProfile({ ...businessProfile, taxCode: e.target.value })
                }
                placeholder="Nhập mã số thuế"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Người đại diện
              </Label>
              <Input
                value={businessProfile.legalRepresentative}
                disabled={!editingBusiness}
                onChange={(e) =>
                  setBusinessProfile({
                    ...businessProfile,
                    legalRepresentative: e.target.value,
                  })
                }
                placeholder="Họ và tên người đại diện"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Hotline chăm sóc khách hàng
              </Label>
              <Input
                value={businessProfile.businessHotline}
                disabled={!editingBusiness}
                onChange={(e) =>
                  setBusinessProfile({ ...businessProfile, businessHotline: e.target.value })
                }
                placeholder="Số điện thoại cửa hàng"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Email nhận hóa đơn
              </Label>
              <Input
                value={businessProfile.invoiceEmail}
                disabled={!editingBusiness}
                onChange={(e) =>
                  setBusinessProfile({ ...businessProfile, invoiceEmail: e.target.value })
                }
                placeholder="ketoan@example.com"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Địa chỉ kinh doanh
              </Label>
              <Input
                value={businessProfile.businessAddress}
                disabled={!editingBusiness}
                onChange={(e) =>
                  setBusinessProfile({ ...businessProfile, businessAddress: e.target.value })
                }
                placeholder="Địa chỉ cửa hàng / trụ sở"
              />
            </div>
          </div>

          {/* Mã định danh cửa hàng gọn 1 dòng thay cho hộp đen Multi-Tenant */}
          <div className="pt-4 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Mã cửa hàng:{' '}
              <code className="font-mono font-medium text-slate-800 dark:text-slate-200 bg-stone-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                {businessProfile.tenantId}
              </code>
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(businessProfile.tenantId);
                setCopiedTenant(true);
                toast.success('Đã sao chép mã cửa hàng');
                setTimeout(() => setCopiedTenant(false), 1800);
              }}
              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
            >
              {copiedTenant ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Đã sao chép
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Sao chép
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Hộp thoại Đổi mật khẩu gọn sạch */}
      <Dialog open={changePassword} onOpenChange={setChangePassword}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Đổi mật khẩu</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="currentPassword" className="text-xs font-medium">
                Mật khẩu hiện tại <span className="text-rose-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="currentPassword"
                  name="currentPassword"
                  type={showPassword ? 'text' : 'password'}
                  className="pr-9"
                  value={passwordData.currentPassword}
                  onChange={handlePasswordChange}
                  disabled={isChangingPassword}
                  placeholder="Nhập mật khẩu hiện tại"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="newPassword" className="text-xs font-medium">
                Mật khẩu mới <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="newPassword"
                name="newPassword"
                type={showPassword ? 'text' : 'password'}
                value={passwordData.newPassword}
                onChange={handlePasswordChange}
                disabled={isChangingPassword}
                placeholder="Tối thiểu 6 ký tự"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword" className="text-xs font-medium">
                Xác nhận mật khẩu mới <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                value={passwordData.confirmPassword}
                onChange={handlePasswordChange}
                disabled={isChangingPassword}
                placeholder="Nhập lại mật khẩu mới"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setChangePassword(false);
                setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
              }}
              disabled={isChangingPassword}
            >
              <X className="w-4 h-4 mr-1.5" />
              Hủy
            </Button>
            <Button
              type="button"
              onClick={handlePasswordSubmit}
              disabled={isChangingPassword}
              className="bg-theme-primary hover:opacity-90 text-white"
            >
              {isChangingPassword ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Đang lưu
                </>
              ) : (
                'Cập nhật mật khẩu'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ProfilePage;
