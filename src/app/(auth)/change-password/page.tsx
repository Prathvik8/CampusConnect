'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { KeyRound, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';

export default function ChangePasswordPage() {
  const router = useRouter();
  const supabase = createClient();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingUser, setCheckingUser] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isFirstLogin, setIsFirstLogin] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<string>('club');

  useEffect(() => {
    let mounted = true;
    async function loadSession() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!mounted) return;
      if (!user) {
        router.replace('/login');
        return;
      }
      setUserEmail(user.email || '');
      setIsFirstLogin(Boolean(user.user_metadata?.must_change_password));
      setUserRole((user.user_metadata?.role as string) || 'club');
      setCheckingUser(false);
    }
    loadSession();
    return () => {
      mounted = false;
    };
  }, [router, supabase]);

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

      // Refresh session so middleware and server components immediately receive updated JWT claims
      await supabase.auth.refreshSession();
      setSuccess(true);

      const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const nextUrl = params?.get('next');
      const fallbackDashboard =
        userRole === 'admin'
          ? '/admin/dashboard'
          : userRole === 'club'
          ? '/club/dashboard'
          : '/participant/dashboard';

      setTimeout(() => {
        router.push(nextUrl || fallbackDashboard);
        router.refresh();
      }, 900);
    } catch (err: any) {
      setError(err?.message || 'Failed to update password.');
      setLoading(false);
    }
  };

  if (checkingUser) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-8 animate-pulse space-y-4">
          <div className="h-6 bg-[#F7F6F2] rounded w-2/3 mx-auto" />
          <div className="h-10 bg-[#F7F6F2] rounded" />
          <div className="h-10 bg-[#F7F6F2] rounded" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-16 space-y-6">
      <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-5 sm:p-8 space-y-6 shadow-[0_20px_50px_rgba(15,23,42,0.24)]">
        <div className="flex items-center gap-3 border-b border-[#E5E4DF] pb-4">
          <div className="w-10 h-10 rounded bg-[#FEF7EB] flex items-center justify-center text-[#A96818]">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-serif font-bold text-[#191B20]">
              {isFirstLogin ? 'Set Your Permanent Password' : 'Update Password'}
            </h1>
            <p className="text-xs text-[#686C75]">
              {userEmail}
            </p>
          </div>
        </div>

        {isFirstLogin && (
          <div className="p-3 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-xs text-[#A96818] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>First-Time Login Security Check:</strong> You signed in with a temporary admin-issued password. Set a private permanent password to access your workspace.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Password updated! Redirecting to your dashboard...</span>
          </div>
        )}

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
            Save Permanent Password & Continue
          </Button>
        </form>
      </div>
    </div>
  );
}
