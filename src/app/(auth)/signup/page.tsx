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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const supabase = createClient();

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
      },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      setSuccess(true);
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-16">
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 sm:p-8 space-y-6 shadow-xs">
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
          <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] space-y-2">
            <p className="font-semibold">Account created successfully!</p>
            <p>
              Please check your email to verify your address if email confirmation is enabled, or proceed to sign in.
            </p>
            <Link
              href="/login"
              className="inline-block mt-2 font-semibold text-[#3457D5] hover:underline"
            >
              Go to Sign In &rarr;
            </Link>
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
