'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Calendar, Compass, LayoutDashboard, User, Shield, Users, LogOut, Building2, RotateCcw, IndianRupee, CreditCard, QrCode } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { useEffect, useMemo, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { UserRole } from '@/types/database';

export function Navigation() {
  const pathname = usePathname();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [role, setRole] = useState<UserRole>('participant');
  const [loading, setLoading] = useState(true);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let isMounted = true;

    async function loadUser() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const currentUser = session?.user || null;
        if (!isMounted) return;
        setUser(currentUser);
        if (currentUser) {
          const metaRole = currentUser.user_metadata?.role as UserRole | undefined;
          const cachedRole = typeof window !== 'undefined'
            ? (sessionStorage.getItem(`cc_nav_role_${currentUser.id}`) as UserRole | null)
            : null;

          if (metaRole) {
            setRole(metaRole);
          } else if (cachedRole) {
            setRole(cachedRole);
          } else {
            const { data: prof } = await supabase
              .from('profiles')
              .select('role')
              .eq('id', currentUser.id)
              .maybeSingle();
            if (prof?.role && isMounted) {
              setRole(prof.role as UserRole);
              if (typeof window !== 'undefined') {
                sessionStorage.setItem(`cc_nav_role_${currentUser.id}`, prof.role);
              }
            }
          }
        }
      } catch (err) {
        console.error('Error fetching user', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadUser();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
      if (session?.user?.user_metadata?.role) {
        setRole(session.user.user_metadata.role as UserRole);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    window.location.href = '/';
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E5E4DF] bg-[#F7F6F2]/95 backdrop-blur-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="w-8 h-8 rounded bg-[#3457D5] flex items-center justify-center text-white font-bold text-sm tracking-tight shadow-sm">
              GAT
            </span>
            <div className="flex flex-col">
              <span className="font-semibold text-base tracking-tight text-[#191B20] leading-none">
                Campus<span className="text-[#3457D5]">Connect</span>
              </span>
              <span className="text-[10px] uppercase font-semibold text-[#686C75] tracking-wider mt-0.5">
                Global Academy of Technology
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
            <Link
              href="/events"
              className={cn(
                'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                pathname.startsWith('/events') ? 'text-[#3457D5]' : 'text-[#686C75]'
              )}
            >
              <Compass className="w-4 h-4" />
              Discover Events
            </Link>

            <Link
              href="/clubs"
              className={cn(
                'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                pathname.startsWith('/clubs') ? 'text-[#3457D5]' : 'text-[#686C75]'
              )}
            >
              <Building2 className="w-4 h-4" />
              Campus Clubs
            </Link>

            {user && role === 'participant' && (
              <Link
                href="/participant/dashboard"
                className={cn(
                  'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                  pathname.startsWith('/participant') ? 'text-[#3457D5]' : 'text-[#686C75]'
                )}
              >
                <Calendar className="w-4 h-4" />
                My Passes
              </Link>
            )}

            {user && role === 'club' && (
              <>
                <Link
                  href="/club/dashboard"
                  className={cn(
                    'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                    (pathname === '/club' || pathname === '/club/dashboard') || pathname.startsWith('/dashboard/events')
                      ? 'text-[#3457D5]'
                      : 'text-[#686C75]'
                  )}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  Club Studio
                </Link>

                <Link
                  href="/club/payments"
                  className={cn(
                    'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                    pathname.startsWith('/club/payments') ? 'text-[#3457D5]' : 'text-[#686C75]'
                  )}
                >
                  <CreditCard className="w-4 h-4" />
                  Payments
                </Link>

                <Link
                  href="/club/refunds"
                  className={cn(
                    'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                    pathname.startsWith('/club/refunds') ? 'text-[#3457D5]' : 'text-[#686C75]'
                  )}
                >
                  <RotateCcw className="w-4 h-4" />
                  Refunds
                </Link>
              </>
            )}

            {user && role === 'admin' && (
              <>
                <Link
                  href="/admin/dashboard"
                  className={cn(
                    'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                    pathname === '/admin/dashboard' || pathname.startsWith('/admin/clubs')
                      ? 'text-[#3457D5]'
                      : 'text-[#686C75]'
                  )}
                >
                  <Shield className="w-4 h-4" />
                  Admin Console
                </Link>

                <Link
                  href="/admin/users"
                  className={cn(
                    'transition-colors hover:text-[#3457D5] flex items-center gap-1.5',
                    pathname.startsWith('/admin/users') ? 'text-[#3457D5]' : 'text-[#686C75]'
                  )}
                >
                  <Users className="w-4 h-4" />
                  Users
                </Link>
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {loading ? (
            <div className="w-20 h-8 bg-[#E5E4DF]/50 rounded animate-pulse" />
          ) : user ? (
            <div className="flex items-center gap-2.5">
              <Link
                href="/profile"
                className={cn(
                  'text-xs font-medium text-[#191B20] hover:text-[#3457D5] flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors',
                  pathname === '/profile'
                    ? 'bg-white text-[#3457D5] font-semibold shadow-xs'
                    : 'hover:bg-white'
                )}
                title="My Profile"
              >
                <span
                  className={cn(
                    'text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded font-mono',
                    role === 'admin'
                      ? 'bg-[#FEF7EB] text-[#A96818] border border-[#FCE1B6]'
                      : role === 'club'
                      ? 'bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]'
                      : 'bg-[#E9EDFF] text-[#3457D5] border border-[#C5D5FA]'
                  )}
                >
                  {role === 'admin' ? 'Admin' : role === 'club' ? 'Club Lead' : 'Student'}
                </span>
                <span className="text-xs text-[#191B20] hidden sm:inline max-w-[120px] truncate font-medium">
                  Profile
                </span>
              </Link>
              <button
                suppressHydrationWarning
                onClick={handleSignOut}
                className="text-xs font-medium text-[#686C75] hover:text-[#B43C3C] flex items-center gap-1 transition-colors px-2 py-1 rounded hover:bg-white"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="text-xs font-semibold uppercase tracking-wider text-[#191B20] hover:text-[#3457D5] px-3 py-1.5 transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px] transition-colors"
              >
                Join Campus
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
