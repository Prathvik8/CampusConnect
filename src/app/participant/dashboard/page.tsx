import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { Calendar, QrCode, Compass, User, CheckCircle2, Clock, Award, ShieldAlert, ExternalLink } from 'lucide-react';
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
        *,
        events (
          *,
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
    // Resilient fallback query without join in case checkins table/relation differs
    const { data: regBase } = await adminClient
      .from('registrations')
      .select(`
        *,
        events (
          *,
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

  // Ignore abandoned unpaid checkout attempts (never completed payment and not explicitly cancelled)
  const visibleRegistrations = registrations.filter((r) => {
    const effStatus = getEffectiveRegistrationStatus(r);
    if (effStatus !== 'cancelled') return true;
    const payment = getRegistrationPaymentDetails(r, r.events);
    const refund = getRegistrationRefundDetails(r, r.events);
    const isAbandonedCheckout =
      payment.payment_status === 'pending' &&
      !refund.cancellation_reason &&
      refund.refund_status === 'none' &&
      !r.cancelled_at;
    return !isAbandonedCheckout;
  });

  const upcomingPasses = visibleRegistrations.filter((r) => {
    if (isEventCompleted(r.events)) return false;
    const effStatus = getEffectiveRegistrationStatus(r);
    return effStatus === 'registered' || effStatus === 'waitlisted';
  });

  const cancelledUpcoming = visibleRegistrations.filter(
    (r) => !isEventCompleted(r.events) && getEffectiveRegistrationStatus(r) === 'cancelled'
  );

  const pastRegistrations = visibleRegistrations.filter((r) => isEventCompleted(r.events));

  const activePasses =
    upcomingPasses.filter((r) => getEffectiveRegistrationStatus(r) === 'registered');
  const waitlistPasses =
    upcomingPasses.filter((r) => getEffectiveRegistrationStatus(r) === 'waitlisted');
  const attendedCount = visibleRegistrations.filter((r) => Boolean(getCheckin(r))).length || 0;
  const userRole = profile?.role || 'participant';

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

      {(userRole === 'club' || userRole === 'admin') && (
        <div className="p-4 bg-[#FEF7EB] border border-[#FCE1B6] rounded-[6px] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#A96818]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Signed in with a {userRole === 'admin' ? 'University Admin' : 'Club Lead'} account
              </p>
              <p className="text-[11px] text-[#686C75] mt-0.5">
                Organizer and administrator accounts manage campus events and cannot claim new attendee passes. Use a student participant account to register for events.
              </p>
            </div>
          </div>
          <Link
            href={userRole === 'admin' ? '/admin/dashboard' : '/club/dashboard'}
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-white border border-[#FCE1B6] hover:bg-[#FFF9EF] text-[#A96818] px-3.5 py-2 rounded-[4px] shrink-0"
          >
            Open {userRole === 'admin' ? 'Admin Console' : 'Club Studio'} &rarr;
          </Link>
        </div>
      )}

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

      {/* Upcoming Passes List (Confirmed & Waitlisted only) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-[#191B20]">Upcoming Event Passes</h2>
          <span className="text-xs text-[#686C75]">
            {upcomingPasses.length} upcoming {upcomingPasses.length === 1 ? 'pass' : 'passes'}
          </span>
        </div>

        {upcomingPasses.length > 0 ? (
          <div className="space-y-4">
            {upcomingPasses.map((reg) => {
              const event = (reg as any).events;
              const checkin = getCheckin(reg);
              const effStatus = getEffectiveRegistrationStatus(reg);
              const isWaitlisted = effStatus === 'waitlisted';
              const isCheckedIn = Boolean(checkin);
              const payment = getRegistrationPaymentDetails(reg, event);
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
                          isWaitlisted
                            ? 'warning'
                            : isCheckedIn
                            ? 'success'
                            : 'default'
                        }
                      >
                        {isWaitlisted
                          ? 'Waitlisted'
                          : isCheckedIn
                          ? 'Attended'
                          : 'Confirmed'}
                      </Badge>
                      {isPaidEvent ? (
                        payment.payment_status === 'paid' ? (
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

                    {payment.payment_id && (
                      <p className="text-[11px] text-[#686C75] font-mono">
                        Payment ID: {payment.payment_id}
                      </p>
                    )}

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

                    {!isCheckedIn && (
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

      {/* Cancelled Registrations & Refund Status */}
      {cancelledUpcoming.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-[#E5E4DF]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-[#191B20]">Cancelled Registrations &amp; Refunds</h2>
              <p className="text-xs text-[#686C75]">Passes you cancelled for upcoming events and their refund status.</p>
            </div>
            <span className="text-xs text-[#686C75]">
              {cancelledUpcoming.length} {cancelledUpcoming.length === 1 ? 'record' : 'records'}
            </span>
          </div>

          <div className="space-y-3">
            {cancelledUpcoming.map((reg) => {
              const event = (reg as any).events;
              const refund = getRegistrationRefundDetails(reg, event);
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
                      <Badge variant="error">Cancelled</Badge>
                      {isPaidEvent && (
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
                      )}
                    </div>

                    <h3 className="text-base font-semibold text-[#191B20]">
                      {event?.title}
                    </h3>
                    <p className="text-xs text-[#686C75] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#686C75]" />
                      {event && formatDate(event.starts_at)} • {event?.venue}
                    </p>

                    {refund.cancellation_reason && (
                      <p className="text-[11px] text-[#686C75] pt-0.5">
                        Reason: {refund.cancellation_reason}
                      </p>
                    )}
                    {refund.refund_id && (
                      <p className="text-[11px] text-[#287A54] font-mono">
                        Razorpay Refund Ref: {refund.refund_id}
                      </p>
                    )}
                  </div>

                  {event?.slug && (
                    <Link
                      href={`/events/${event.slug}`}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors w-full sm:w-auto text-center"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Event Page
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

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
