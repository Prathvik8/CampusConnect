'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { KeyRound, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get('error');
  const supabase = createClient();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasValidSession, setHasValidSession] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState('participant');
  const [error, setError] = useState<string | null>(urlError);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let mounted = true;

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if ((event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') && session?.user) {
        setHasValidSession(true);
        setUserEmail(session.user.email || '');
        setUserRole((session.user.user_metadata?.role as string) || 'participant');
        setError(null);
        setCheckingSession(false);
      }
    });

    async function verifySession() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!mounted) return;

      if (user) {
        setHasValidSession(true);
        setUserEmail(user.email || '');
        setUserRole((user.user_metadata?.role as string) || 'participant');
      } else if (!urlError) {
        setError('Your password reset link has expired or is invalid. Please request a new one.');
      }
      setCheckingSession(false);
    }

    verifySession();

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [supabase, urlError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9!@#$%^&*]/.test(newPassword)) {
      setError('Include uppercase, lowercase, and at least one number or special character.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
        data: {
          must_change_password: false,
        },
      });

      if (updateErr) {
        setError(updateErr.message);
        setLoading(false);
        return;
      }

      await supabase.auth.refreshSession();
      setSuccess(true);

      const fallbackDashboard =
        userRole === 'admin'
          ? '/admin/dashboard'
          : userRole === 'club'
          ? '/club/dashboard'
          : '/participant/dashboard';

      setTimeout(() => {
        router.push(fallbackDashboard);
        router.refresh();
      }, 1000);
    } catch (err: any) {
      setError(err?.message || 'Failed to reset password.');
      setLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-8 animate-pulse space-y-4">
          <div className="h-6 bg-[#F7F6F2] rounded w-2/3 mx-auto" />
          <div className="h-10 bg-[#F7F6F2] rounded" />
          <div className="h-10 bg-[#F7F6F2] rounded" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12 sm:py-16 space-y-6">
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 backdrop-blur-md border border-white/60 text-xs uppercase font-semibold text-[#191B20] hover:bg-white transition-colors shadow-xs"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
      </Link>

      <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-5 sm:p-8 space-y-6 shadow-[0_20px_50px_rgba(15,23,42,0.24)]">
        <div className="flex items-center gap-3 border-b border-[#E5E4DF] pb-4">
          <div className="w-10 h-10 rounded bg-[#E9EDFF] flex items-center justify-center text-[#3457D5]">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-serif font-bold text-[#191B20]">
              Reset Your Password
            </h1>
            {userEmail ? (
              <p className="text-xs text-[#686C75]">{userEmail}</p>
            ) : (
              <p className="text-xs text-[#686C75]">Choose a strong new password for your account.</p>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Password reset successfully! Redirecting to your dashboard...</span>
          </div>
        )}

        {!hasValidSession ? (
          <div className="space-y-3">
            <Link
              href="/forgot-password"
              className="w-full inline-flex items-center justify-center bg-[#3457D5] hover:bg-[#2643AA] text-white font-medium text-xs uppercase tracking-wider py-2.5 px-4 rounded-[4px] transition-colors"
            >
              Request a New Reset Link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              id="newPassword"
              type="password"
              label="New Password"
              placeholder="At least 8 characters (A-z, 0-9/symbol)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />

            <Input
              id="confirmPassword"
              type="password"
              label="Confirm New Password"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />

            <Button type="submit" variant="primary" isLoading={loading} disabled={success} className="w-full">
              Update Password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-md mx-auto px-4 py-16">
          <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-8 animate-pulse space-y-4">
            <div className="h-6 bg-[#F7F6F2] rounded w-2/3 mx-auto" />
            <div className="h-10 bg-[#F7F6F2] rounded" />
          </div>
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
