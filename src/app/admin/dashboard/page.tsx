import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { Shield, Building2, Users, Calendar, ArrowRight, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';

export default async function AdminDashboardPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login/admin');
  }

  const adminClient = createAdminClient();

  // Confirm admin role and fetch non-financial telemetry in ONE parallel roundtrip
  const [
    { data: profile },
    { count: totalClubs },
    { count: totalActiveClubs },
    { count: totalParticipants },
    { count: totalEvents },
    { count: totalPublishedEvents },
    { count: totalRegistrations },
    { data: recentClubs },
    { data: rawEvents },
  ] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).single(),
    adminClient.from('organizations').select('*', { count: 'exact', head: true }).neq('status', 'deleted'),
    adminClient.from('organizations').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    adminClient.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'participant'),
    adminClient.from('events').select('*', { count: 'exact', head: true }),
    adminClient.from('events').select('*', { count: 'exact', head: true }).eq('status', 'published'),
    adminClient.from('registrations').select('*', { count: 'exact', head: true }).eq('status', 'registered'),
    adminClient.from('organizations').select('*').neq('status', 'deleted').order('created_at', { ascending: false }).limit(5),
    adminClient.from('events').select('*, organizations(name)').order('created_at', { ascending: false }).limit(5),
  ]);

  if (profile?.role !== 'admin') {
    redirect('/login/admin');
  }

  const recentEvents = (rawEvents || []).map((e: any) => ({
    ...e,
    orgName: e.organizations?.name || 'Campus Club',
  }));

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#FEF7EB] text-[#A96818] text-xs font-semibold uppercase tracking-wider mb-1">
            <Shield className="w-3.5 h-3.5" /> University Administrator Console
          </div>
          <h1 className="text-3xl font-serif font-bold text-[#191B20]">
            System Administration
          </h1>
          <p className="text-sm text-[#686C75] mt-1">
            Campus-wide registry: club provisioning, operator credentials, and general event moderation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/clubs"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors"
          >
            Manage Clubs
          </Link>
          <Link
            href="/admin/users"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors"
          >
            Manage Users
          </Link>
          <Link
            href="/admin/clubs/new"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Provision Club
          </Link>
        </div>
      </div>

      {/* Live Statistics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/admin/clubs"
          className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 hover:border-[#3457D5]/60 transition-colors block"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-[#3457D5]" /> Authorized Clubs
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{totalActiveClubs || 0}</p>
          <p className="text-xs text-[#686C75]">{totalClubs || 0} registered total &rarr;</p>
        </Link>

        <Link
          href="/admin/users"
          className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 hover:border-[#3457D5]/60 transition-colors block"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#3457D5]" /> Registered Students
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{totalParticipants || 0}</p>
          <p className="text-xs text-[#686C75]">Verified accounts directory &rarr;</p>
        </Link>

        <Link
          href="/events"
          className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 hover:border-[#287A54]/60 transition-colors block"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#287A54]" /> Published Events
          </span>
          <p className="text-3xl font-bold text-[#287A54]">{totalPublishedEvents || 0}</p>
          <p className="text-xs text-[#686C75]">{totalEvents || 0} overall created &rarr;</p>
        </Link>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#A96818]" /> Confirmed Passes
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{totalRegistrations || 0}</p>
          <p className="text-xs text-[#686C75]">Active student admissions</p>
        </div>
      </div>

      {/* Platform Activity & Registration Overview (Non-Financial) */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E4DF] pb-3">
          <div>
            <h2 className="text-base font-semibold text-[#191B20]">
              Campus Platform Activity & Registration Overview
            </h2>
            <p className="text-xs text-[#686C75] mt-0.5">
              General platform operations, authorized campus societies, and attendee enrollment health.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#287A54] bg-[#E8F5EE] px-2.5 py-1 rounded">
            Platform Healthy
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-3 bg-[#F7F6F2] rounded-[4px] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#686C75]">
              Active Registrations
            </span>
            <p className="text-xl font-bold text-[#191B20]">{totalRegistrations || 0}</p>
            <span className="text-[10px] text-[#686C75]">Student ticket claims</span>
          </div>

          <div className="p-3 bg-[#E8F5EE] rounded-[4px] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#287A54]">
              Active Societies
            </span>
            <p className="text-xl font-bold text-[#287A54]">{totalActiveClubs || 0}</p>
            <span className="text-[10px] text-[#287A54]">{totalClubs || 0} recognized total</span>
          </div>

          <div className="p-3 bg-[#E9EDFF] rounded-[4px] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#3457D5]">
              Live Campus Events
            </span>
            <p className="text-xl font-bold text-[#3457D5]">{totalPublishedEvents || 0}</p>
            <span className="text-[10px] text-[#3457D5]">{totalEvents || 0} scheduled</span>
          </div>

          <div className="p-3 bg-[#FEF7EB] rounded-[4px] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#A96818]">
              Student Directory
            </span>
            <p className="text-xl font-bold text-[#A96818]">{totalParticipants || 0}</p>
            <span className="text-[10px] text-[#A96818]">Enrolled students</span>
          </div>
        </div>
      </div>

      {/* Recent Clubs & Recent Events 2-Col */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Recent Clubs */}
        <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
          <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#191B20]">Recent Campus Clubs</h2>
            <Link
              href="/admin/clubs"
              className="text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline flex items-center gap-1"
            >
              All clubs <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-[#E5E4DF]">
            {recentClubs && recentClubs.length > 0 ? (
              recentClubs.map((club) => (
                <div key={club.id} className="p-4 flex items-center justify-between hover:bg-[#F7F6F2]/30 transition-colors">
                  <div>
                    <h3 className="font-semibold text-sm text-[#191B20]">{club.name}</h3>
                    <p className="text-xs text-[#686C75]">{club.official_email || club.slug}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        club.status === 'active'
                          ? 'success'
                          : club.status === 'suspended'
                          ? 'warning'
                          : 'error'
                      }
                    >
                      {club.status}
                    </Badge>
                    <Link
                      href={`/admin/clubs/${club.id}`}
                      className="text-xs font-semibold text-[#3457D5] hover:underline"
                    >
                      Inspect
                    </Link>
                  </div>
                </div>
              ))
            ) : (
              <p className="p-8 text-center text-xs text-[#686C75]">No clubs provisioned yet.</p>
            )}
          </div>
        </div>

        {/* Recent Events */}
        <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
          <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#191B20]">Recently Created Events</h2>
            <Link
              href="/events"
              className="text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline flex items-center gap-1"
            >
              Directory <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-[#E5E4DF]">
            {recentEvents && recentEvents.length > 0 ? (
              recentEvents.map((ev) => (
                <div key={ev.id} className="p-4 flex items-center justify-between hover:bg-[#F7F6F2]/30 transition-colors">
                  <div>
                    <h3 className="font-semibold text-sm text-[#191B20]">{ev.title}</h3>
                    <p className="text-xs text-[#686C75]">
                      {ev.orgName} • {formatDate(ev.starts_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={ev.status === 'published' ? 'success' : 'outline'}>
                      {ev.status}
                    </Badge>
                    <Link
                      href={`/dashboard/events/${ev.id}`}
                      className="text-xs font-semibold text-[#3457D5] hover:underline px-2 py-0.5 bg-[#E9EDFF] rounded"
                    >
                      Manage
                    </Link>
                    <Link
                      href={`/check-in/${ev.id}`}
                      className="text-xs font-semibold text-[#287A54] hover:underline px-2 py-0.5 bg-[#E8F5EE] rounded"
                    >
                      Gate
                    </Link>
                  </div>
                </div>
              ))
            ) : (
              <p className="p-8 text-center text-xs text-[#686C75]">No events created yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
