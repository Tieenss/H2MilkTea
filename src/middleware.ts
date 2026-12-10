import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import {
  VALID_UI_ROUTES,
  PUBLIC_UI_ROUTES,
  canAccessUiRoute,
  isPublicUiRoute,
} from '@/lib/auth/rbac';

async function resolveMiddlewareStaffProfile(
  user: { id: string; email?: string | null; user_metadata?: Record<string, any> },
  supabaseUserClient: ReturnType<typeof createServerClient>
): Promise<{ username: string; role: string; jobTitle: string; viewPermissions: string; pendingApproval: boolean }> {
  const emailLower = String(user.email || '').toLowerCase().trim();
  const emailPrefix = emailLower.includes('@') ? emailLower.split('@')[0] : emailLower;
  const metaUsername = String(user.user_metadata?.username || '').trim();
  const lookupUsername = (metaUsername || emailPrefix).replace(/[,()]/g, '').toLowerCase();
  const cleanEmail = emailLower.replace(/[,()]/g, '');

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const queryClient =
    url && serviceRoleKey
      ? createSupabaseClient(url, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : supabaseUserClient;

  let dsnvRow: any = null;
  if (lookupUsername || cleanEmail) {
    try {
      const orFilters = [
        lookupUsername ? `username.ilike.${lookupUsername}` : '',
        cleanEmail ? `Email.ilike.${cleanEmail}` : '',
      ]
        .filter(Boolean)
        .join(',');

      if (orFilters) {
        const { data } = await queryClient
          .from('DSNV')
          .select('"Phân quyền", "Quyền View", "Chức vụ", username')
          .or(orFilters)
          .maybeSingle();
        if (data) dsnvRow = data;
      }
    } catch {
      // Nếu không truy vấn được DSNV trên Edge -> fallback sang user_metadata đã ký JWT
    }
  }

  return {
    username: String(dsnvRow?.username || metaUsername || emailPrefix || '').trim(),
    role: String(dsnvRow?.['Phân quyền'] || user.user_metadata?.role || 'Nhân viên').trim(),
    jobTitle: String(dsnvRow?.['Chức vụ'] || user.user_metadata?.jobTitle || '').trim(),
    viewPermissions: String(dsnvRow?.['Quyền View'] || user.user_metadata?.viewPermissions || '').trim(),
    pendingApproval: user.user_metadata?.pending_approval === true,
  };
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').toLowerCase();
  const isDoAnHost = host.includes('doan') || process.env.NEXT_PUBLIC_IS_DOAN === 'true';

  if (isDoAnHost) {
    const doanAssetMap: Record<string, string> = {
      '/favicon.ico': '/favicon-doan.ico',
      '/icon.png': '/icon-doan.png',
      '/icon-192.png': '/icon-doan-192.png',
      '/icon-512.png': '/icon-doan-512.png',
      '/apple-touch-icon.png': '/apple-touch-icon-doan.png',
      '/apple-icon.png': '/apple-touch-icon-doan.png',
      '/logo-h2.png': '/logo-h2-doan.png',
      '/manifest.json': '/manifest-doan.json',
    };
    if (doanAssetMap[pathname]) {
      return NextResponse.rewrite(new URL(doanAssetMap[pathname], request.url));
    }
  }

  // 1. Quản lý Correlation ID cho truy vết lỗi
  const correlationId = request.headers.get('x-correlation-id') || crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-correlation-id', correlationId);

  // Đối với các API endpoints: chuyển tiếp với correlation-id (mỗi API route tự kiểm tra getAuthenticatedStaff & RBAC)
  if (pathname.startsWith('/api')) {
    const response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
    response.headers.set('x-correlation-id', correlationId);
    return response;
  }

  // Kiểm tra route có tồn tại không (ngoại trừ static files)
  const isStaticFile = pathname.startsWith('/_next') || pathname.includes('.');

  if (!isStaticFile && !VALID_UI_ROUTES.includes(pathname)) {
    const notFoundRes = NextResponse.rewrite(new URL('/not-found', request.url));
    notFoundRes.headers.set('x-correlation-id', correlationId);
    return notFoundRes;
  }

  if (isStaticFile) {
    const staticRes = NextResponse.next({
      request: { headers: requestHeaders },
    });
    staticRes.headers.set('x-correlation-id', correlationId);
    return staticRes;
  }

  let response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  // 2. Xác thực phiên thực bằng @supabase/ssr createServerClient (bỏ qua cookie authToken/staffUser giả)
  let authenticatedUser: { id: string; email?: string | null; user_metadata?: Record<string, any> } | null = null;
  let supabaseUserClient: ReturnType<typeof createServerClient> | null = null;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseAnonKey) {
    supabaseUserClient = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    });

    try {
      const {
        data: { user },
      } = await supabaseUserClient.auth.getUser();
      if (user) {
        authenticatedUser = user;
      }
    } catch {
      authenticatedUser = null;
    }
  }

  // 3. Chống redirect loop khi client đẩy về login với ?returnUrl=... / ?logout=1 / ?expired=...
  const hasClientRedirectParam =
    request.nextUrl.searchParams.has('returnUrl') ||
    request.nextUrl.searchParams.has('logout') ||
    request.nextUrl.searchParams.has('expired');

  if ((pathname === '/' || pathname === '/login' || pathname === '/register') && authenticatedUser && !hasClientRedirectParam) {
    const redirectRes = NextResponse.redirect(new URL('/dashboard', request.url));
    redirectRes.headers.set('x-correlation-id', correlationId);
    return redirectRes;
  }

  if ((pathname === '/login' || pathname === '/') && hasClientRedirectParam) {
    response.cookies.delete('authToken');
    response.cookies.delete('staffUser');
    response.headers.set('x-correlation-id', correlationId);
    return response;
  }

  // 4. Route công khai (Landing, Login, Register, Not-Found, Customer QR /order/*)
  const isPublic = PUBLIC_UI_ROUTES.includes(pathname) || isPublicUiRoute(pathname);
  if (isPublic) {
    response.headers.set('x-correlation-id', correlationId);
    return response;
  }

  // 5. Chưa đăng nhập hợp lệ -> chuyển hướng về /login (kèm xóa cookie giả nếu có)
  if (!authenticatedUser || !supabaseUserClient) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('returnUrl', pathname);
    const loginRes = NextResponse.redirect(loginUrl);
    loginRes.cookies.delete('authToken');
    loginRes.cookies.delete('staffUser');
    loginRes.headers.set('x-correlation-id', correlationId);
    return loginRes;
  }

  // 6. Kiểm tra Phân quyền RBAC & Quyền View ngay tại Middleware (ROLE_ROUTE_GUARD)
  const staffProfile = await resolveMiddlewareStaffProfile(authenticatedUser, supabaseUserClient);

  if (staffProfile.pendingApproval) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('pending', '1');
    const pendingRes = NextResponse.redirect(loginUrl);
    pendingRes.headers.set('x-correlation-id', correlationId);
    return pendingRes;
  }

  const access = canAccessUiRoute(
    pathname,
    staffProfile.role,
    staffProfile.viewPermissions,
    staffProfile.username,
    staffProfile.jobTitle
  );

  if (!access.allowed) {
    const fallbackUrl = new URL('/dashboard', request.url);
    fallbackUrl.searchParams.set('forbidden', '1');
    fallbackUrl.searchParams.set('from', pathname);
    const forbiddenRes = NextResponse.redirect(fallbackUrl);
    forbiddenRes.headers.set('x-correlation-id', correlationId);
    return forbiddenRes;
  }

  response.headers.set('x-correlation-id', correlationId);
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|_vercel).*)',
  ],
};
