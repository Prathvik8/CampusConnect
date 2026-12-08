import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  QrCode,
  Sparkles,
  Building2,
  Users,
  Calendar,
  Shield,
  Plus,
  ArrowUpRight,
  Compass,
  TrendingUp,
  Ticket,
  IndianRupee,
} from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getCachedPublishedEvents, getCachedActiveClubs } from '@/lib/data/cache';
import { EventCard } from '@/components/events/EventCard';
import { Badge } from '@/components/ui/badge';
import { DeveloperSpotlight } from '@/components/DeveloperBadge';
import { formatDate, getServerNowIso } from '@/lib/utils';
import { isEventCompleted } from '@/lib/eventOperationsHelper';
import type { Event } from '@/types/database';
import { parseClubProfile } from '@/lib/clubProfileHelper';
import { parseEventOperations, getRegistrationPaymentDetails } from '@/lib/eventOperationsHelper';

export default async function HomePage() {
  const adminClient = createAdminClient();
  const user = await getFastServerUser();

  let role: 'admin' | 'club' | 'participant' | null = null;
  let profile: any = null;
  let preloadedMemberRows: any[] | null = null;
  let preloadedCreatedOrgs: any[] | null = null;

  if (user) {
    const hintRole = (user.user_metadata?.role || user.role) as 'admin' | 'club' | 'participant' | undefined;

    if (hintRole === 'club') {
      const [{ data: prof }, { data: memberRows }, { data: createdOrgs }] = await Promise.all([
        adminClient.from('profiles').select('id, full_name, role').eq('id', user.id).maybeSingle(),
        adminClient.from('organization_members').select('organization_id, organizations(*)').eq('user_id', user.id),
        adminClient.from('organizations').select('*').eq('created_by', user.id).neq('status', 'deleted'),
      ]);
      profile = prof;
      role = (prof?.role as any) || 'club';
      preloadedMemberRows = memberRows || [];
      preloadedCreatedOrgs = createdOrgs || [];
    } else {
      const { data: prof } = await adminClient
        .from('profiles')
        .select('id, full_name, role')
        .eq('id', user.id)
        .maybeSingle();

      if (prof) {
        profile = prof;
        role = (prof.role as any) || 'participant';
      } else {
        role = hintRole || 'participant';
      }
    }
  }

  // ==========================================
  // 1. ADMINISTRATOR HOME VIEW
  // ==========================================
  if (user && role === 'admin') {
    const [
      { count: totalClubs },
      { count: totalActiveClubs },
      { count: totalParticipants },
      { count: totalEvents },
      { count: totalRegistrations },
      { data: recentClubs },
      { data: rawRecentEvents },
    ] = await Promise.all([
      adminClient.from('organizations').select('*', { count: 'exact', head: true }).neq('status', 'deleted'),
      adminClient.from('organizations').select('*', { count: 'exact', head: true }).eq('status', 'active'),
      adminClient.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'participant'),
      adminClient.from('events').select('*', { count: 'exact', head: true }),
      adminClient.from('registrations').select('*', { count: 'exact', head: true }).eq('status', 'registered'),
      adminClient.from('organizations').select('id, name, slug, status, institution_name, created_at').neq('status', 'deleted').order('created_at', { ascending: false }).limit(4),
      adminClient.from('events').select('id, title, category, starts_at, status, capacity, organization_id, organizations(name)').order('created_at', { ascending: false }).limit(4),
    ]);

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Admin Header */}
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xs">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#EDE9FE] text-[#6D28D9] text-xs font-semibold uppercase tracking-wider">
              <Shield className="w-3.5 h-3.5" /> University Administrator Console
            </div>
            <h1 className="text-3xl font-serif font-bold text-[#191B20]">
              Welcome back, {profile?.full_name || 'System Administrator'}
            </h1>
            <p className="text-sm text-[#686C75] max-w-2xl leading-relaxed">
              Global Academy of Technology central operations. Oversee campus societies, manage user permissions, and audit verified event participation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/admin/clubs/new"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Create New Club
            </Link>
            <Link
              href="/admin/dashboard"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-4 py-2.5 rounded-[4px] transition-colors"
            >
              Full Admin Dashboard &rarr;
            </Link>
          </div>
        </div>

        {/* University Telemetry Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-[#3457D5]" /> Recognized Clubs
            </span>
            <p className="text-3xl font-bold text-[#191B20]">{totalClubs || 0}</p>
            <p className="text-xs text-[#287A54]">{totalActiveClubs || 0} active societies</p>
          </div>

          <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#3457D5]" /> Campus Events
            </span>
            <p className="text-3xl font-bold text-[#191B20]">{totalEvents || 0}</p>
            <p className="text-xs text-[#686C75]">Recorded in database</p>
          </div>

          <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#287A54]" /> Registered Passes
            </span>
            <p className="text-3xl font-bold text-[#287A54]">{totalRegistrations || 0}</p>
            <p className="text-xs text-[#686C75]">Student ticket claims</p>
          </div>

          <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#6D28D9]" /> Student Accounts
            </span>
            <p className="text-3xl font-bold text-[#191B20]">{totalParticipants || 0}</p>
            <p className="text-xs text-[#686C75]">Eligible attendees</p>
          </div>
        </div>

        {/* Central Operations Quick Actions Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Link
            href="/admin/clubs"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#3457D5] transition-all group space-y-3"
          >
            <div className="w-10 h-10 rounded bg-[#E9EDFF] text-[#3457D5] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Building2 className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
              Clubs & Societies Directory
              <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#3457D5] group-hover:translate-x-1 transition-all" />
            </h2>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Register new campus clubs, review constitutions, suspend or activate privileges, and assign student operator leads.
            </p>
          </Link>

          <Link
            href="/admin/users"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#3457D5] transition-all group space-y-3"
          >
            <div className="w-10 h-10 rounded bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Users className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
              User Directory & Role Switcher
              <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#6D28D9] group-hover:translate-x-1 transition-all" />
            </h2>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Search all university accounts, audit privileges, and switch roles between Student Participant, Club Head, and Administrator.
            </p>
          </Link>

          <Link
            href="/dashboard/analytics"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#3457D5] transition-all group space-y-3"
          >
            <div className="w-10 h-10 rounded bg-[#E8F5EE] text-[#287A54] flex items-center justify-center group-hover:scale-105 transition-transform">
              <TrendingUp className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
              Campus Telemetry & Audits
              <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#287A54] group-hover:translate-x-1 transition-all" />
            </h2>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Live capacity statistics, admission timestamps, attendance turnout percentages, and official university CSV exports.
            </p>
          </Link>
        </div>

        {/* Recent Clubs & Events Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Recent Clubs */}
          <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
            <div className="p-4 border-b border-[#E5E4DF] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#191B20]">Campus Clubs</h2>
              <Link href="/admin/clubs" className="text-xs font-semibold uppercase text-[#3457D5] hover:underline">
                View All &rarr;
              </Link>
            </div>
            <div className="divide-y divide-[#E5E4DF]">
              {recentClubs?.map((club) => (
                <div key={club.id} className="p-4 flex items-center justify-between hover:bg-[#F7F6F2]/40 transition-colors">
                  <div>
                    <Link href={`/admin/clubs/${club.id}`} className="font-semibold text-xs text-[#191B20] hover:text-[#3457D5]">
                      {club.name}
                    </Link>
                    <p className="text-[11px] text-[#686C75]">{club.institution_name || 'Main Campus'}</p>
                  </div>
                  <Badge variant={club.status === 'active' ? 'success' : 'warning'}>{club.status}</Badge>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Events */}
          <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
            <div className="p-4 border-b border-[#E5E4DF] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#191B20]">Recent Campus Events</h2>
              <Link href="/events" className="text-xs font-semibold uppercase text-[#3457D5] hover:underline">
                View All &rarr;
              </Link>
            </div>
            <div className="divide-y divide-[#E5E4DF]">
              {rawRecentEvents?.map((ev: any) => (
                <div key={ev.id} className="p-4 flex items-center justify-between hover:bg-[#F7F6F2]/40 transition-colors">
                  <div>
                    <Link href={`/dashboard/events/${ev.id}`} className="font-semibold text-xs text-[#191B20] hover:text-[#3457D5]">
                      {ev.title}
                    </Link>
                    <p className="text-[11px] text-[#686C75]">{ev.organizations?.name || 'Club'} • {formatDate(ev.starts_at)}</p>
                  </div>
                  <Badge variant={ev.status === 'published' ? 'success' : ev.status === 'draft' ? 'warning' : 'error'}>
                    {ev.status}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // 2. CLUB HEAD / ORGANIZER HOME VIEW
  // ==========================================
  if (user && role === 'club') {
    const [memberRows, createdOrgs] = preloadedMemberRows !== null
      ? [preloadedMemberRows, preloadedCreatedOrgs || []]
      : await Promise.all([
          adminClient
            .from('organization_members')
            .select('organization_id, organizations(*)')
            .eq('user_id', user.id)
            .then((r) => r.data || []),
          adminClient
            .from('organizations')
            .select('*')
            .eq('created_by', user.id)
            .neq('status', 'deleted')
            .then((r) => r.data || []),
        ]);

    const memberClubs = memberRows.map((m: any) => m.organizations).filter(Boolean);
    const clubs = memberClubs.length > 0 ? memberClubs : createdOrgs;
    const primaryClub = clubs[0] || null;
    const orgIds = clubs.map((c: any) => c.id);

    // Fetch club events
    let eventsQuery = adminClient
      .from('events')
      .select('id, title, venue, category, starts_at, status, capacity, is_paid, price, description, organizations(name)');
    if (orgIds.length > 0) {
      eventsQuery = eventsQuery.in('organization_id', orgIds);
    } else {
      eventsQuery = eventsQuery.eq('created_by', user.id);
    }

    const { data: clubEvents } = await eventsQuery.order('created_at', { ascending: false });
    const events = (clubEvents as any[]) || [];
    const eventIds = events.map((e) => e.id);

    // Count registrations and checkins in parallel
    const regCountMap: Record<string, number> = {};
    let totalActiveRegs = 0;
    let totalCheckins = 0;
    let totalRevenue = 0;
    let totalPaidPasses = 0;

    if (eventIds.length > 0) {
      const [{ data: regRows }, { count: checkCount }] = await Promise.all([
        adminClient
          .from('registrations')
          .select('*')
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

      totalCheckins = checkCount || 0;
    }

    const publishedCount = events.filter((e) => e.status === 'published').length;
    const turnoutRate = totalActiveRegs > 0 ? Math.round((totalCheckins / totalActiveRegs) * 100) : 0;
    const latestEvent = events[0] || null;

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Club Head Header */}
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xs">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#E8F5EE] text-[#287A54] text-xs font-semibold uppercase tracking-wider">
              <Users className="w-3.5 h-3.5" /> Club Portal • {primaryClub?.name || 'Campus Club'}
            </div>
            <h1 className="text-3xl font-serif font-bold text-[#191B20]">
              Welcome back, {profile?.full_name || 'Club Head'}
            </h1>
            <p className="text-sm text-[#686C75] max-w-2xl leading-relaxed">
              Your operational command console. Publish new sessions, track live ticket claims, and operate rapid QR gate admission scanners.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard/events/new"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Publish Event
            </Link>
            <Link
              href="/club/dashboard"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-4 py-2.5 rounded-[4px] transition-colors"
            >
              Club Workspace &rarr;
            </Link>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#3457D5]" /> Published Events
            </span>
            <p className="text-3xl font-bold text-[#191B20]">{publishedCount}</p>
            <p className="text-xs text-[#686C75]">{events.length} total sessions created</p>
          </div>

          <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#3457D5]" /> Registered Attendees
            </span>
            <p className="text-3xl font-bold text-[#191B20]">{totalActiveRegs}</p>
            <p className="text-xs text-[#686C75]">Confirmed student passes</p>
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
              <TrendingUp className="w-4 h-4 text-[#3457D5]" /> Attendance Rate
            </span>
            <p className="text-3xl font-bold text-[#191B20]">{turnoutRate}%</p>
            <p className="text-xs text-[#686C75]">Turnout efficiency</p>
          </div>
        </div>

        {/* Club Quick Action Tools */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Link
            href={latestEvent ? `/check-in/${latestEvent.id}` : '/club/dashboard'}
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#287A54] transition-all group space-y-3"
          >
            <div className="w-10 h-10 rounded bg-[#E8F5EE] text-[#287A54] flex items-center justify-center group-hover:scale-105 transition-transform">
              <QrCode className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
              Gate QR Scanner
              <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#287A54] group-hover:translate-x-1 transition-all" />
            </h2>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Launch camera-based admissions scanner for entry gates. Validates tickets instantaneously with single-use atomic enforcement.
            </p>
          </Link>

          <Link
            href="/dashboard/events/new"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#3457D5] transition-all group space-y-3"
          >
            <div className="w-10 h-10 rounded bg-[#E9EDFF] text-[#3457D5] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Plus className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
              Create New Event
              <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#3457D5] group-hover:translate-x-1 transition-all" />
            </h2>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Publish workshops, hackathons, or seminars. Configure seating capacity, venue, schedules, and registration deadlines.
            </p>
          </Link>

          <Link
            href="/dashboard/analytics"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#3457D5] transition-all group space-y-3"
          >
            <div className="w-10 h-10 rounded bg-[#F7F6F2] text-[#191B20] flex items-center justify-center group-hover:scale-105 transition-transform">
              <TrendingUp className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
              Attendee Analytics & CSV
              <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#3457D5] group-hover:translate-x-1 transition-all" />
            </h2>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Export verified attendee records, examine attendance statistics, and review gate admission velocity.
            </p>
          </Link>
        </div>

        {/* Club Events Table */}
        <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
          <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#191B20]">Your Club Events Roster</h2>
              <p className="text-xs text-[#686C75]">Real-time capacity tracking and admission controls.</p>
            </div>
            <Link href="/club/dashboard" className="text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline">
              Full Console &rarr;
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
                      <td className="p-4 text-[#686C75]">{formatDate(event.starts_at)}</td>
                      <td className="p-4 text-[#191B20] font-medium">
                        <span className="font-bold text-[#287A54]">{regCountMap[event.id] || 0}</span>
                        <span className="text-[#686C75]"> / {event.capacity} registered</span>
                      </td>
                      <td className="p-4">
                        <Badge variant={event.status === 'published' ? 'success' : event.status === 'draft' ? 'warning' : 'error'}>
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

  // ==========================================
  // 3. STUDENT PARTICIPANT HOME VIEW
  // ==========================================
  if (user && role === 'participant') {
    // Fetch student's passes in parallel with cached upcoming events and active clubs
    const [
      { data: rawPasses },
      allUpcomingEvents,
      allActiveClubs,
    ] = await Promise.all([
      adminClient
        .from('registrations')
        .select(`
          id,
          status,
          registered_at,
          event_id,
          events (
            id,
            title,
            slug,
            category,
            venue,
            starts_at,
            ends_at,
            organizations (name)
          ),
          event_checkins (
            checked_in_at,
            gate_name
          )
        `)
        .eq('user_id', user.id)
        .order('registered_at', { ascending: false }),
      getCachedPublishedEvents(),
      getCachedActiveClubs(),
    ]);

    const upcomingEvents = allUpcomingEvents.slice(0, 6);
    const clubs = allActiveClubs.slice(0, 3);

    const getCheckin = (reg: any) => {
      if (!reg.event_checkins) return null;
      if (Array.isArray(reg.event_checkins)) {
        return reg.event_checkins[0] || null;
      }
      return reg.event_checkins;
    };

    const passes = rawPasses || [];
    const nowIso = getServerNowIso();
    const activePasses = passes.filter((p) => p.status === 'registered' && !isEventCompleted(p.events));
    const registeredEventIds = new Set(activePasses.map((p) => p.event_id));

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10 sm:space-y-12">
        {/* Student Welcome Banner */}
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6 shadow-xs">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#E9EDFF] text-[#3457D5] text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" /> Student Passbook • Global Academy of Technology
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20]">
              Welcome back, {profile?.full_name || 'Student Member'}
            </h1>
            <p className="text-sm text-[#686C75] max-w-xl leading-relaxed">
              Discover workshops, hackathons, and guest lectures across campus. Access your official digital QR admission passes instantly.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full md:w-auto">
            <Link
              href="/participant/dashboard"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors"
            >
              <Ticket className="w-3.5 h-3.5" /> All My Passes ({activePasses.length})
            </Link>
            <Link
              href="/events"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-4 py-2.5 rounded-[4px] transition-colors"
            >
              Browse Events &rarr;
            </Link>
          </div>
        </div>

        {/* My Active Passes Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#E5E4DF]">
            <div>
              <h2 className="text-xl font-semibold text-[#191B20] flex items-center gap-2">
                <Ticket className="w-5 h-5 text-[#3457D5]" /> Your Confirmed Event Passes
              </h2>
              <p className="text-xs text-[#686C75]">Digital tickets ready for entry gate verification.</p>
            </div>
            {activePasses.length > 0 && (
              <Link href="/participant/dashboard" className="text-xs font-semibold uppercase text-[#3457D5] hover:underline">
                View All &rarr;
              </Link>
            )}
          </div>

          {activePasses.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {activePasses.slice(0, 3).map((pass) => {
                const event = (pass as any).events;
                const checkin = getCheckin(pass);
                const isCheckedIn = Boolean(checkin);

                return (
                  <div
                    key={pass.id}
                    className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 flex flex-col justify-between space-y-4 shadow-xs hover:border-[#3457D5] transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Badge variant="outline">{event?.category || 'Campus Event'}</Badge>
                        <Badge variant={isCheckedIn ? 'success' : 'default'}>
                          {isCheckedIn ? 'Admitted' : 'Confirmed'}
                        </Badge>
                      </div>
                      <h3 className="font-semibold text-base text-[#191B20] line-clamp-1">
                        {event?.title}
                      </h3>
                      <p className="text-xs text-[#686C75]">
                        {event?.organizations?.name || 'Club'} • {event?.venue}
                      </p>
                      <p className="text-xs text-[#686C75] flex items-center gap-1.5 pt-1">
                        <Calendar className="w-3.5 h-3.5 text-[#3457D5]" />
                        {event && formatDate(event.starts_at)}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-[#E5E4DF]/70">
                      <Link
                        href={`/tickets/${pass.id}`}
                        className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white py-2 rounded-[4px] transition-colors"
                      >
                        <QrCode className="w-3.5 h-3.5" /> View QR Admission Pass
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 bg-white border border-dashed border-[#E5E4DF] rounded-[8px] text-center space-y-2">
              <p className="text-sm font-medium text-[#191B20]">You haven&apos;t claimed any tickets yet</p>
              <p className="text-xs text-[#686C75] max-w-sm mx-auto">
                Explore the upcoming sessions below and claim your free student pass in seconds.
              </p>
              <Link
                href="/events"
                className="inline-block text-xs font-semibold uppercase text-[#3457D5] hover:underline pt-1"
              >
                Browse Upcoming Sessions &rarr;
              </Link>
            </div>
          )}
        </div>

        {/* Recommended Upcoming Events */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-3 border-b border-[#E5E4DF]">
            <div>
              <h2 className="text-xl font-semibold text-[#191B20]">Explore Upcoming Campus Sessions</h2>
              <p className="text-xs text-[#686C75]">Open registrations across technical and cultural societies.</p>
            </div>
            <Link href="/events" className="text-xs font-semibold uppercase text-[#3457D5] hover:underline shrink-0">
              All Events &rarr;
            </Link>
          </div>

          {upcomingEvents && upcomingEvents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {upcomingEvents.map((event: any) => (
                <div key={event.id} className="flex flex-col">
                  <EventCard event={event} nowIso={nowIso} />
                  {registeredEventIds.has(event.id) && (
                    <div className="mt-2 text-center py-1 bg-[#E8F5EE] text-[#287A54] text-xs font-semibold rounded-[4px]">
                      ✓ Pass Claimed
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#686C75] p-6 text-center">No upcoming events found.</p>
          )}
        </div>

        {/* Featured Campus Clubs */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-3 border-b border-[#E5E4DF]">
            <div>
              <h2 className="text-xl font-semibold text-[#191B20]">Campus Clubs & Societies</h2>
              <p className="text-xs text-[#686C75]">Discover student bodies organizing activities at GAT.</p>
            </div>
            <Link href="/clubs" className="text-xs font-semibold uppercase text-[#3457D5] hover:underline shrink-0">
              Club Directory &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {clubs?.map((club: any) => {
              const prof = parseClubProfile(club);
              return (
                <Link
                  key={club.id}
                  href={`/clubs/${club.slug}`}
                  className="p-5 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#3457D5] transition-all group space-y-3 shadow-xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full border border-[#E5E4DF] overflow-hidden bg-[#F7F6F2] flex items-center justify-center shrink-0">
                      {prof.profile_photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={prof.profile_photo_url}
                          alt={club.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#3457D5] text-white flex items-center justify-center font-bold text-xs">
                          {club.name?.substring(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-[#191B20] group-hover:text-[#3457D5] transition-colors leading-tight truncate">
                        {club.name}
                      </h3>
                      <span className="text-[10px] text-[#3457D5] font-semibold uppercase tracking-wider">
                        {club.organization_type || 'Campus Society'}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-[#686C75] line-clamp-2 leading-relaxed">
                    {prof.short_description || 'Official campus student organization.'}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Developer Spotlight for signed-in students */}
        <div className="-mx-4 sm:-mx-6">
          <DeveloperSpotlight />
        </div>
      </div>
    );
  }

  // ==========================================
  // 4. GUEST / PUBLIC HOME VIEW (UNAUTHENTICATED)
  // ==========================================
  let events: (Event & { organizations: { name: string; slug: string } | null })[] = [];
  const guestNowIso = getServerNowIso();
  try {
    events = (await getCachedPublishedEvents()).slice(0, 6) as any;
  } catch (err) {
    console.error('Error fetching events for homepage', err);
  }

  return (
    <div className="space-y-12 sm:space-y-20 pb-12 sm:pb-16">
      {/* 1. Hero Section */}
      <section className="pt-10 sm:pt-20 max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-5 sm:space-y-6">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-[#E9EDFF] text-[#3457D5] text-[11px] sm:text-xs font-semibold tracking-wide uppercase">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              Global Academy of Technology, Bengaluru • Campus Operations
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-serif tracking-tight text-[#191B20] leading-[1.12]">
              Find your next campus experience.
            </h1>

            <p className="text-base sm:text-lg text-[#686C75] leading-relaxed max-w-2xl">
              Official event operations and student ticketing for Global Academy of Technology, Bengaluru.
              Database-enforced registration rules, guaranteed capacity limits, and instant QR gate verification for campus clubs and societies.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-2">
              <Link
                href="/events"
                className="inline-flex items-center justify-center gap-2 bg-[#3457D5] hover:bg-[#2643AA] text-white font-medium px-5 py-3 rounded-[6px] text-sm transition-colors w-full sm:w-auto"
              >
                Explore Published Events
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/clubs"
                className="inline-flex items-center justify-center gap-2 border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] font-medium px-5 py-3 rounded-[6px] text-sm transition-colors w-full sm:w-auto"
              >
                Explore Campus Clubs
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white border border-[#E5E4DF] rounded-[10px] overflow-hidden shadow-sm">
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#F7F6F2]">
                <img
                  src="/images/gat-campus.png"
                  alt="Global Academy of Technology Campus, Bengaluru"
                  fetchPriority="high"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3 border-t border-[#E5E4DF] bg-white">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#191B20] truncate">
                    Global Academy of Technology
                  </p>
                  <p className="text-[11px] text-[#686C75] truncate">
                    Bengaluru • Autonomous Institute, Affiliated to VTU
                  </p>
                </div>
                <img
                  src="/images/gat-logo.png"
                  alt="GAT Emblem"
                  className="h-8 w-auto object-contain shrink-0"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Role Selection Portals for New & Returning Users */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Link
            href="/login/participant"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#3457D5] transition-all group space-y-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded bg-[#E9EDFF] text-[#3457D5] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Users className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3457D5]">Students</span>
              <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
                Participant Portal
                <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#3457D5] group-hover:translate-x-1 transition-all" />
              </h2>
            </div>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Log in to register for workshops, hackathons, and guest seminars. Your digital QR admission tickets are stored directly in your passbook.
            </p>
          </Link>

          <Link
            href="/login/club"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#287A54] transition-all group space-y-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded bg-[#E8F5EE] text-[#287A54] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54]">Club Leads</span>
              <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
                Club Operations
                <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#287A54] group-hover:translate-x-1 transition-all" />
              </h2>
            </div>
            <p className="text-xs text-[#686C75] leading-relaxed">
              Designated club heads and staff: publish events, control seat limits, and launch entry gate QR scanners to admit registered students.
            </p>
          </Link>

          <Link
            href="/login/admin"
            className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] hover:border-[#6D28D9] transition-all group space-y-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Shield className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9]">Administration</span>
              <h2 className="text-lg font-semibold text-[#191B20] flex items-center justify-between">
                Admin Console
                <ArrowRight className="w-4 h-4 text-[#686C75] group-hover:text-[#6D28D9] group-hover:translate-x-1 transition-all" />
              </h2>
            </div>
            <p className="text-xs text-[#686C75] leading-relaxed">
              University administrators: oversee campus societies, assign club operators, audit attendance analytics, and manage platform roles.
            </p>
          </Link>
        </div>
      </section>

      {/* 2. Upcoming Events Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-end justify-between mb-8 pb-4 border-b border-[#E5E4DF]">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#191B20]">
              Upcoming Events
            </h2>
            <p className="text-sm text-[#686C75] mt-1">
              Real-time published sessions with open attendee passes.
            </p>
          </div>
          <Link
            href="/events"
            className="text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline flex items-center gap-1"
          >
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {events.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {events.map((event) => (
              <EventCard key={event.id} event={event} nowIso={guestNowIso} />
            ))}
          </div>
        ) : (
          <div className="border border-dashed border-[#E5E4DF] rounded-[6px] p-12 text-center bg-white">
            <p className="text-sm font-medium text-[#191B20]">No published events found</p>
            <p className="text-xs text-[#686C75] mt-1 max-w-sm mx-auto">
              Club organizers can publish hackathons, keynotes, or workshops directly from the workspace.
            </p>
            <Link
              href="/dashboard/events/new"
              className="mt-4 inline-flex items-center text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
            >
              Publish an event &rarr;
            </Link>
          </div>
        )}
      </section>

      {/* 3. The Operational Workflow */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-12">
          <div className="max-w-xl mb-10">
            <h2 className="text-2xl font-serif font-semibold text-[#191B20]">
              Engineered for verified attendance
            </h2>
            <p className="text-sm text-[#686C75] mt-2">
              Unlike decorative sign-up lists, CampusConnect enforces atomic database constraints so event operations run smoothly.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded bg-[#E9EDFF] flex items-center justify-center text-[#3457D5]">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-[#191B20] text-base">Atomic Capacity Limits</h3>
              <p className="text-xs text-[#686C75] leading-relaxed">
                Database row-level locks prevent overbooking even during rapid rush-registration periods.
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-10 h-10 rounded bg-[#E9EDFF] flex items-center justify-center text-[#3457D5]">
                <QrCode className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-[#191B20] text-base">Cryptographic QR Passes</h3>
              <p className="text-xs text-[#686C75] leading-relaxed">
                High-entropy tokens stored as SHA-256 hashes. Raw tickets can only be redeemed once.
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-10 h-10 rounded bg-[#E9EDFF] flex items-center justify-center text-[#3457D5]">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-[#191B20] text-base">Live Attendance Metrics</h3>
              <p className="text-xs text-[#686C75] leading-relaxed">
                Turnout rates computed against actual check-in timestamps, ready for CSV export and audit.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Developer Spotlight */}
      <DeveloperSpotlight />
    </div>
  );
}
