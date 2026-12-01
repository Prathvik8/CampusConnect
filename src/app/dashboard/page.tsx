import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import Link from 'next/link';
import { Calendar, Users, CheckCircle2, TrendingUp, Plus, ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import type { Event } from '@/types/database';

export default async function DashboardPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login?next=/dashboard');
  }

  const adminClient = createAdminClient();

  // 1. Fetch user's organizations
  const { data: memberRows } = await adminClient
    .from('organization_members')
    .select('organization_id, role, organizations(id, name, slug)')
    .eq('user_id', user.id);

  let orgIds = memberRows?.map((m) => m.organization_id) || [];

  // Fallback: Check if user created any organization directly
  if (orgIds.length === 0) {
    const { data: createdOrgs } = await adminClient
      .from('organizations')
      .select('id')
      .eq('created_by', user.id);

    if (createdOrgs && createdOrgs.length > 0) {
      orgIds = createdOrgs.map((o) => o.id);
    }
  }

  // Include events belonging to organizations or created by user directly
  let events: (Event & { organizations: { name: string } | null })[] = [];
  if (orgIds.length > 0) {
    const { data: orgEvents } = await adminClient
      .from('events')
      .select('*, organizations(name)')
      .in('organization_id', orgIds)
      .order('created_at', { ascending: false });
    if (orgEvents) events = orgEvents as any;
  } else {
    const { data: userEvents } = await adminClient
      .from('events')
      .select('*, organizations(name)')
      .eq('created_by', user.id)
      .order('created_at', { ascending: false });
    if (userEvents) events = userEvents as any;
  }

  // 2. Compute live aggregates from database records
  const totalEvents = events.length;
  const publishedEvents = events.filter((e) => e.status === 'published').length;

  const eventIds = events.map((e) => e.id);
  let totalActiveRegs = 0;
  let totalCheckins = 0;

  if (eventIds.length > 0) {
    const { count: regCount } = await adminClient
      .from('registrations')
      .select('*', { count: 'exact', head: true })
      .in('event_id', eventIds)
      .eq('status', 'registered');
    totalActiveRegs = regCount || 0;

    const { count: checkinCount } = await adminClient
      .from('event_checkins')
      .select('*, registrations!inner(event_id)', { count: 'exact', head: true })
      .in('registrations.event_id', eventIds);
    totalCheckins = checkinCount || 0;
  }

  const attendanceRate = totalActiveRegs > 0 ? Math.round((totalCheckins / totalActiveRegs) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-6">
        <div>
          <h1 className="text-3xl font-serif font-bold text-[#191B20]">
            Organizer Operations
          </h1>
          <p className="text-sm text-[#686C75] mt-1">
            Real-time telemetry and management across your campus events.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/organizations"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-4 py-2.5 rounded-[4px] transition-colors"
          >
            My Clubs
          </Link>
          <Link
            href="/dashboard/events/new"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> New Event
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#3457D5]" /> Published Events
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{publishedEvents}</p>
          <p className="text-xs text-[#686C75]">{totalEvents} total created</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#3457D5]" /> Active Registrations
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{totalActiveRegs}</p>
          <p className="text-xs text-[#686C75]">Database verified passes</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#287A54]" /> Verified Check-Ins
          </span>
          <p className="text-3xl font-bold text-[#287A54]">{totalCheckins}</p>
          <p className="text-xs text-[#686C75]">Scanned through gates</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#3457D5]" /> Turnout Rate
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{attendanceRate}%</p>
          <p className="text-xs text-[#686C75]">Checked-in / Registrations</p>
        </div>
      </div>

      {/* Events Table */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
        <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#191B20]">Managed Events</h2>
          <Link
            href="/dashboard/analytics"
            className="text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
          >
            Detailed Analytics &rarr;
          </Link>
        </div>

        {events.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/50 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-4">Title & Organization</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Date</th>
                  <th className="p-4">Capacity</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {events.map((event) => (
                  <tr key={event.id} className="hover:bg-[#F7F6F2]/30 transition-colors">
                    <td className="p-4">
                      <p className="font-semibold text-sm text-[#191B20]">{event.title}</p>
                      <p className="text-[#686C75]">{event.organizations?.name || 'Club'}</p>
                    </td>
                    <td className="p-4">
                      <Badge variant="outline">{event.category}</Badge>
                    </td>
                    <td className="p-4 text-[#686C75]">
                      {formatDate(event.starts_at)}
                    </td>
                    <td className="p-4 text-[#191B20] font-medium">
                      {event.capacity} seats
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
                        className="inline-flex items-center text-xs font-semibold text-[#287A54] hover:underline px-2 py-1 bg-[#E8F5EE] rounded"
                      >
                        Scan Gate
                      </Link>
                      <Link
                        href={`/dashboard/events/${event.id}`}
                        className="inline-flex items-center text-xs font-semibold text-[#3457D5] hover:underline px-2 py-1 bg-[#E9EDFF] rounded"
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
            <p className="text-sm font-medium text-[#191B20]">No campus events created yet</p>
            <p className="text-xs text-[#686C75] max-w-sm mx-auto">
              Create your first club event to begin receiving attendee registrations and scanning admissions.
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
