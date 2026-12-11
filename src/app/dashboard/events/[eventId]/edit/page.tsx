import { redirect, notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { parseEventOperations, getRegistrationPaymentDetails } from '@/lib/eventOperationsHelper';
import { formatDateTimeForInput } from '@/lib/utils';
import { EditEventForm } from '@/components/events/EditEventForm';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

interface EditEventPageProps {
  params: Promise<{ eventId: string }>;
}

export const dynamic = 'force-dynamic';

export default async function EditEventPage({ params }: EditEventPageProps) {
  const [{ eventId }, user] = await Promise.all([params, getFastServerUser()]);

  if (!user) {
    redirect(`/login?next=/dashboard/events/${eventId}/edit`);
  }

  const adminClient = createAdminClient();

  // 1. Fetch event, existing registrations, and caller profile in parallel
  const [{ data: event, error }, { data: eventRegs }, { data: profile }] = await Promise.all([
    adminClient.from('events').select('*, organizations(id, name, status)').eq('id', eventId).single(),
    adminClient.from('registrations').select('*').eq('event_id', eventId),
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
  ]);

  if (error || !event) {
    notFound();
  }

  const isAdmin = profile?.role === 'admin';
  if (!isAdmin) {
    if (profile?.role === 'participant') {
      redirect('/participant/dashboard');
    }
    const { data: membership } = await adminClient
      .from('organization_members')
      .select('role, status')
      .eq('organization_id', event.organization_id)
      .eq('user_id', user.id)
      .maybeSingle();

    const orgStatus = (event as any).organizations?.status;
    const isAuthorized =
      orgStatus !== 'suspended' &&
      orgStatus !== 'deleted' &&
      ((membership && membership.status !== 'suspended') || event.created_by === user.id);

    if (!isAuthorized) {
      return (
        <div className="max-w-md mx-auto my-20 p-6 bg-white border border-[#E5E4DF] rounded-[6px] text-center space-y-4 shadow-xs">
          <h2 className="text-lg font-bold text-[#B43C3C]">Unauthorized Event Edit</h2>
          <p className="text-xs text-[#686C75] leading-relaxed">
            You do not have active organizer permissions to edit events for {(event as any).organizations?.name || 'this club'}.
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
  }

  const { custom_questions, waitlist_enabled, clean_description, is_paid, price, refund_policy } = parseEventOperations(event);

  const hasPaidRegistrations = (eventRegs || []).some((r) => {
    const details = getRegistrationPaymentDetails(r, event);
    return details.payment_status === 'paid';
  });

  const startsAtDefault = formatDateTimeForInput(event.starts_at);
  const endsAtDefault = formatDateTimeForInput(event.ends_at);
  const deadlineDefault = formatDateTimeForInput(event.registration_deadline);

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <div>
        <Link
          href={`/dashboard/events/${event.id}`}
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Event Manage
        </Link>
        <h1 className="text-3xl font-serif font-bold text-[#191B20] mt-3">
          Edit Event Details
        </h1>
        <p className="text-sm text-[#686C75] mt-1">
          Update schedule, venue, attendee limits, pricing, and registration availability for {event.title}.
        </p>
      </div>

      <EditEventForm
        key={`${event.id}-${event.updated_at || ''}-${startsAtDefault}-${endsAtDefault}-${deadlineDefault}`}
        event={event}
        startsAtDefault={startsAtDefault}
        endsAtDefault={endsAtDefault}
        deadlineDefault={deadlineDefault}
        custom_questions={custom_questions}
        waitlist_enabled={waitlist_enabled}
        clean_description={clean_description}
        is_paid={is_paid}
        price={price}
        refund_policy={refund_policy}
        hasPaidRegistrations={hasPaidRegistrations}
      />
    </div>
  );
}
