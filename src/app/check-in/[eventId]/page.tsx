import { notFound, redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { QRScanner } from '@/components/checkin/QRScanner';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import { ArrowLeft, Users, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';

interface CheckinPageProps {
  params: Promise<{ eventId: string }>;
}

export default async function CheckinGatePage({ params }: CheckinPageProps) {
  const [{ eventId }, user] = await Promise.all([params, getFastServerUser()]);

  if (!user) {
    redirect(`/login?next=/check-in/${eventId}`);
  }

  const adminClient = createAdminClient();

  // 1. Fetch event and profile role in parallel
  const [{ data: event, error }, { data: profile }] = await Promise.all([
    adminClient.from('events').select('*, organizations(name, id)').eq('id', eventId).single(),
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
  ]);

  if (error || !event) {
    notFound();
  }

  const isAdmin = profile?.role === 'admin';

  // Verify membership if not admin
  const { data: membership } = !isAdmin
    ? await adminClient
        .from('organization_members')
        .select('role, status')
        .eq('organization_id', event.organization_id)
        .eq('user_id', user.id)
        .maybeSingle()
    : { data: null };

  const isMemberActive = Boolean(membership && membership.status !== 'suspended');

  // If not admin, not an active member, and not event creator
  if (!isAdmin && !isMemberActive && event.created_by !== user.id) {
    return (
      <div className="max-w-md mx-auto my-20 p-6 bg-white border border-[#E5E4DF] rounded-[6px] text-center space-y-4 shadow-xs">
        <h2 className="text-lg font-bold text-[#B43C3C]">Unauthorized Check-In Access</h2>
        <p className="text-xs text-[#686C75] leading-relaxed">
          You are not listed as an authorized organizer or staff member for {(event as any).organizations?.name || 'this club'}.
        </p>
        <Link
          href="/club/dashboard"
          className="inline-block text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
        >
          Return to Club Studio &rarr;
        </Link>
      </div>
    );
  }

  // 2. Fetch live metrics
  const { count: totalRegs } = await adminClient
    .from('registrations')
    .select('*', { count: 'exact', head: true })
    .eq('event_id', event.id)
    .eq('status', 'registered');

  const { count: checkedInCount } = await adminClient
    .from('event_checkins')
    .select('*, registrations!inner(event_id)', { count: 'exact', head: true })
    .eq('registrations.event_id', event.id);

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href={`/dashboard/events/${event.id}`}
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Event Manage
        </Link>
        <Badge variant="outline">Gate Scanner</Badge>
      </div>

      <div className="border-b border-[#E5E4DF] pb-5 space-y-2">
        <h1 className="text-2xl font-bold text-[#191B20]">{event.title}</h1>
        <p className="text-xs text-[#686C75]">
          {event.venue} • Starts {formatDate(event.starts_at)}
        </p>
      </div>

      {/* Live Check-in Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#3457D5]" /> Active Registrations
          </span>
          <p className="text-2xl font-bold text-[#191B20]">{totalRegs || 0}</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#287A54]" /> Verified Check-Ins
          </span>
          <p className="text-2xl font-bold text-[#287A54]">{checkedInCount || 0}</p>
        </div>
      </div>

      {/* QR Scanner Interface */}
      <QRScanner eventId={event.id} />
    </div>
  );
}
