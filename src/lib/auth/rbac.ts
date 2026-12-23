export const VALID_UI_ROUTES: readonly string[] = [
  // Trang chủ và auth
  '/',
  '/login',
  '/register',
  '/privacy',
  '/dashboard',
  '/not-found',
  '/profile',
  '/receipt-settings',
  '/notifications',
  '/pos-hub',
  '/menu',
  '/reports',
  '/settings',
  '/settings/appearance',
  // POS & Bán hàng
  '/pos',
  '/orders',
  '/tables',
  '/kitchen',
  // Menu & Sản phẩm
  '/products',
  '/menu/products',
  '/menu/cauhinhnguyenlieu',
  '/menu/nguyenlieu',
  '/reports/customers',
  '/khachhang',
  // Quản lý kho nâng cao
  '/inventory',
  '/inventory/transactions',
  '/inventory/stocktake',
  '/inventory/suppliers',
  '/inventory/forecast',
  // Báo cáo & Thống kê
  '/reports/dashboard',
  '/reports/sales',
  '/reports/bestsellers',
  '/reports/products',
  '/reports/comprehensive',
  '/reports/staff',
  // Cài đặt hệ thống
  '/nhanvien',
  '/settingdata',
  '/settings/ai',
  '/settings/features',
  '/user-guide',
  // Customer QR Order (public)
  '/order',
  '/order/menu',
  '/order/cart',
  '/order/status',
];

export const PUBLIC_UI_ROUTES: readonly string[] = [
  '/',
  '/login',
  '/register',
  '/privacy',
  '/not-found',
  '/order',
];

export interface RouteGuardRule {
  prefix: string;
  /** Nếu đặt, yêu cầu vai trò nằm trong danh sách này kể cả khi Quyền View bị gán nhầm */
  allowedRoles: readonly string[];
  /** Các tên Quyền View tương ứng (nếu non-Admin/non-Manager cần có ít nhất 1 quyền) */
  requiredPermissions?: readonly string[];
  /** Chặn hẳn vai trò Bếp/Pha chế dù có trường hợp gán nhầm */
  denyKitchenOnly?: boolean;
}

const ADMIN_ROLES = ['admin', 'quản trị viên', 'quan tri vien', 'giám đốc', 'giam doc'] as const;
const MANAGER_ROLES = [...ADMIN_ROLES, 'quản lý', 'quan ly', 'manager'] as const;
const POS_STAFF_ROLES = [...MANAGER_ROLES, 'thu ngân', 'thu ngan', 'cashier', 'nhân viên', 'nhan vien', 'staff'] as const;
const KITCHEN_ROLES = [...MANAGER_ROLES, 'pha chế', 'pha che', 'barista', 'bếp', 'bep', 'kitchen', 'nhân viên', 'nhan vien', 'staff'] as const;

