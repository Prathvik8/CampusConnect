import { redirect, notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { parseEventOperations, getRegistrationPaymentDetails } from '@/lib/eventOperationsHelper';
import { EditEventForm } from '@/components/events/EditEventForm';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

interface EditEventPageProps {
  params: Promise<{ eventId: string }>;
}

export default async function EditEventPage({ params }: EditEventPageProps) {
  const [{ eventId }, user] = await Promise.all([params, getFastServerUser()]);

  if (!user) {
    redirect(`/login?next=/dashboard/events/${eventId}/edit`);
  }

  const adminClient = createAdminClient();

  // 1. Fetch event and existing registrations in parallel
  const [{ data: event, error }, { data: eventRegs }] = await Promise.all([
    adminClient.from('events').select('*, organizations(id, name)').eq('id', eventId).single(),
    adminClient.from('registrations').select('id, status, ticket_token_hash, payment_status').eq('event_id', eventId),
  ]);

  if (error || !event) {
    notFound();
  }

  const { custom_questions, waitlist_enabled, clean_description, is_paid, price, refund_policy } = parseEventOperations(event);

  const hasPaidRegistrations = (eventRegs || []).some((r) => {
    const details = getRegistrationPaymentDetails(r, event);
    return details.payment_status === 'paid';
  });

  // 2. Format datetimes for datetime-local inputs (YYYY-MM-DDTHH:mm)
  const formatForInput = (isoString: string | null) => {
    if (!isoString) return '';
    const d = new Date(isoString);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const startsAtDefault = formatForInput(event.starts_at);
  const endsAtDefault = formatForInput(event.ends_at);
  const deadlineDefault = formatForInput(event.registration_deadline);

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
