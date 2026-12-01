import { notFound, redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getAuthEmailMap } from '@/lib/supabase/emailCache';
import { ClubAdminActions } from '@/components/admin/ClubAdminActions';
import { AssignOperatorForm } from '@/components/admin/AssignOperatorForm';
import { Badge } from '@/components/ui/badge';
import { formatDate, stripHtmlCommentMeta } from '@/lib/utils';
import Link from 'next/link';
import { ArrowLeft, Users, Calendar, Mail, Building2 } from 'lucide-react';

interface ClubDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminClubDetailPage({ params }: ClubDetailPageProps) {
  const [{ id }, user] = await Promise.all([params, getFastServerUser()]);

  if (!user) {
    redirect('/login/admin');
  }

  const adminClient = createAdminClient();

  // Verify admin and fetch club details, operators, emails, and events in ONE parallel roundtrip
  const [
    { data: profile },
    { data: club, error },
    { data: operators },
    emailMap,
    { data: events },
  ] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).single(),
    adminClient.from('organizations').select('*').eq('id', id).single(),
    adminClient
      .from('organization_members')
      .select(`
        user_id,
        role,
        status,
        created_at,
        profiles (full_name)
      `)
      .eq('organization_id', id),
    getAuthEmailMap(adminClient, 250),
    adminClient.from('events').select('*').eq('organization_id', id).order('created_at', { ascending: false }),
  ]);

  if (profile?.role !== 'admin') {
    redirect('/login/admin');
  }

  if (error || !club) {
    notFound();
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <Link
          href="/admin/clubs"
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Clubs Directory
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-3 border-b border-[#E5E4DF] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-serif font-bold text-[#191B20]">{club.name}</h1>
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
            </div>
            <p className="text-xs text-[#686C75]">
              Identifier: <span className="font-mono">{club.slug}</span> • Created {formatDate(club.created_at)}
            </p>
          </div>

          <ClubAdminActions
            clubId={club.id}
            currentStatus={club.status as any}
            clubName={club.name}
          />
        </div>
      </div>

      {/* Club Meta Card */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#3457D5]" /> Official Email
          </span>
          <p className="text-sm font-semibold text-[#191B20]">{club.official_email || 'None'}</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#3457D5]" /> Institution
          </span>
          <p className="text-sm font-semibold text-[#191B20]">{club.institution_name || 'Global Academy of Technology, Bengaluru'}</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#3457D5]" /> Total Events
          </span>
          <p className="text-2xl font-bold text-[#191B20]">{events?.length || 0}</p>
        </div>
      </div>

      {/* Description */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] p-6 space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#686C75]">
          Mission & Description
        </h2>
        <p className="text-sm text-[#191B20] leading-relaxed whitespace-pre-line">
          {stripHtmlCommentMeta(club.description)}
        </p>
      </div>

      {/* Authorized Operators */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden space-y-4 p-5">
        <div>
          <h2 className="text-base font-semibold text-[#191B20]">Authorized Club Operators</h2>
          <p className="text-xs text-[#686C75]">
            Designated leads permitted to log into the club workspace and scan admissions.
          </p>
        </div>

        <div className="divide-y divide-[#E5E4DF] border border-[#E5E4DF] rounded-[6px] overflow-hidden">
          {operators && operators.length > 0 ? (
            operators.map((op, idx) => {
              const prof = (op as any).profiles;
              return (
                <div key={idx} className="p-4 flex items-center justify-between text-xs hover:bg-[#F7F6F2]/30 transition-colors">
                  <div>
                    <p className="font-semibold text-sm text-[#191B20]">{prof?.full_name || 'Operator'}</p>
                    <p className="text-[#686C75]">{emailMap[op.user_id] || 'Operator Lead'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase bg-[#E9EDFF] text-[#3457D5] px-2 py-0.5 rounded font-bold">
                      {op.role}
                    </span>
                    <Badge variant={op.status === 'active' ? 'success' : 'warning'}>
                      {op.status}
                    </Badge>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="p-6 text-xs text-[#686C75] text-center">No operators assigned yet.</p>
          )}
        </div>

        {/* Add Operator Form */}
        <AssignOperatorForm clubId={club.id} />
      </div>

      {/* Club Events Directory */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
        <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#191B20]">Events Hosted by {club.name}</h2>
            <p className="text-xs text-[#686C75]">
              All sessions, workshops, and hackathons published or drafted under this club.
            </p>
          </div>
          <Link
            href="/dashboard/events/new"
            className="text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
          >
            + Create Event
          </Link>
        </div>

        {events && events.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/50 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-4">Title & Venue</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Schedule</th>
                  <th className="p-4">Capacity</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#F7F6F2]/30 transition-colors">
                    <td className="p-4">
                      <p className="font-semibold text-sm text-[#191B20]">{ev.title}</p>
                      <p className="text-[#686C75]">{ev.venue}</p>
                    </td>
                    <td className="p-4">
                      <Badge variant="outline">{ev.category}</Badge>
                    </td>
                    <td className="p-4 text-[#686C75]">
                      {formatDate(ev.starts_at)}
                    </td>
                    <td className="p-4 text-[#191B20] font-medium">
                      {ev.capacity} seats
                    </td>
                    <td className="p-4">
                      <Badge
                        variant={
                          ev.status === 'published'
                            ? 'success'
                            : ev.status === 'draft'
                            ? 'warning'
                            : 'error'
                        }
                      >
                        {ev.status}
                      </Badge>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      <Link
                        href={`/check-in/${ev.id}`}
                        className="inline-flex items-center text-xs font-semibold text-[#287A54] hover:underline px-2.5 py-1 bg-[#E8F5EE] rounded"
                      >
                        Scan Gate
                      </Link>
                      <Link
                        href={`/dashboard/events/${ev.id}`}
                        className="inline-flex items-center text-xs font-semibold text-[#3457D5] hover:underline px-2.5 py-1 bg-[#E9EDFF] rounded"
                      >
                        Manage Roster
                      </Link>
                      <Link
                        href={`/events/${ev.slug}`}
                        className="inline-flex items-center text-xs font-semibold text-[#686C75] hover:underline px-2.5 py-1 bg-[#F7F6F2] rounded"
                      >
                        Public Page
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-[#686C75]">
            This club has not created any events yet.
          </div>
        )}
      </div>
    </div>
  );
}

