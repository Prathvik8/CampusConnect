'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import Link from 'next/link';
import { ArrowLeft, User } from 'lucide-react';

export default function ParticipantLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supabase = createClient();

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (authError) {
      setError(authError.message);
      setLoading(false);
      return;
    }

    if (data.user) {
      const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const nextUrl = params?.get('next');
      const targetUrl = nextUrl || '/participant/dashboard';

      if (data.user.user_metadata?.must_change_password) {
        router.push(`/change-password?next=${encodeURIComponent(targetUrl)}`);
        router.refresh();
        return;
      }

      router.push(targetUrl);
      router.refresh();
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-6 sm:py-16 space-y-5 sm:space-y-6">
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 backdrop-blur-md border border-white/60 text-xs uppercase font-semibold text-[#191B20] hover:bg-white transition-colors shadow-xs"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to portal options
      </Link>

      <div className="bg-white/80 backdrop-blur-xl border border-white/65 rounded-[12px] p-5 sm:p-8 space-y-6 shadow-[0_20px_50px_rgba(15,23,42,0.24)]">
        <div className="flex items-center gap-3 border-b border-[#E5E4DF] pb-4">
          <div className="w-10 h-10 rounded bg-[#E9EDFF] flex items-center justify-center text-[#3457D5]">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-serif font-bold text-[#191B20]">
              Participant Sign In
            </h1>
            <p className="text-xs text-[#686C75]">
              Access your attendee tickets, passes, and event history.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C]">
            {error}
          </div>
        )}

        <form onSubmit={handleSignIn} className="space-y-4">
          <Input
            id="email"
            type="email"
            label="Email Address"
            placeholder="name@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <div className="space-y-1.5">
            <Input
              id="password"
              type="password"
              label="Password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <div className="flex justify-end">
              <Link
                href="/forgot-password?portal=participant"
                className="text-xs font-medium text-[#3457D5] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button type="submit" variant="primary" isLoading={loading} className="w-full">
            Sign In to Attendee Portal
          </Button>
        </form>

        <div className="pt-4 border-t border-[#E5E4DF] text-center text-xs text-[#686C75]">
          New student participant?{' '}
          <Link href="/signup" className="font-semibold text-[#3457D5] hover:underline">
            Register here
          </Link>
        </div>
      </div>
    </div>
  );
}
