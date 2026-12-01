import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import Link from 'next/link';
import { Calendar, Users, CheckCircle2, TrendingUp, Plus, QrCode, CreditCard, ShieldAlert, Edit3, Building2, ExternalLink, Sparkles, IndianRupee } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import type { Event } from '@/types/database';
import { parseClubProfile } from '@/lib/clubProfileHelper';
import { parseEventOperations, getRegistrationPaymentDetails } from '@/lib/eventOperationsHelper';

export default async function ClubDashboardPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login/club');
  }

  const adminClient = createAdminClient();

  // 1. Fetch profile role, club memberships, and created orgs in ONE parallel roundtrip
  const [{ data: prof }, { data: memberRows }, { data: createdOrgs }] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    adminClient
      .from('organization_members')
      .select('organization_id, role, organizations(*)')
      .eq('user_id', user.id),
    adminClient.from('organizations').select('*').eq('created_by', user.id),
  ]);

  if (prof?.role === 'admin') {
    redirect('/admin/dashboard');
  }

  let orgIds = memberRows?.map((m) => m.organization_id) || [];
  let primaryClub = (memberRows?.[0]?.organizations as any) || null;

  if (orgIds.length === 0 && createdOrgs && createdOrgs.length > 0) {
    orgIds = createdOrgs.map((o) => o.id);
    primaryClub = createdOrgs[0] as any;
  }

  // Check suspension status safely
  const memberStatus = (memberRows?.[0] as any)?.status;
  const clubStatus = (primaryClub as any)?.status;
  const isSuspended =
    clubStatus === 'suspended' ||
    clubStatus === 'deleted' ||
    memberStatus === 'suspended';

  if (isSuspended) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded bg-[#FDF0F0] text-[#B43C3C] flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-[#B43C3C]">Club Account Suspended</h1>
        <p className="text-sm text-[#686C75] leading-relaxed">
          Your club account ({primaryClub?.name || 'Club'}) has been suspended by the central university administrator. Event creation and gate check-in privileges are temporarily disabled.
        </p>
      </div>
    );
  }

  // 2. Fetch events belonging to this club
  let events: (Event & { organizations: { name: string } | null })[] = [];
  if (orgIds.length > 0) {
    const { data: orgEvents } = await adminClient
      .from('events')
      .select('*, organizations(name)')
      .in('organization_id', orgIds)
      .order('created_at', { ascending: false });
    if (orgEvents) events = orgEvents as any;
  } else {
    // If user has not been linked to an org yet, check if they created events directly
    const { data: userEvents } = await adminClient
      .from('events')
      .select('*, organizations(name)')
      .eq('created_by', user.id)
      .order('created_at', { ascending: false });
    if (userEvents) events = userEvents as any;
  }

  // 3. Compute live aggregates from database records
  const totalEvents = events.length;
  const publishedEvents = events.filter((e) => e.status === 'published').length;

  const eventIds = events.map((e) => e.id);
  let totalActiveRegs = 0;
  let totalCheckins = 0;
  let totalRevenue = 0;
  let totalPaidPasses = 0;
  const regCountMap: Record<string, number> = {};

  if (eventIds.length > 0) {
    const [{ data: regRows }, { count: checkinCount }] = await Promise.all([
      adminClient
        .from('registrations')
        .select('id, event_id, status, ticket_token_hash, payment_status, amount_paid')
        .in('event_id', eventIds)
        .eq('status', 'registered'),
      adminClient
        .from('event_checkins')
        .select('*, registrations!inner(event_id)', { count: 'exact', head: true })
        .in('registrations.event_id', eventIds),
    ]);

    const eventMap = new Map<string, any>();
    for (const ev of events) {
      eventMap.set(ev.id, ev);
    }

    if (regRows) {
      totalActiveRegs = regRows.length;
      for (const row of regRows) {
        regCountMap[row.event_id] = (regCountMap[row.event_id] || 0) + 1;
        const ev = eventMap.get(row.event_id);
        const payment = getRegistrationPaymentDetails(row, ev);
        if (payment.payment_status === 'paid') {
          totalPaidPasses++;
          const eventPrice = ev ? (parseEventOperations(ev).price || 0) : 0;
          totalRevenue += payment.amount_paid > 0 ? payment.amount_paid : eventPrice;
        }
      }
    }

    totalCheckins = checkinCount || 0;
  }

  const attendanceRate = totalActiveRegs > 0 ? Math.round((totalCheckins / totalActiveRegs) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#E8F5EE] text-[#287A54] text-xs font-semibold uppercase tracking-wider mb-1">
            <Users className="w-3.5 h-3.5" /> Club Portal: {primaryClub?.name || 'Campus Club'}
          </div>
          <h1 className="text-3xl font-serif font-bold text-[#191B20]">
            Club Operations Console
          </h1>
          <p className="text-sm text-[#686C75] mt-1">
            Manage your student society, publish events, check in attendees, and review analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/club/payments"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2.5 rounded-[4px] transition-colors gap-1.5 shadow-xs"
          >
            <CreditCard className="w-3.5 h-3.5 text-[#287A54]" /> Gateway Payments
          </Link>

          <Link
            href="/club/profile"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-4 py-2.5 rounded-[4px] transition-colors gap-1.5 shadow-xs"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#3457D5]" /> Edit Club Profile
          </Link>

          <Link
            href="/dashboard/events/new"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Publish New Event
          </Link>
        </div>
      </div>

      {/* Club Identity & Profile Banner */}
      {primaryClub && (() => {
        const primaryProfile = parseClubProfile(primaryClub);
        return (
          <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 sm:p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-[8px] border border-[#E5E4DF] overflow-hidden bg-[#F7F6F2] flex items-center justify-center shrink-0 shadow-xs">
                {primaryProfile.profile_photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={primaryProfile.profile_photo_url}
                    alt={primaryClub.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#3457D5] text-white flex items-center justify-center font-serif text-lg font-bold">
                    {primaryClub.name?.substring(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-serif font-bold text-[#191B20]">
                    {primaryClub.name}
                  </h2>
                  <Badge variant={primaryClub.status === 'active' ? 'success' : 'warning'}>
                    {primaryClub.status}
                  </Badge>
                  <span className="text-xs px-2 py-0.5 rounded bg-[#F7F6F2] border border-[#E5E4DF] text-[#686C75] font-medium">
                    {primaryClub.organization_type || 'Student Club'}
                  </span>
                </div>
                <p className="text-xs text-[#686C75] line-clamp-2 max-w-2xl leading-relaxed">
                  {primaryProfile.short_description || 'Dedicated student organization advancing campus technical innovation.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 w-full md:w-auto border-t md:border-t-0 pt-3 md:pt-0 border-[#E5E4DF]">
              <Link
                href={`/clubs/${primaryClub.slug}`}
                target="_blank"
                className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase text-[#686C75] hover:text-[#191B20] px-3 py-2 rounded border border-[#E5E4DF] hover:bg-[#F7F6F2] transition-colors"
              >
                Public Directory View <ExternalLink className="w-3 h-3" />
              </Link>
              <Link
                href="/club/profile"
                className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase bg-[#E9EDFF] hover:bg-[#D7E2FF] text-[#3457D5] px-3.5 py-2 rounded transition-colors font-medium"
              >
                <Sparkles className="w-3.5 h-3.5" /> Edit Branding
              </Link>
            </div>
          </div>
        );
      })()}

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#3457D5]" /> Published Events
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{publishedEvents}</p>
          <p className="text-xs text-[#686C75]">{totalEvents} total created</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#3457D5]" /> Registered Passes
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{totalActiveRegs}</p>
          <p className="text-xs text-[#686C75]">Database confirmed attendees</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54] flex items-center gap-1.5">
            <IndianRupee className="w-4 h-4 text-[#287A54]" /> Total Revenue
          </span>
          <p className="text-3xl font-bold text-[#287A54]">₹{totalRevenue.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#686C75]">{totalPaidPasses} paid passes collected</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#287A54]" /> Verified Check-Ins
          </span>
          <p className="text-3xl font-bold text-[#287A54]">{totalCheckins}</p>
          <p className="text-xs text-[#686C75]">Scanned through entry gates</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#3457D5]" /> Turnout Rate
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{attendanceRate}%</p>
          <p className="text-xs text-[#686C75]">Attendance / Registrations</p>
        </div>
      </div>

      {/* Events Table */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
        <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#191B20]">Your Club Events</h2>
          <Link
            href="/dashboard/analytics"
            className="text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
          >
            Analytics &rarr;
          </Link>
        </div>

        {events.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/50 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-4">Title & Venue</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Schedule</th>
                  <th className="p-4">Attendees / Capacity</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {events.map((event) => (
                  <tr key={event.id} className="hover:bg-[#F7F6F2]/30 transition-colors">
                    <td className="p-4">
                      <p className="font-semibold text-sm text-[#191B20]">{event.title}</p>
                      <p className="text-[#686C75]">{event.venue}</p>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant="outline">{event.category}</Badge>
                        {(() => {
                          const ops = parseEventOperations(event);
                          return ops.is_paid ? (
                            <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]">
                              Paid ₹{ops.price}
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F7F6F2] text-[#686C75] border border-[#E5E4DF]">
                              Free
                            </span>
                          );
                        })()}
                      </div>
                    </td>
                    <td className="p-4 text-[#686C75]">
                      {formatDate(event.starts_at)}
                    </td>
                    <td className="p-4 text-[#191B20] font-medium">
                      <span className="font-bold text-[#287A54]">{regCountMap[event.id] || 0}</span>
                      <span className="text-[#686C75]"> / {event.capacity} registered</span>
                    </td>
                    <td className="p-4">
                      <Badge
                        variant={
                          event.status === 'published'
                            ? 'success'
                            : event.status === 'draft'
                            ? 'warning'
                            : 'error'
                        }
                      >
                        {event.status}
                      </Badge>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      <Link
                        href={`/check-in/${event.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#287A54] hover:underline px-2.5 py-1 bg-[#E8F5EE] rounded"
                      >
                        <QrCode className="w-3.5 h-3.5" /> Scan Gate
                      </Link>
                      <Link
                        href={`/dashboard/events/${event.id}`}
                        className="inline-flex items-center text-xs font-semibold text-[#3457D5] hover:underline px-2.5 py-1 bg-[#E9EDFF] rounded"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-[#191B20]">No club events published yet</p>
            <p className="text-xs text-[#686C75] max-w-sm mx-auto">
              Draft or publish your first event to open attendee registrations.
            </p>
            <Link
              href="/dashboard/events/new"
              className="inline-flex items-center text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
            >
              Create New Event &rarr;
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