export const ROLE_ROUTE_GUARD: readonly RouteGuardRule[] = [
  // Báo cáo kinh doanh: Chỉ Admin / Giám đốc / Quản lý
  {
    prefix: '/reports',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: [
      'Báo cáo',
      'Dashboard tổng quan',
      'Báo cáo bán hàng',
      'Báo cáo món bán chạy',
      'Báo cáo sản phẩm',
      'Báo cáo nhân viên',
      'Báo cáo khách hàng',
      'Báo cáo tổng hợp',
    ],
  },
  // Quản lý nhân viên: Chỉ Admin / Giám đốc / Quản lý
  {
    prefix: '/nhanvien',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Quản lý nhân viên'],
  },
  // Cài đặt dữ liệu / Backup / Xóa DB: Chỉ Admin / Giám đốc / Quản lý
  {
    prefix: '/settingdata',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Cài đặt data'],
  },
  // Cài đặt chức năng & AI: Chỉ Admin / Giám đốc / Quản lý
  {
    prefix: '/settings/features',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Cài đặt chức năng'],
  },
  {
    prefix: '/settings/ai',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Cài đặt chatbot AI'],
  },
  {
    prefix: '/settings/appearance',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Giao diện & Font chữ'],
  },
  {
    prefix: '/settings',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Cài đặt', 'Cài đặt chức năng', 'Cài đặt chatbot AI', 'Giao diện & Font chữ'],
  },
  // Mẫu in: Admin / Quản lý
  {
    prefix: '/receipt-settings',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Cài đặt mẫu in'],
  },
  // Menu, BOM, Kho: Admin / Quản lý (hoặc nhân sự được cấp quyền kho rõ ràng)
  {
    prefix: '/menu/cauhinhnguyenlieu',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Cấu hình nguyên liệu'],
  },
  {
    prefix: '/menu/nguyenlieu',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Nguyên liệu'],
  },
  {
    prefix: '/menu/products',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Danh sách sản phẩm', 'Sản phẩm'],
  },
  {
    prefix: '/menu',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Menu & Sản phẩm', 'Thực đơn', 'Danh sách sản phẩm'],
  },
  {
    prefix: '/products',
    allowedRoles: MANAGER_ROLES,
    requiredPermissions: ['Danh sách sản phẩm', 'Sản phẩm'],
  },
  {
    prefix: '/inventory/transactions',
    allowedRoles: [...MANAGER_ROLES, 'thủ kho', 'thu kho'],
    requiredPermissions: ['Nhập/xuất kho'],
  },
  {
    prefix: '/inventory/stocktake',
    allowedRoles: [...MANAGER_ROLES, 'thủ kho', 'thu kho'],
    requiredPermissions: ['Kiểm kê kho'],
  },
  {
    prefix: '/inventory/suppliers',
    allowedRoles: [...MANAGER_ROLES, 'thủ kho', 'thu kho'],
    requiredPermissions: ['Nhà cung cấp'],
  },
  {
    prefix: '/inventory/forecast',
    allowedRoles: [...MANAGER_ROLES, 'thủ kho', 'thu kho'],
    requiredPermissions: ['Dự báo nhu cầu'],
  },
  {
    prefix: '/inventory',
    allowedRoles: [...MANAGER_ROLES, 'thủ kho', 'thu kho'],
    requiredPermissions: ['Quản lý kho', 'Nhập/xuất kho', 'Kiểm kê kho', 'Nhà cung cấp', 'Dự báo nhu cầu'],
  },
  // POS bán hàng: Chặn Pha chế; Nhân viên thường bắt buộc có quyền POS Bán hàng
  {
    prefix: '/pos-hub',
    allowedRoles: [...POS_STAFF_ROLES, 'pha chế', 'pha che', 'barista', 'bếp', 'bep', 'kitchen'],
    requiredPermissions: ['POS Bán hàng', 'Màn hình Bếp / Pha chế', 'Đơn hàng', 'Bàn'],
  },
  {
    prefix: '/pos',
    allowedRoles: POS_STAFF_ROLES,
    requiredPermissions: ['POS Bán hàng', 'Bán hàng POS', 'POS'],
    denyKitchenOnly: true,
  },
  {
    prefix: '/orders',
    allowedRoles: POS_STAFF_ROLES,
    requiredPermissions: ['Đơn hàng', 'POS Bán hàng'],
    denyKitchenOnly: true,
  },
  {
    prefix: '/tables',
    allowedRoles: POS_STAFF_ROLES,
    requiredPermissions: ['Bàn', 'Quản lý bàn', 'POS Bán hàng'],
    denyKitchenOnly: true,
  },
  {
    prefix: '/khachhang',
    allowedRoles: POS_STAFF_ROLES,
    requiredPermissions: ['Khách hàng', 'POS Bán hàng'],
    denyKitchenOnly: true,
  },
  // Bếp KDS: Pha chế / Quản lý / Admin hoặc nhân sự được cấp quyền KDS
  {
    prefix: '/kitchen',
    allowedRoles: KITCHEN_ROLES,
    requiredPermissions: ['Màn hình Bếp / Pha chế', 'Nhà bếp KDS', 'KDS'],
  },
];

export function normalizeRoleName(role?: string | null): string {
  return String(role || '').trim().toLowerCase();
}

export function isAdminRole(role?: string | null, username?: string | null): boolean {
  const r = normalizeRoleName(role);
  const u = normalizeRoleName(username);
  return ADMIN_ROLES.includes(r as any) || u === 'admin';
}

export function isManagerRole(role?: string | null, username?: string | null): boolean {
  const r = normalizeRoleName(role);
  return isAdminRole(role, username) || MANAGER_ROLES.includes(r as any);
}

const KITCHEN_KEYWORDS = ['pha chế', 'pha che', 'barista', 'bếp', 'bep', 'kitchen'] as const;
const CASHIER_KEYWORDS = ['thu ngân', 'thu ngan', 'cashier'] as const;

