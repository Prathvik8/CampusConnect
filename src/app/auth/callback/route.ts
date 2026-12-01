import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { EmailOtpType } from '@supabase/supabase-js';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const rawNext = searchParams.get('next') ?? '/';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    const errUrl = new URL('/reset-password', origin);
    errUrl.searchParams.set('error', error.message || 'Invalid or expired recovery link.');
    return NextResponse.redirect(errUrl);
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    const errUrl = new URL('/reset-password', origin);
    errUrl.searchParams.set('error', error.message || 'Invalid or expired recovery link.');
    return NextResponse.redirect(errUrl);
  }

  const errUrl = new URL('/reset-password', origin);
  errUrl.searchParams.set('error', 'Missing verification token. Please request a new password reset link.');
  return NextResponse.redirect(errUrl);
}
