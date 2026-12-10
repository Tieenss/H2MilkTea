import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import dsnvDataFallback from '@/data/DSNV.json';
import {
  isAdminRole,
  isManagerRole,
  isPendingOrGuestRole,
  parseViewPermissions,
} from '@/lib/auth/rbac';
export { getSafeStaffUuid } from './uuid';

export function createAdminSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  return createSupabaseClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

interface DsnvStaffRow {
  username?: string;
  'Họ và Tên'?: string;
  'Chức vụ'?: string;
  'Phân quyền'?: string;
  'Quyền View'?: string;
  Email?: string;
}

const SAFE_DSNV_SELECT_COLUMNS = '"Phân quyền", "Quyền View", "Chức vụ", username, "Họ và Tên", Email';

function sanitizeFilterToken(val: string): string {
  return String(val || '').replace(/[,()]/g, '').trim();
}

async function findDsnvStaff(
  supabase: ReturnType<typeof createAdminSupabaseClient> | any,
  lookupUsername: string,
  emailLower: string
): Promise<DsnvStaffRow | null> {
  const cleanUser = sanitizeFilterToken(lookupUsername).toLowerCase();
  const cleanEmail = sanitizeFilterToken(emailLower).toLowerCase();

  if (supabase && (cleanUser || cleanEmail)) {
    try {
      const orFilters = [
        cleanUser ? `username.ilike.${cleanUser}` : '',
        cleanEmail ? `Email.ilike.${cleanEmail}` : '',
      ]
        .filter(Boolean)
        .join(',');

      if (orFilters) {
        const { data } = await supabase
          .from('DSNV')
          .select(SAFE_DSNV_SELECT_COLUMNS)
          .or(orFilters)
          .maybeSingle();
        if (data) return data as DsnvStaffRow;
      }
    } catch (err) {
      console.warn('Lỗi kiểm tra DSNV từ Supabase:', err);
    }
  }

  return (
    (dsnvDataFallback as DsnvStaffRow[]).find(
      (u) =>
        (cleanUser && u.username && u.username.toLowerCase() === cleanUser) ||
        (cleanEmail && u.Email && u.Email.toLowerCase() === cleanEmail)
    ) || null
  );
}

export async function getAuthenticatedStaff(
  cookieHeaderOrRequest: string | { headers?: { get?: (name: string) => string | null } } = ''
) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const cookieHeader =
    typeof cookieHeaderOrRequest === 'string'
      ? cookieHeaderOrRequest
      : cookieHeaderOrRequest?.headers?.get?.('cookie') || '';

  const cookiePairs = cookieHeader
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      const separator = entry.indexOf('=');
      if (separator < 1) return [];
      const rawValue = entry.slice(separator + 1);
      let value = rawValue;
      try {
        value = decodeURIComponent(rawValue);
      } catch {
        // Keep the raw cookie if it contains malformed escaping.
      }
      return [{ name: entry.slice(0, separator), value }];
    });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookiePairs,
      setAll: () => {},
    },
  });

  // P0 Security Fix (1.1): Chỉ chấp nhận phiên đã xác thực thực sự bởi Supabase Auth JWT.
  // Tuyệt đối không fallback sang cookie client không chữ ký (staffUser / authToken).
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const emailLower = String(user.email || '').toLowerCase().trim();
  const emailPrefix = emailLower.includes('@') ? emailLower.split('@')[0] : emailLower;
  const metaUsername = String(user.user_metadata?.username || '').toLowerCase().trim();
  const lookupUsername = metaUsername || emailPrefix;

  const dsnvRow = await findDsnvStaff(createAdminSupabaseClient(), lookupUsername, emailLower);

  const resolvedUsername = String(
    dsnvRow?.username || user.user_metadata?.username || emailPrefix || ''
  ).trim();
  const resolvedName = String(
    dsnvRow?.['Họ và Tên'] ||
      user.user_metadata?.name ||
      user.user_metadata?.full_name ||
      resolvedUsername ||
      user.email ||
      'Nhân viên'
  ).trim();
  const resolvedRole = String(
    dsnvRow?.['Phân quyền'] || user.user_metadata?.role || 'Nhân viên'
  ).trim();
  const resolvedJobTitle = String(
    dsnvRow?.['Chức vụ'] || user.user_metadata?.jobTitle || ''
  ).trim();
  const resolvedViewPermissions = String(dsnvRow?.['Quyền View'] || '').trim();

  // Chặn tài khoản đang ở trạng thái chờ duyệt hoặc chưa được kích hoạt quyền nhân sự
  if (isPendingOrGuestRole(resolvedRole) || user.user_metadata?.pending_approval === true) {
    return null;
  }

  return {
    id: user.id,
    email: user.email || dsnvRow?.Email || '',
    name: resolvedName,
    user_metadata: {
      ...(user.user_metadata || {}),
      username: resolvedUsername,
      name: resolvedName,
      fullName: resolvedName,
      role: resolvedRole,
      jobTitle: resolvedJobTitle,
      viewPermissions: resolvedViewPermissions,
    },
  };
}

export interface StaffRoleResult {
  role: string;
  isAdmin: boolean;
  isManager?: boolean;
  permissions?: string[];
  username?: string;
}

export async function getStaffRole(
  supabase: ReturnType<typeof createAdminSupabaseClient> | any,
  staff: { id: string; email?: string; user_metadata?: Record<string, any> } | null
): Promise<StaffRoleResult> {
  if (!staff || (!staff.email && !staff.user_metadata?.username)) {
    return { role: 'Khách', isAdmin: false, isManager: false, permissions: [], username: '' };
  }

  const emailLower = String(staff.email || '').toLowerCase().trim();
  const username = String(
    staff.user_metadata?.username || (emailLower.includes('@') ? emailLower.split('@')[0] : emailLower)
  )
    .toLowerCase()
    .trim();

  const dsnvUser = await findDsnvStaff(supabase, username, emailLower);
  if (dsnvUser) {
    const role = dsnvUser['Phân quyền'] || 'Nhân viên';
    const isAdmin = isAdminRole(role, dsnvUser.username);
    const isManager = isManagerRole(role, dsnvUser.username);
    const permissions = parseViewPermissions(dsnvUser['Quyền View']);
    return {
      role,
      isAdmin,
      isManager,
      permissions,
      username: dsnvUser.username || username,
    };
  }

  const metaRole = String(staff.user_metadata?.role || 'Nhân viên').trim();
  return {
    role: metaRole,
    isAdmin: isAdminRole(metaRole, username),
    isManager: isManagerRole(metaRole, username),
    permissions: parseViewPermissions(staff.user_metadata?.viewPermissions),
    username,
  };
}