export function isKitchenOnlyRole(role?: string | null, jobTitle?: string | null): boolean {
  const r = normalizeRoleName(role);
  const j = normalizeRoleName(jobTitle);
  const roleMatches = Boolean(r) && KITCHEN_KEYWORDS.some((kw) => r === kw || r.includes(kw));
  const jobMatches = Boolean(j) && KITCHEN_KEYWORDS.some((kw) => j === kw || j.includes(kw));
  if (roleMatches) return true;
  // Nếu Phân quyền chỉ ghi chung "Nhân viên" nhưng Chức vụ là Bếp/Pha chế -> vẫn nhận diện là vai trò Bếp
  if ((r === '' || r === 'nhân viên' || r === 'nhan vien' || r === 'staff') && jobMatches) {
    return true;
  }
  return false;
}

export function isCashierRole(role?: string | null, jobTitle?: string | null): boolean {
  const r = normalizeRoleName(role);
  const j = normalizeRoleName(jobTitle);
  const roleMatches = Boolean(r) && CASHIER_KEYWORDS.some((kw) => r === kw || r.includes(kw));
  const jobMatches = Boolean(j) && CASHIER_KEYWORDS.some((kw) => j === kw || j.includes(kw));
  if (roleMatches) return true;
  if ((r === '' || r === 'nhân viên' || r === 'nhan vien' || r === 'staff') && jobMatches) {
    return true;
  }
  return false;
}

export function isPendingOrGuestRole(role?: string | null): boolean {
  const r = normalizeRoleName(role);
  return r === '' || r === 'khách' || r === 'chờ duyệt' || r === 'cho duyet' || r === 'pending';
}

