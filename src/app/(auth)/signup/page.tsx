'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import Link from 'next/link';

export default function SignupPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [usn, setUsn] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const supabase = createClient();

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResendMessage(null);

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedUsn = usn.trim().toUpperCase();

    if (!/^1GA[0-9A-Z]{7}$/.test(normalizedUsn)) {
      setError('Please enter a valid USN in the format 1GAXXXXXXX (e.g., 1GA24CS194).');
      setLoading(false);
      return;
    }

    const emailRedirectTo = `${window.location.origin}/auth/callback?next=/participant/dashboard`;

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        emailRedirectTo,
        data: {
          full_name: fullName.trim(),
          usn: normalizedUsn,
        },
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }

    // Supabase returns an empty identities array when an email is already registered
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      setError('An account with this email already exists. Please sign in or use Forgot Password.');
      setLoading(false);
      return;
    }

    // If "Confirm email" is disabled in Supabase, a session is returned immediately
    if (data.session) {
      router.push('/participant/dashboard');
      router.refresh();
      return;
    }

    setSuccess(true);
    setLoading(false);
  };

  const handleResendConfirmation = async () => {
    setResending(true);
    setResendMessage(null);
    setError(null);
    const { error: resendErr } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/participant/dashboard`,
      },
    });
    if (resendErr) {
      setError(resendErr.message);
    } else {
      setResendMessage('Confirmation email resent! Check your inbox and spam folder.');
    }
    setResending(false);
  };

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-16">
      <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-5 sm:p-8 space-y-6 shadow-[0_20px_50px_rgba(15,23,42,0.24)]">
        <div className="space-y-1">
          <h1 className="text-2xl font-serif font-bold text-[#191B20]">
            Create your account
          </h1>
          <p className="text-xs text-[#686C75]">
            Join CampusConnect to register for events or organize student clubs.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C]">
            {error}
          </div>
        )}

        {success ? (
          <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] space-y-3">
            <p className="font-semibold">Confirmation email sent!</p>
            <p>
              We sent a verification link to <span className="font-semibold">{email.trim().toLowerCase()}</span>. Click the link in your inbox (or spam folder) to activate your account.
            </p>
            {resendMessage && (
              <p className="font-medium text-[#1F5E40]">{resendMessage}</p>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                isLoading={resending}
                onClick={handleResendConfirmation}
              >
                Resend Email
              </Button>
              <Link
                href="/login/participant"
                className="font-semibold text-[#3457D5] hover:underline"
              >
                Go to Sign In &rarr;
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSignUp} className="space-y-4">
            <Input
              id="fullName"
              type="text"
              label="Full Name"
              placeholder="Alex Rivers"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />

            <Input
              id="usn"
              type="text"
              label="USN (1GAXXXXXXX)"
              placeholder="1GA24CS194"
              value={usn}
              onChange={(e) => setUsn(e.target.value.toUpperCase())}
              maxLength={10}
              pattern="1GA[0-9A-Za-z]{7}"
              title="Enter your 10-character GAT USN starting with 1GA (e.g. 1GA24CS194)"
              required
            />

            <Input
              id="email"
              type="email"
              label="Email Address (Personal or College)"
              placeholder="name@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Input
              id="password"
              type="password"
              label="Password (min 6 characters)"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />

            <Button type="submit" variant="primary" isLoading={loading} className="w-full">
              Register Account
            </Button>
          </form>
        )}

        <div className="pt-4 border-t border-[#E5E4DF] text-center text-xs text-[#686C75]">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-[#3457D5] hover:underline">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
