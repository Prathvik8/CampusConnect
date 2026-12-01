import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { Calendar, QrCode, Compass, User, CheckCircle2, Clock, Award, Download, ShieldCheck } from 'lucide-react';
import {
  getEffectiveRegistrationStatus,
  getWaitlistQueuePosition,
  getRegistrationPaymentDetails,
  getRegistrationRefundDetails,
  parseEventOperations,
  isEventCompleted,
} from '@/lib/eventOperationsHelper';
import { generateCertificateCode } from '@/lib/certificates';
import { CancelPassButton } from '@/components/events/CancelPassButton';

export default async function ParticipantDashboardPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login/participant');
  }

  const adminClient = createAdminClient();

  // 1 & 2. Fetch user profile and registrations in parallel
  const [{ data: profile }, { data: regWithAll, error: regAllErr }] = await Promise.all([
    adminClient.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    adminClient
      .from('registrations')
      .select(`
        id,
        status,
        ticket_token_hash,
        registered_at,
        payment_status,
        amount_paid,
        currency,
        payment_id,
        order_id,
        events (
          id,
          title,
          slug,
          category,
          venue,
          starts_at,
          ends_at,
          description,
          is_paid,
          price,
          organizations (name)
        ),
        event_checkins (
          checked_in_at,
          gate_name
        )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
  ]);

  let registrations: any[] = [];

  if (regAllErr || !regWithAll) {
    // Resilient fallback query using standard base schema columns
    const { data: regBase } = await adminClient
      .from('registrations')
      .select(`
        id,
        status,
        ticket_token_hash,
        registered_at,
        events (
          id,
          title,
          slug,
          category,
          venue,
          starts_at,
          ends_at,
          description,
          organizations (name)
        )
      `)
      .eq('user_id', user.id)
      .order('registered_at', { ascending: false });

    registrations = regBase || [];
  } else {
    registrations = regWithAll;
  }

  const getCheckin = (reg: any) => {
    if (!reg.event_checkins) return null;
    if (Array.isArray(reg.event_checkins)) {
      return reg.event_checkins[0] || null;
    }
    return reg.event_checkins;
  };

  const upcomingRegistrations =
    registrations?.filter((r) => !isEventCompleted(r.events)) || [];
  const pastRegistrations =
    registrations?.filter((r) => isEventCompleted(r.events)) || [];

  const activePasses =
    upcomingRegistrations.filter((r) => getEffectiveRegistrationStatus(r) === 'registered');
  const waitlistPasses =
    upcomingRegistrations.filter((r) => getEffectiveRegistrationStatus(r) === 'waitlisted');
  const attendedCount = registrations?.filter((r) => Boolean(getCheckin(r))).length || 0;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 sm:space-y-10">
      {/* Header Profile */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#E9EDFF] text-[#3457D5] text-xs font-semibold uppercase tracking-wider">
            <User className="w-3.5 h-3.5" /> Participant Passbook
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20] break-words">
            Welcome, {profile?.full_name || user.email}
          </h1>
          <p className="text-sm text-[#686C75]">
            Manage your verified event admissions, download QR tickets, track waitlists, and access certificates.
          </p>
        </div>

        <Link
          href="/events"
          className="inline-flex items-center justify-center gap-2 bg-[#3457D5] hover:bg-[#2643AA] text-white text-xs font-semibold uppercase tracking-wider px-4 py-2.5 rounded-[4px] transition-colors w-full sm:w-auto shrink-0"
        >
          <Compass className="w-4 h-4" /> Discover Events
        </Link>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
            Active Passes
          </span>
          <p className="text-3xl font-bold text-[#191B20]">{activePasses.length}</p>
          <p className="text-xs text-[#686C75]">Upcoming confirmed tickets</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A96818]">
            Waitlist Reservations
          </span>
          <p className="text-3xl font-bold text-[#A96818]">{waitlistPasses.length}</p>
          <p className="text-xs text-[#686C75]">Auto-promoted if spots open</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54]">
            Attended & Verified
          </span>
          <p className="text-3xl font-bold text-[#287A54]">{attendedCount}</p>
          <p className="text-xs text-[#686C75]">Participation certificates available</p>
        </div>
      </div>

      {/* Upcoming Passes List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-[#191B20]">Upcoming Event Passes</h2>
          <span className="text-xs text-[#686C75]">
            {upcomingRegistrations.length} upcoming {upcomingRegistrations.length === 1 ? 'reservation' : 'reservations'}
          </span>
        </div>

        {upcomingRegistrations.length > 0 ? (
          <div className="space-y-4">
            {upcomingRegistrations.map((reg) => {
              const event = (reg as any).events;
              const checkin = getCheckin(reg);
              const effStatus = getEffectiveRegistrationStatus(reg);
              const isWaitlisted = effStatus === 'waitlisted';
              const isCancelled = effStatus === 'cancelled';
              const isCheckedIn = Boolean(checkin);
              const payment = getRegistrationPaymentDetails(reg, event);
              const refund = getRegistrationRefundDetails(reg, event);
              const eventOperations = event ? parseEventOperations(event) : null;
              const isPaidEvent = Boolean((event as any)?.is_paid || eventOperations?.is_paid);

              return (
                <div
                  key={reg.id}
                  className="bg-white border border-[#E5E4DF] rounded-[6px] p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs hover:border-[#3457D5] transition-colors"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{event?.category || 'Event'}</Badge>
                      <span className="text-xs text-[#686C75]">
                        {event?.organizations?.name || 'Club'}
                      </span>
                      <Badge
                        variant={
                          isCancelled
                            ? 'error'
                            : isWaitlisted
                            ? 'warning'
                            : isCheckedIn
                            ? 'success'
                            : 'default'
                        }
                      >
                        {isCancelled
                          ? 'Cancelled'
                          : isWaitlisted
                          ? 'Waitlisted'
                          : isCheckedIn
                          ? 'Attended'
                          : 'Confirmed'}
                      </Badge>
                      {isPaidEvent ? (
                        isCancelled ? (
                          refund.refund_status === 'successful' ? (
                            <Badge variant="outline" className="bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD] text-[11px] font-semibold">
                              Refund Issued ₹{refund.refund_amount}
                            </Badge>
                          ) : refund.refund_status === 'processing' ? (
                            <Badge variant="warning" className="text-[11px]">
                              Refund Processing ₹{refund.refund_amount}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[#686C75] text-[11px]">
                              Non-Refundable
                            </Badge>
                          )
                        ) : payment.payment_status === 'paid' ? (
                          <Badge variant="outline" className="bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD] text-[11px] font-semibold">
                            Paid ₹{payment.amount_paid || eventOperations?.price || 0}
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-[11px]">
                            Payment Pending
                          </Badge>
                        )
                      ) : (
                        <Badge variant="outline" className="text-[#686C75] text-[11px]">
                          Free Admission
                        </Badge>
                      )}
                    </div>

                    <h3 className="text-base font-semibold text-[#191B20]">
                      {event?.title}
                    </h3>
                    <p className="text-xs text-[#686C75] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#3457D5]" />
                      {event && formatDate(event.starts_at)} • {event?.venue}
                    </p>

                    {isCancelled ? (
                      <div className="space-y-0.5 pt-1 text-[11px] text-[#B43C3C]">
                        <p className="font-semibold">
                          ✕ Admission revoked. This pass is inactive and invalid at entry gates.
                        </p>
                        {refund.cancellation_reason && (
                          <p className="text-[#686C75]">
                            Reason: {refund.cancellation_reason}
                          </p>
                        )}
                        {refund.refund_id && (
                          <p className="text-[#287A54] font-mono">
                            Razorpay Refund Ref: {refund.refund_id}
                          </p>
                        )}
                      </div>
                    ) : payment.payment_id ? (
                      <p className="text-[11px] text-[#686C75] font-mono">
                        Payment ID: {payment.payment_id}
                      </p>
                    ) : null}

                    {isCheckedIn && (
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <p className="text-[11px] text-[#287A54] flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Admitted at gate: {checkin.gate_name || 'Main Gate'}
                        </p>
                        <a
                          href={`/api/certificates/${reg.id}`}
                          download
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#287A54] bg-[#E8F5EE] border border-[#B7E2CD] hover:bg-[#D5EFE2] px-2 py-0.5 rounded transition-colors"
                        >
                          <Award className="w-3 h-3 text-[#A96818]" />
                          Download Certificate (PDF)
                        </a>
                      </div>
                    )}

                    {isWaitlisted && (
                      <p className="text-[11px] text-[#A96818] flex items-center gap-1 pt-1 font-medium">
                        <Clock className="w-3 h-3" /> In queue: Will auto-promote as soon as someone cancels.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <Link
                      href={`/tickets/${reg.id}`}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px] transition-colors flex-1 sm:flex-initial text-center"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      {isWaitlisted ? 'Waitlist Details' : 'View Pass'}
                    </Link>

                    {!isCancelled && !isCheckedIn && (
                      <CancelPassButton registrationId={reg.id} isWaitlist={isWaitlisted} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white border border-dashed border-[#E5E4DF] rounded-[6px] p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#191B20]">No active upcoming event passes</p>
            <p className="text-xs text-[#686C75] max-w-sm mx-auto">
              Explore upcoming hackathons, tech keynotes, and workshops on CampusConnect.
            </p>
            <Link
              href="/events"
              className="inline-flex items-center text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline pt-1"
            >
              Browse event directory &rarr;
            </Link>
          </div>
        )}
      </div>

      {/* Past / Completed Events Section */}
      {pastRegistrations.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-[#E5E4DF]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-[#191B20]">Past Events & History</h2>
              <p className="text-xs text-[#686C75]">Concluded events and participation certificates.</p>
            </div>
            <span className="text-xs text-[#686C75]">
              {pastRegistrations.length} {pastRegistrations.length === 1 ? 'record' : 'records'}
            </span>
          </div>

          <div className="space-y-3">
            {pastRegistrations.map((reg) => {
              const event = (reg as any).events;
              const checkin = getCheckin(reg);
              const effStatus = getEffectiveRegistrationStatus(reg);
              const isCancelled = effStatus === 'cancelled';
              const isCheckedIn = Boolean(checkin);
              const payment = getRegistrationPaymentDetails(reg, event);
              const eventOperations = event ? parseEventOperations(event) : null;
              const isPaidEvent = Boolean((event as any)?.is_paid || eventOperations?.is_paid);

              return (
                <div
                  key={reg.id}
                  className="bg-[#FAFAFA] border border-[#E5E4DF] rounded-[6px] p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{event?.category || 'Event'}</Badge>
                      <span className="text-xs text-[#686C75]">
                        {event?.organizations?.name || 'Club'}
                      </span>
                      <Badge
                        variant={
                          isCancelled
                            ? 'error'
                            : isCheckedIn
                            ? 'success'
                            : 'outline'
                        }
                      >
                        {isCancelled
                          ? 'Cancelled'
                          : isCheckedIn
                          ? 'Attended'
                          : 'Event Concluded'}
                      </Badge>
                      {isPaidEvent && (
                        <Badge variant="outline" className="text-[#686C75] text-[11px]">
                          ₹{payment.amount_paid || eventOperations?.price || 0}
                        </Badge>
                      )}
                    </div>

                    <h3 className="text-base font-semibold text-[#191B20]">
                      {event?.title}
                    </h3>
                    <p className="text-xs text-[#686C75] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#686C75]" />
                      Concluded • {event && formatDate(event.starts_at)} • {event?.venue}
                    </p>

                    {isCheckedIn ? (
                      <p className="text-[11px] text-[#287A54] flex items-center gap-1 font-medium pt-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified gate attendance on {formatDate(checkin.checked_in_at)}
                      </p>
                    ) : isCancelled ? (
                      <p className="text-[11px] text-[#B43C3C] pt-0.5">
                        Registration cancelled prior to event.
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#686C75] pt-0.5">
                        Event concluded. Admission pass expired.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    {isCheckedIn && (
                      <a
                        href={`/api/certificates/${reg.id}`}
                        download
                        className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#287A54] hover:bg-[#206344] text-white px-3.5 py-2 rounded-[4px] transition-colors flex-1 sm:flex-initial text-center"
                      >
                        <Award className="w-3.5 h-3.5 text-[#E8F5EE]" />
                        Certificate (PDF)
                      </a>
                    )}

                    <Link
                      href={`/tickets/${reg.id}`}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors flex-1 sm:flex-initial text-center"
                    >
                      View Details
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
