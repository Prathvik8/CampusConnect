'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Calendar, Compass, LayoutDashboard, User, Shield, Users, LogOut, Building2, RotateCcw, IndianRupee, CreditCard, QrCode, Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { useEffect, useMemo, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { UserRole } from '@/types/database';

export function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [role, setRole] = useState<UserRole>('participant');
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let isMounted = true;

    async function syncUserRole(currentUser: SupabaseUser | null) {
      if (!currentUser) {
        if (isMounted) {
          setUser(null);
          setRole('participant');
        }
        return;
      }

      if (isMounted) setUser(currentUser);

      // Optimistic initial hint while awaiting authoritative DB role
      const cachedRole =
        typeof window !== 'undefined'
          ? (sessionStorage.getItem(`cc_nav_role_${currentUser.id}`) as UserRole | null)
          : null;
      const metaRole = currentUser.user_metadata?.role as UserRole | undefined;
      if (isMounted) {
        setRole(cachedRole || metaRole || 'participant');
      }

      // Always verify authoritative role from profiles table (never trust stale metadata alone)
      try {
        const { data: prof, error: profErr } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', currentUser.id)
          .maybeSingle();

        if (!profErr && isMounted) {
          const resolvedRole = ((prof?.role as UserRole) || 'participant');
          setRole(resolvedRole);
          if (typeof window !== 'undefined') {
            sessionStorage.setItem(`cc_nav_role_${currentUser.id}`, resolvedRole);
          }
        }
      } catch (err) {
        console.error('Error fetching profile role', err);
      }
    }

    async function loadUser() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!isMounted) return;
        await syncUserRole(session?.user || null);
      } catch (err) {
        console.error('Error fetching user', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadUser();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncUserRole(session?.user || null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const handleSignOut = async () => {
    if (typeof window !== 'undefined' && user?.id) {
      sessionStorage.removeItem(`cc_nav_role_${user.id}`);
    }
    setUser(null);
    setRole('participant');
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E5E4DF] bg-[#F7F6F2]/95 backdrop-blur-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-4 sm:gap-8 min-w-0">
          <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2 sm:gap-2.5 group min-w-0">
            <img
              src="/images/gat-logo.png"
              alt="Global Academy of Technology Logo"
              decoding="async"
              className="h-8 sm:h-9 w-auto rounded-[4px] bg-white p-0.5 border border-[#E5E4DF] object-contain shrink-0 shadow-xs"
            />
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-sm sm:text-base tracking-tight text-[#191B20] leading-none truncate">
                Campus<span className="text-[#3457D5]">Connect</span>
              </span>
              <span className="text-[10px] uppercase font-semibold text-[#686C75] tracking-wider mt-0.5 hidden sm:block">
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

        <div className="flex items-center gap-2 sm:gap-3">
          {loading ? (
            <div className="w-20 h-8 bg-[#E5E4DF]/50 rounded animate-pulse" />
          ) : user ? (
            <div className="flex items-center gap-2 sm:gap-2.5">
              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  'text-xs font-medium text-[#191B20] hover:text-[#3457D5] flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded transition-colors',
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
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="text-xs font-semibold uppercase tracking-wider text-[#191B20] hover:text-[#3457D5] px-2.5 sm:px-3 py-1.5 transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                onClick={() => setMobileMenuOpen(false)}
                className="hidden sm:inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px] transition-colors"
              >
                Join Campus
              </Link>
            </div>
          )}

          {/* Mobile Menu Toggle for normal users (guests and students) */}
          {(!user || role === 'participant') && (
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-[6px] border border-[#E5E4DF] bg-white text-[#191B20] hover:bg-[#F7F6F2] transition-colors"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Navigation Drawer for normal users */}
      {mobileMenuOpen && (!user || role === 'participant') && (
        <div className="md:hidden border-t border-[#E5E4DF] bg-[#F7F6F2] px-4 py-3 space-y-1 shadow-md">
          <Link
            href="/events"
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              'flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 rounded-[6px] text-sm font-medium transition-colors',
              pathname.startsWith('/events')
                ? 'bg-white text-[#3457D5] font-semibold'
                : 'text-[#191B20] hover:bg-white'
            )}
          >
            <Compass className="w-4 h-4 text-[#3457D5]" />
            Discover Events
          </Link>

          <Link
            href="/clubs"
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              'flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 rounded-[6px] text-sm font-medium transition-colors',
              pathname.startsWith('/clubs')
                ? 'bg-white text-[#3457D5] font-semibold'
                : 'text-[#191B20] hover:bg-white'
            )}
          >
            <Building2 className="w-4 h-4 text-[#3457D5]" />
            Campus Clubs
          </Link>

          {user && role === 'participant' && (
            <>
              <Link
                href="/participant/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  'flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 rounded-[6px] text-sm font-medium transition-colors',
                  pathname.startsWith('/participant')
                    ? 'bg-white text-[#3457D5] font-semibold'
                    : 'text-[#191B20] hover:bg-white'
                )}
              >
                <Calendar className="w-4 h-4 text-[#3457D5]" />
                My Passes
              </Link>
              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  'flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 rounded-[6px] text-sm font-medium transition-colors',
                  pathname === '/profile'
                    ? 'bg-white text-[#3457D5] font-semibold'
                    : 'text-[#191B20] hover:bg-white'
                )}
              >
                <User className="w-4 h-4 text-[#3457D5]" />
                Profile Settings
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleSignOut();
                }}
                className="w-full flex items-center gap-2.5 min-h-[44px] px-3 py-2.5 rounded-[6px] text-sm font-medium text-[#B43C3C] hover:bg-[#FDF0F0] transition-colors mt-1 border-t border-[#E5E4DF]/70"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </>
          )}

          {!user && (
            <div className="pt-2 mt-2 border-t border-[#E5E4DF] grid grid-cols-2 gap-2">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center min-h-[44px] py-2.5 rounded-[6px] border border-[#E5E4DF] bg-white text-xs font-semibold uppercase tracking-wider text-[#191B20]"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center min-h-[44px] py-2.5 rounded-[6px] bg-[#3457D5] text-xs font-semibold uppercase tracking-wider text-white"
              >
                Join Campus
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
