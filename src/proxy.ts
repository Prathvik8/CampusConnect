import { type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/club/:path*',
    '/participant/:path*',
    '/dashboard/:path*',
    '/check-in/:path*',
    '/profile',
    '/change-password',
  ],
};
