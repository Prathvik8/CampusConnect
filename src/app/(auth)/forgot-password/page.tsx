'use client';

import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Mail, CheckCircle2, AlertCircle } from 'lucide-react';

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const portal = searchParams.get('portal');

  const backHref =
    portal === 'admin'
      ? '/login/admin'
      : portal === 'club'
      ? '/login/club'
      : portal === 'participant'
      ? '/login/participant'
      : '/login';

  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Please enter your registered email address.');
      return;
    }

    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo,
      });

      if (resetError) {
        setError(resetError.message);
        setLoading(false);
        return;
      }

      setSent(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to send password reset email. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 sm:py-16 space-y-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 backdrop-blur-md border border-white/60 text-xs uppercase font-semibold text-[#191B20] hover:bg-white transition-colors shadow-xs"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
      </Link>

      <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-5 sm:p-8 space-y-6 shadow-[0_20px_50px_rgba(15,23,42,0.24)]">
        <div className="flex items-center gap-3 border-b border-[#E5E4DF] pb-4">
          <div className="w-10 h-10 rounded bg-[#E9EDFF] flex items-center justify-center text-[#3457D5]">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-serif font-bold text-[#191B20]">
              Forgot Password
            </h1>
            <p className="text-xs text-[#686C75]">
              Enter your email to receive a password recovery link.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {sent ? (
          <div className="space-y-4">
            <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold mb-1">Reset link sent</p>
                <p>
                  If an account exists for <span className="font-semibold">{email.trim().toLowerCase()}</span>, we&apos;ve sent a password reset link. Please check your inbox and spam folder.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  setSent(false);
                  setEmail('');
                }}
              >
                Try another email
              </Button>
              <Link
                href={backHref}
                className="w-full inline-flex items-center justify-center bg-[#3457D5] hover:bg-[#2643AA] text-white font-medium text-xs uppercase tracking-wider py-2.5 px-4 rounded-[4px] transition-colors"
              >
                Return to Sign In
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              id="email"
              type="email"
              label="Registered Email Address"
              placeholder="name@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Button type="submit" variant="primary" isLoading={loading} className="w-full">
              Send Password Reset Link
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-md mx-auto px-4 py-16">
          <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-8 animate-pulse space-y-4">
            <div className="h-6 bg-[#F7F6F2] rounded w-1/2" />
            <div className="h-10 bg-[#F7F6F2] rounded" />
          </div>
        </div>
      }
    >
      <ForgotPasswordForm />
    </Suspense>
  );
}
