import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/types/database';
import { verifySessionFast } from '@/lib/supabase/auth-fast';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const path = request.nextUrl.pathname;

  const isAdminRoute = path === '/admin' || path.startsWith('/admin/');
  const isClubRoute = (path === '/club' || path.startsWith('/club/')) || path.startsWith('/check-in');
  const isParticipantRoute = path === '/participant' || path.startsWith('/participant/');
  const isDashboardRoute = path === '/dashboard' || path.startsWith('/dashboard/');
  const isProfileRoute = path === '/profile';
  const isProtectedRoute = isAdminRoute || isClubRoute || isParticipantRoute || isDashboardRoute || isProfileRoute;

  // FAST-PATH: For public routes, completely skip auth network requests in middleware!
  // This eliminates 25+ second middleware delays on public pages.
  if (!isProtectedRoute) {
    return supabaseResponse;
  }

  // Check if request has any Supabase auth cookies
  const cookies = request.cookies.getAll();
  const hasAuthCookie = cookies.some(
    (c) => (c.name.startsWith('sb-') || c.name.includes('supabase')) && Boolean(c.value)
  );

  // If visiting any protected dashboard without auth cookies, redirect immediately (0ms delay)
  if (!hasAuthCookie) {
    if (isAdminRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login/admin';
      return NextResponse.redirect(url);
    }
    if (isClubRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login/club';
      return NextResponse.redirect(url);
    }
    if (isParticipantRoute || isDashboardRoute || isProfileRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  const supabase = createServerClient<Database, 'public'>(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const user = await verifySessionFast(supabase);

  // If token is invalid or expired
  if (!user) {
    if (isAdminRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login/admin';
      return NextResponse.redirect(url);
    }
    if (isClubRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login/club';
      return NextResponse.redirect(url);
    }
    if (isParticipantRoute || isDashboardRoute || isProfileRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  // Enforce mandatory password change on first login before accessing protected routes
  if (user.user_metadata?.must_change_password === true && path !== '/change-password') {
    const url = request.nextUrl.clone();
    url.pathname = '/change-password';
    url.searchParams.set('next', path);
    return NextResponse.redirect(url);
  }

  // Check authoritative profile role (cached 60s in-memory) rather than trusting potentially stale metadata
  const roleCache = ((globalThis as any).__ccProxyRoleCache ??= new Map<
    string,
    { role: string; exp: number }
  >()) as Map<string, { role: string; exp: number }>;

  let role = '';
  const cached = roleCache.get(user.id);
  if (cached && cached.exp > Date.now()) {
    role = cached.role;
  } else {
    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      role = profile?.role || (user.user_metadata?.role as string) || 'participant';
      roleCache.set(user.id, { role, exp: Date.now() + 60_000 });
    } catch {
      role = (user.user_metadata?.role as string) || 'participant';
    }
  }

  // 1. Admin route protection
  if (isAdminRoute && role !== 'admin') {
    const url = request.nextUrl.clone();
    url.pathname = role === 'club' ? '/club/dashboard' : '/participant/dashboard';
    return NextResponse.redirect(url);
  }

  // 2. Club route protection
  if (isClubRoute) {
    if (role !== 'club' && role !== 'admin') {
      const url = request.nextUrl.clone();
      url.pathname = '/participant/dashboard';
      return NextResponse.redirect(url);
    }
  }

  // 3. Handle dashboard subroutes
  if (path === '/dashboard' || path === '/dashboard/') {
    const url = request.nextUrl.clone();
    if (role === 'admin') url.pathname = '/admin/dashboard';
    else if (role === 'club') url.pathname = '/club/dashboard';
    else url.pathname = '/participant/dashboard';
    return NextResponse.redirect(url);
  }

  if (path === '/dashboard/registrations') {
    const url = request.nextUrl.clone();
    url.pathname = '/participant/dashboard';
    return NextResponse.redirect(url);
  }

  if (path === '/dashboard/organizations') {
    const url = request.nextUrl.clone();
    url.pathname = role === 'admin' ? '/admin/clubs' : '/club/dashboard';
    return NextResponse.redirect(url);
  }

  // Prevent regular participants from accessing event manager or analytics
  if ((path.startsWith('/dashboard/events') || path === '/dashboard/analytics') && role === 'participant') {
    const url = request.nextUrl.clone();
    url.pathname = '/participant/dashboard';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