export function parseViewPermissions(rawPermissions?: string | string[] | null): string[] {
  if (Array.isArray(rawPermissions)) {
    return rawPermissions.map((s) => String(s || '').trim()).filter(Boolean);
  }
  return String(rawPermissions || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isPublicUiRoute(pathname: string): boolean {
  return PUBLIC_UI_ROUTES.includes(pathname) || pathname.startsWith('/order');
}

export function findRouteGuardRule(pathname: string): RouteGuardRule | null {
  const cleanPath = pathname.split('?')[0];
  // Sắp xếp ưu tiên khớp prefix dài nhất trước
  const sortedRules = [...ROLE_ROUTE_GUARD].sort((a, b) => b.prefix.length - a.prefix.length);
  for (const rule of sortedRules) {
    if (cleanPath === rule.prefix || cleanPath.startsWith(`${rule.prefix}/`)) {
      return rule;
    }
  }
  return null;
}

function matchesAllowedRoles(
  allowedRoles: readonly string[],
  normalizedRole: string,
  jobTitle?: string | null
): boolean {
  if (allowedRoles.includes(normalizedRole)) return true;
  if (allowedRoles.includes('pha chế') && isKitchenOnlyRole(normalizedRole, jobTitle)) return true;
  if (allowedRoles.includes('thu ngân') && isCashierRole(normalizedRole, jobTitle)) return true;
  return false;
}

export function canAccessUiRoute(
  pathname: string,
  role?: string | null,
  rawPermissions?: string | string[] | null,
  username?: string | null,
  jobTitle?: string | null
): { allowed: boolean; reason?: string } {
  const cleanPath = pathname.split('?')[0];

  if (isPublicUiRoute(cleanPath)) {
    return { allowed: true };
  }

  if (isPendingOrGuestRole(role)) {
    return { allowed: false, reason: 'Tài khoản chưa được Quản trị viên phê duyệt quyền truy cập.' };
  }

  if (isAdminRole(role, username)) {
    return { allowed: true };
  }

  const rule = findRouteGuardRule(cleanPath);
  if (!rule) {
    // Các route chung sau đăng nhập như /dashboard, /profile, /notifications, /user-guide
    return { allowed: true };
  }

  const normalizedRole = normalizeRoleName(role);
  if (rule.denyKitchenOnly && isKitchenOnlyRole(normalizedRole, jobTitle)) {
    return { allowed: false, reason: `Vai trò "${jobTitle || role}" không được phép truy cập ${cleanPath}.` };
  }

  if (!matchesAllowedRoles(rule.allowedRoles, normalizedRole, jobTitle)) {
    return { allowed: false, reason: `Vai trò "${role}" không có quyền truy cập ${cleanPath}.` };
  }

  // Nếu là Quản lý -> được phép vào các route thuộc allowedRoles của Quản lý
  if (isManagerRole(normalizedRole, username)) {
    return { allowed: true };
  }

  // Nhân viên thường (Thu ngân / Pha chế / Nhân viên): Bắt buộc phải có Quyền View khớp với phân hệ
  if (rule.requiredPermissions && rule.requiredPermissions.length > 0) {
    const perms = parseViewPermissions(rawPermissions).map((p) => p.toLowerCase());
    const hasMatch = rule.requiredPermissions.some((reqPerm) => perms.includes(reqPerm.toLowerCase()));
    if (!hasMatch) {
      return {
        allowed: false,
        reason: `Tài khoản chưa được cấp Quyền View cho phân hệ ${cleanPath}.`,
      };
    }
  }

  return { allowed: true };
}

export interface ResolvedStaffAccess {
  username: string;
  role: string;
  jobTitle: string;
  isAdmin: boolean;
  isManager: boolean;
  isKitchenOnly: boolean;
  permissions: string[];
}

export function canOperatePos(access: ResolvedStaffAccess): boolean {
  if (access.isAdmin || access.isManager) return true;
  if (access.isKitchenOnly || isPendingOrGuestRole(access.role)) return false;

  const hasPosPerm = access.permissions.some((p) =>
    ['pos bán hàng', 'bán hàng pos', 'pos', 'đơn hàng'].includes(p.toLowerCase())
  );
  return isCashierRole(access.role, access.jobTitle) || hasPosPerm;
}

export async function resolveStaffAccess(
  supabase: any,
  staff: { id?: string; email?: string; user_metadata?: Record<string, any>; username?: string } | null
): Promise<ResolvedStaffAccess> {
  if (!staff) {
    return { username: '', role: 'Khách', jobTitle: '', isAdmin: false, isManager: false, isKitchenOnly: false, permissions: [] };
  }

  const emailLower = String(staff.email || '').toLowerCase().trim();
  const emailPrefix = emailLower.includes('@') ? emailLower.split('@')[0] : emailLower;
  const rawUsername = String(staff.user_metadata?.username || staff.username || emailPrefix || '').trim();
  const cleanUser = rawUsername.replace(/[,()]/g, '').toLowerCase();
  const cleanEmail = emailLower.replace(/[,()]/g, '');

  let dsnvRow: any = null;
  if (supabase && typeof supabase.from === 'function' && (cleanUser || cleanEmail)) {
    try {
      const orFilters = [
        cleanUser ? `username.ilike.${cleanUser}` : '',
        cleanEmail ? `Email.ilike.${cleanEmail}` : '',
      ]
        .filter(Boolean)
        .join(',');
      if (orFilters) {
        const res = await supabase
          .from('DSNV')
          .select('"Phân quyền", "Quyền View", "Chức vụ", username')
          .or(orFilters)
          .maybeSingle();
        if (res?.data && (res.data['Phân quyền'] || res.data.username)) {
          dsnvRow = res.data;
        }
      }
    } catch {
      // Fallback sang metadata khi mock test không mô phỏng đầy đủ DSNV
    }
  }

  const resolvedUsername = String(dsnvRow?.username || rawUsername).trim();
  const resolvedRole = String(
    dsnvRow?.['Phân quyền'] || staff.user_metadata?.role || (isAdminRole(undefined, resolvedUsername) ? 'Admin' : 'Nhân viên')
  ).trim();
  const resolvedJobTitle = String(
    dsnvRow?.['Chức vụ'] || staff.user_metadata?.jobTitle || ''
  ).trim();
  const resolvedPerms = parseViewPermissions(
    dsnvRow?.['Quyền View'] ?? staff.user_metadata?.viewPermissions
  );
  const isAdmin = isAdminRole(resolvedRole, resolvedUsername);
  const isManager = isManagerRole(resolvedRole, resolvedUsername);
  const isKitchenOnly = !isManager && isKitchenOnlyRole(resolvedRole, resolvedJobTitle);

  return {
    username: resolvedUsername,
    role: resolvedRole,
    jobTitle: resolvedJobTitle,
    isAdmin,
    isManager,
    isKitchenOnly,
    permissions: resolvedPerms,
  };
}

