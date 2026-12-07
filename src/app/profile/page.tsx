import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { ProfileForm } from '@/components/profile/ProfileForm';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import { getRegistrationPaymentDetails, parseEventOperations, isEventCompleted } from '@/lib/eventOperationsHelper';
import Link from 'next/link';
import {
  User,
  Mail,
  Shield,
  Calendar,
  Ticket,
  Building2,
  CheckCircle2,
  ArrowRight,
  ExternalLink,
  QrCode,
  Sparkles,
  Award,
} from 'lucide-react';

export default async function ProfilePage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login?next=/profile');
  }

  const adminClient = createAdminClient();
  const hintRole = (user.user_metadata?.role || user.role) as 'admin' | 'club' | 'participant' | undefined;

  const participantSelectCols =
    'id, status, ticket_token_hash, registered_at, payment_status, amount_paid, currency, payment_id, order_id, events (id, title, category, venue, starts_at, ends_at, status, description, is_paid, price, organizations (name)), event_checkins (checked_in_at, gate_name)';

  // 1. Fetch profile, schema capabilities, and hinted role data in ONE parallel roundtrip
  const [{ data: profile }, caps, prefetchedPassesRes, prefetchedMembersRes] = await Promise.all([
    adminClient.from('profiles').select('id, full_name, role, created_at').eq('id', user.id).maybeSingle(),
    getSchemaCapabilities(adminClient),
    hintRole === 'participant'
      ? adminClient
          .from('registrations')
          .select(participantSelectCols)
          .eq('user_id', user.id)
          .eq('status', 'registered')
          .order('registered_at', { ascending: false })
          .limit(5)
      : Promise.resolve({ data: null }),
    hintRole === 'club'
      ? adminClient
          .from('organization_members')
          .select('role, status, organizations(id, name, slug, institution_name)')
          .eq('user_id', user.id)
      : Promise.resolve({ data: null }),
  ]);

  const role = (profile?.role as 'admin' | 'club' | 'participant') || 'participant';
  const fullName = profile?.full_name || user.user_metadata?.full_name || 'Campus Member';
  const email = user.email || '';
  const createdAt = profile?.created_at || user.created_at || new Date().toISOString();

  // Helper for checkin parsing
  const getCheckin = (reg: any) => {
    if (!reg.event_checkins) return null;
    if (Array.isArray(reg.event_checkins)) {
      return reg.event_checkins[0] || null;
    }
    return reg.event_checkins;
  };

  // 2. Use prefetched role context or fetch only when role differs from token metadata
  let studentPasses: any[] = [];
  let attendedCount = 0;

  let clubMemberships: any[] = [];
  let clubEventsCount = 0;

  if (role === 'participant') {
    if (prefetchedPassesRes.data) {
      studentPasses = prefetchedPassesRes.data;
    } else {
      const selectCols = caps.hasCustomResponses
        ? `id, status, ticket_token_hash, registered_at, payment_status, amount_paid, currency, payment_id, order_id, custom_responses, events (id, title, category, venue, starts_at, ends_at, status, description, is_paid, price, organizations (name)), event_checkins (checked_in_at, gate_name)`
        : participantSelectCols;

      const { data: passes } = await adminClient
        .from('registrations')
        .select(selectCols)
        .eq('user_id', user.id)
        .eq('status', 'registered')
        .order('registered_at', { ascending: false })
        .limit(5);

      studentPasses = passes || [];
    }
    attendedCount = studentPasses.filter((p) => Boolean(getCheckin(p))).length;
  } else if (role === 'club') {
    if (prefetchedMembersRes.data) {
      clubMemberships = prefetchedMembersRes.data;
    } else {
      const { data: memberRows } = await adminClient
        .from('organization_members')
        .select('role, status, organizations(id, name, slug, institution_name)')
        .eq('user_id', user.id);
      clubMemberships = memberRows || [];
    }

    const orgIds = clubMemberships.map((m: any) => m.organizations?.id).filter(Boolean);

    if (orgIds.length > 0) {
      const { count } = await adminClient
        .from('events')
        .select('*', { count: 'exact', head: true })
        .in('organization_id', orgIds);
      clubEventsCount = count || 0;
    }
  }

  // Get initial letters for avatar
  const initials = fullName
    .split(' ')
    .map((n: string) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'U';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      {/* Top Profile Hero Card */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xs">
        <div className="flex items-center gap-5">
          {/* Avatar */}
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-[#3457D5] to-[#2643AA] text-white flex items-center justify-center font-serif text-2xl font-bold shadow-xs shrink-0">
            {initials}
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20]">
                {fullName}
              </h1>
              <Badge
                variant={role === 'admin' ? 'warning' : role === 'club' ? 'success' : 'default'}
              >
                {role === 'admin' ? 'Administrator' : role === 'club' ? 'Club Lead' : 'Student'}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[#686C75] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" /> {email}
            </p>
            <p className="text-[11px] text-[#686C75]">
              Global Academy of Technology • Campus ID Account
            </p>
          </div>
        </div>

        {/* Quick Navigation based on role */}
        <div className="flex flex-wrap items-center gap-2.5">
          {role === 'participant' && (
            <Link
              href="/participant/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors"
            >
              <Ticket className="w-3.5 h-3.5" /> View My Passes
            </Link>
          )}

          {role === 'club' && (
            <Link
              href="/club/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#287A54] hover:bg-[#206344] text-white px-4 py-2.5 rounded-[4px] transition-colors"
            >
              <Building2 className="w-3.5 h-3.5" /> Club Console
            </Link>
          )}

          {role === 'admin' && (
            <Link
              href="/admin/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2.5 rounded-[4px] transition-colors"
            >
              <Shield className="w-3.5 h-3.5" /> Admin Console
            </Link>
          )}

          <Link
            href="/events"
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-4 py-2.5 rounded-[4px] transition-colors"
          >
            Browse Events &rarr;
          </Link>
        </div>
      </div>

      {/* Main Grid: Profile Form + Role Context Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left Column: Form (2 spans on desktop) */}
        <div className="lg:col-span-2">
          <ProfileForm
            initialName={fullName}
            email={email}
            usn={(user.user_metadata?.usn as string) || undefined}
            userId={user.id}
            role={role}
            createdAt={createdAt}
          />
        </div>

        {/* Right Column: Role Affiliations & Recent Activity */}
        <div className="space-y-6">
          {/* PARTICIPANT ROLE CARD */}
          {role === 'participant' && (
            <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3">
                <h3 className="text-sm font-semibold text-[#191B20] flex items-center gap-1.5">
                  <Ticket className="w-4 h-4 text-[#3457D5]" /> Passbook Summary
                </h3>
                <Link
                  href="/participant/dashboard"
                  className="text-xs font-semibold uppercase text-[#3457D5] hover:underline"
                >
                  All ({studentPasses.length})
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="p-3 bg-[#F7F6F2]/60 rounded border border-[#E5E4DF]/70">
                  <p className="text-2xl font-bold text-[#191B20]">
                    {studentPasses.filter((p) => !isEventCompleted(p.events)).length}
                  </p>
                  <p className="text-[11px] text-[#686C75]">Active Passes</p>
                </div>
                <div className="p-3 bg-[#E8F5EE]/60 rounded border border-[#B7E2CD]/70">
                  <p className="text-2xl font-bold text-[#287A54]">{attendedCount}</p>
                  <p className="text-[11px] text-[#287A54]">Attended</p>
                </div>
              </div>

              {studentPasses.length > 0 ? (
                <div className="space-y-3 pt-1">
                  <h4 className="text-xs font-semibold text-[#686C75] uppercase tracking-wider">
                    Recent Ticket Claims
                  </h4>
                  <div className="divide-y divide-[#E5E4DF] border border-[#E5E4DF] rounded">
                    {studentPasses.map((pass) => {
                      const event = (pass as any).events;
                      const checkin = getCheckin(pass);
                      const payment = getRegistrationPaymentDetails(pass, event);
                      const eventOps = event ? parseEventOperations(event) : null;
                      const isPaidEvent = Boolean((event as any)?.is_paid || eventOps?.is_paid);
                      const isCompleted = isEventCompleted(event);

                      return (
                        <div key={pass.id} className="p-3 text-xs space-y-1.5 hover:bg-[#F7F6F2]/40">
                          <div className="flex items-center justify-between">
                            <p className="font-semibold text-[#191B20] truncate max-w-[170px]">
                              {event?.title}
                            </p>
                            <div className="flex items-center gap-1">
                              {isPaidEvent ? (
                                <Badge variant="outline" className="bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD] text-[9px] px-1.5 py-0">
                                  ₹{payment.amount_paid || eventOps?.price || 0}
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[#686C75] text-[9px] px-1.5 py-0">
                                  Free
                                </Badge>
                              )}
                              <Badge
                                variant={checkin ? 'success' : isCompleted ? 'outline' : 'default'}
                                className="text-[9px] px-1.5 py-0"
                              >
                                {checkin ? 'Admitted' : isCompleted ? 'Concluded' : 'Confirmed'}
                              </Badge>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[#686C75]">
                            <span>{event?.venue}</span>
                            {isCompleted ? (
                              checkin ? (
                                <a
                                  href={`/api/certificates/${pass.id}`}
                                  download
                                  className="text-[#287A54] font-semibold hover:underline flex items-center gap-0.5"
                                >
                                  <Award className="w-3 h-3 text-[#A96818]" /> Certificate
                                </a>
                              ) : (
                                <Link
                                  href={`/tickets/${pass.id}`}
                                  className="text-[#686C75] font-semibold hover:underline"
                                >
                                  Details
                                </Link>
                              )
                            ) : (
                              <Link
                                href={`/tickets/${pass.id}`}
                                className="text-[#3457D5] font-semibold hover:underline flex items-center gap-0.5"
                              >
                                <QrCode className="w-3 h-3" /> QR Pass
                              </Link>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-[#F7F6F2]/40 border border-dashed border-[#E5E4DF] rounded text-center text-xs text-[#686C75] space-y-1">
                  <p className="font-medium text-[#191B20]">No event passes yet</p>
                  <p>Register for campus workshops to see your passes here.</p>
                </div>
              )}
            </div>
          )}

          {/* CLUB ROLE CARD */}
          {role === 'club' && (
            <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3">
                <h3 className="text-sm font-semibold text-[#191B20] flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#287A54]" /> Society Leadership
                </h3>
                <Link
                  href="/club/dashboard"
                  className="text-xs font-semibold uppercase text-[#3457D5] hover:underline"
                >
                  Dashboard
                </Link>
              </div>

              <div className="space-y-3">
                <p className="text-xs text-[#686C75]">
                  You hold verified operator privileges for the following student societies:
                </p>

                {clubMemberships.length > 0 ? (
                  <div className="space-y-2">
                    {clubMemberships.map((m: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-3 bg-[#F7F6F2]/60 border border-[#E5E4DF] rounded flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#191B20]">{m.organizations?.name}</p>
                          <p className="text-[11px] text-[#686C75]">{m.organizations?.institution_name}</p>
                        </div>
                        <span className="font-mono text-[10px] uppercase font-bold px-2 py-0.5 bg-[#E8F5EE] text-[#287A54] rounded">
                          {m.role || 'Operator'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#686C75] italic">No club memberships linked.</p>
                )}

                <div className="pt-2 border-t border-[#E5E4DF] flex items-center justify-between text-xs text-[#686C75]">
                  <span>Total Club Sessions:</span>
                  <span className="font-bold text-[#191B20]">{clubEventsCount}</span>
                </div>
              </div>
            </div>
          )}

          {/* ADMIN ROLE CARD */}
          {role === 'admin' && (
            <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3">
                <h3 className="text-sm font-semibold text-[#191B20] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#6D28D9]" /> System Authority
                </h3>
                <Badge variant="warning">Super Admin</Badge>
              </div>

              <p className="text-xs text-[#686C75] leading-relaxed">
                You have central administrator privileges with unrestricted database read/write access across all student societies, event registrations, and attendee check-ins.
              </p>

              <div className="space-y-2 pt-1">
                <Link
                  href="/admin/clubs"
                  className="w-full flex items-center justify-between text-xs p-2.5 rounded border border-[#E5E4DF] hover:bg-[#F7F6F2] text-[#191B20] font-medium transition-colors"
                >
                  <span>Clubs & Societies Directory</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#686C75]" />
                </Link>
                <Link
                  href="/admin/users"
                  className="w-full flex items-center justify-between text-xs p-2.5 rounded border border-[#E5E4DF] hover:bg-[#F7F6F2] text-[#191B20] font-medium transition-colors"
                >
                  <span>User Directory & Role Switcher</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#686C75]" />
                </Link>
              </div>
            </div>
          )}

          {/* Account Security Overview Card */}
          <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 space-y-3 shadow-xs">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#686C75]">
              Security & Authentication
            </h4>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-[#686C75]">
                <span>Authentication Method:</span>
                <span className="font-medium text-[#191B20]">Password & JWT</span>
              </div>
              <div className="flex items-center justify-between text-[#686C75]">
                <span>Status:</span>
                <span className="inline-flex items-center gap-1 text-[#287A54] font-medium">
                  <CheckCircle2 className="w-3 h-3" /> Secure Session
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
