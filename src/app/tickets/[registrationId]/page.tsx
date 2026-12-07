import { notFound, redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import QRCode from 'qrcode';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import { Calendar, MapPin, CheckCircle, Clock, Award, Download, ExternalLink, ShieldCheck, CreditCard, CheckCircle2, AlertTriangle, IndianRupee } from 'lucide-react';
import {
  getEffectiveRegistrationStatus,
  getWaitlistQueuePosition,
  parseFullRegistrationResponses,
  parseEventOperations,
  getRegistrationPaymentDetails,
  isEventCompleted,
} from '@/lib/eventOperationsHelper';
import { generateCertificateCode } from '@/lib/certificates';
import { CancelPassButton } from '@/components/events/CancelPassButton';
import Link from 'next/link';

interface TicketPageProps {
  params: Promise<{ registrationId: string }>;
}

export default async function TicketPassPage({ params }: TicketPageProps) {
  const [{ registrationId }, user] = await Promise.all([params, getFastServerUser()]);

  if (!user) {
    redirect(`/login?next=/tickets/${registrationId}`);
  }

  const adminClient = createAdminClient();

  // Fetch registration details with event & checkin status
  const { data: registration, error } = await adminClient
    .from('registrations')
    .select(`
      *,
      events (
        id,
        title,
        slug,
        venue,
        starts_at,
        ends_at,
        category,
        description,
        is_paid,
        price,
        organizations (
          name
        )
      ),
      event_checkins (
        checked_in_at,
        gate_name
      )
    `)
    .eq('id', registrationId)
    .single();

  if (error || !registration) {
    notFound();
  }

  // Confirm ownership or authorized organizer
  if (registration.user_id !== user.id) {
    notFound();
  }

  const event = (registration as any).events;
  const checkin = Array.isArray((registration as any).event_checkins)
    ? (registration as any).event_checkins[0]
    : (registration as any).event_checkins;

  const effStatus = getEffectiveRegistrationStatus(registration);
  const eventOps = parseEventOperations(event);
  const paymentDetails = getRegistrationPaymentDetails(registration, event);
  const isPaidEvent = eventOps.is_paid && eventOps.price > 0;
  const isPaymentPending = isPaidEvent && paymentDetails.payment_status !== 'paid';
  const isPaymentPaid = paymentDetails.payment_status === 'paid' || (!isPaidEvent && paymentDetails.payment_status === 'free');

  const isWaitlisted = effStatus === 'waitlisted';
  const isCancelled = effStatus === 'cancelled';
  const isRegistered = effStatus === 'registered' && !isPaymentPending;
  const isCheckedIn = Boolean(checkin);
  const isCompleted = isEventCompleted(event);

  // If waitlisted, calculate queue position
  let waitlistPosition: number | undefined;
  if (isWaitlisted && event?.id) {
    const { data: eventRegs } = await adminClient
      .from('registrations')
      .select('id, user_id, status, ticket_token_hash, registered_at, created_at')
      .eq('event_id', event.id);
    waitlistPosition = getWaitlistQueuePosition(eventRegs || [], registration.id);
  }

  // Generate QR code data URL ONLY if payment is verified and event is actively upcoming
  let qrDataUrl = '';
  if (!isPaymentPending && !isWaitlisted && !isCancelled && !isCompleted) {
    const qrPayload = JSON.stringify({
      regId: registration.id,
      hash: registration.ticket_token_hash?.substring(0, 16) || '',
    });

    qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 260,
      margin: 1,
      color: {
        dark: '#191B20',
        light: '#FFFFFF',
      },
    });
  }

  const certCode = event ? generateCertificateCode(registration.id, event.slug) : '';
  const responses = parseFullRegistrationResponses(registration);

  return (
    <div className="max-w-xl mx-auto px-4 py-6 sm:py-12 space-y-5 sm:space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/participant/dashboard"
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20]"
        >
          &larr; All My Passes
        </Link>
        <span className="text-xs font-mono text-[#686C75]">
          PASS #{registration.id.substring(0, 8).toUpperCase()}
        </span>
      </div>

      {/* Ticket Board */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] overflow-hidden shadow-sm">
        {/* Top Header */}
        <div className="bg-[#191B20] text-white p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#E5E4DF]/80">
              {event?.organizations?.name || 'Campus Event'}
            </span>
            <Badge
              variant={
                isPaymentPending
                  ? 'warning'
                  : isCancelled
                  ? 'error'
                  : isWaitlisted
                  ? 'warning'
                  : isCompleted
                  ? isCheckedIn
                    ? 'success'
                    : 'default'
                  : isCheckedIn
                  ? 'success'
                  : 'default'
              }
            >
              {isPaymentPending
                ? 'Payment Pending'
                : isCancelled
                ? 'Cancelled'
                : isWaitlisted
                ? `Waitlist #${waitlistPosition || 1}`
                : isCompleted
                ? isCheckedIn
                  ? 'Attended & Verified'
                  : 'Event Concluded'
                : isCheckedIn
                ? 'Checked In'
                : 'Active Pass'}
            </Badge>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold leading-snug">{event?.title}</h1>
        </div>

        {/* Middle: Details */}
        <div className="p-4 sm:p-6 space-y-4 border-b border-dashed border-[#E5E4DF]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 text-xs">
            <div>
              <span className="text-[#686C75] uppercase block font-semibold">Start Time</span>
              <span className="font-medium text-[#191B20] mt-0.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#3457D5]" />
                {event && formatDate(event.starts_at)}
              </span>
            </div>
            <div>
              <span className="text-[#686C75] uppercase block font-semibold">Venue</span>
              <span className="font-medium text-[#191B20] mt-0.5 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#3457D5]" />
                {event?.venue}
              </span>
            </div>
          </div>

          {/* Form responses if any */}
          {Object.keys(responses).length > 0 && (
            <div className="p-3 bg-[#F7F6F2] border border-[#E5E4DF] rounded text-xs space-y-1">
              <span className="text-[10px] font-bold text-[#686C75] uppercase tracking-wider block">
                Submitted Registration Details:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                {Object.entries(responses).map(([k, v]) => (
                  <div key={k}>
                    <span className="text-[#686C75] capitalize">{k.replace(/^q_/, '').replace(/_/g, ' ')}: </span>
                    <span className="font-semibold text-[#191B20]">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payment Receipt Card */}
          {isPaidEvent && (
            <div className="p-4 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold uppercase tracking-wider text-[#191B20] flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#3457D5]" /> Payment Details
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    paymentDetails.payment_status === 'paid'
                      ? 'bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]'
                      : 'bg-[#FEF7EB] text-[#A96818] border border-[#FCE1B6]'
                  }`}
                >
                  {paymentDetails.payment_status === 'paid' ? 'Paid & Verified' : 'Pending Payment'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] pt-2 border-t border-[#E5E4DF]">
                <div>
                  <span className="text-[#686C75] block">Registration Fee:</span>
                  <span className="font-bold text-[#191B20] text-sm flex items-center">
                    ₹{paymentDetails.amount_paid || eventOps.price} <span className="text-[10px] font-normal text-[#686C75] ml-1">INR</span>
                  </span>
                </div>
                {paymentDetails.paid_at && (
                  <div>
                    <span className="text-[#686C75] block">Payment Date:</span>
                    <span className="font-medium text-[#191B20]">
                      {formatDate(paymentDetails.paid_at)}
                    </span>
                  </div>
                )}
                {paymentDetails.payment_id && (
                  <div className="col-span-2">
                    <span className="text-[#686C75] block">Razorpay Payment ID:</span>
                    <span className="font-mono text-[#191B20] text-[10px] break-all select-all">
                      {paymentDetails.payment_id}
                    </span>
                  </div>
                )}
                {paymentDetails.order_id && (
                  <div className="col-span-2">
                    <span className="text-[#686C75] block">Razorpay Order ID:</span>
                    <span className="font-mono text-[#686C75] text-[10px]">
                      {paymentDetails.order_id}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Gate Verification Status */}
          {isCheckedIn && (
            <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#287A54] font-semibold">
                <CheckCircle className="w-4 h-4" />
                <span>
                  Verified gate attendance on {formatDate(checkin.checked_in_at)} at {checkin.gate_name || 'Main Gate'}.
                </span>
              </div>

              {/* Verified Participation Certificate Module */}
              <div className="pt-2 border-t border-[#B7E2CD] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs text-[#287A54]">
                  <Award className="w-4 h-4 text-[#A96818]" />
                  <span className="font-bold">Verified Certificate Unlocked!</span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/certificates/${registration.id}`}
                    download
                    className="inline-flex items-center gap-1 bg-[#287A54] hover:bg-[#206344] text-white text-[11px] font-semibold uppercase px-3 py-1.5 rounded transition-colors"
                  >
                    <Download className="w-3 h-3" /> Download PDF
                  </a>
                  <Link
                    href={`/verify/${certCode}`}
                    className="inline-flex items-center gap-1 border border-[#B7E2CD] bg-white text-[#287A54] hover:bg-[#E8F5EE] text-[11px] font-semibold uppercase px-2.5 py-1.5 rounded transition-colors"
                  >
                    <ShieldCheck className="w-3 h-3" /> Verify
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Waitlist Banner */}
          {isWaitlisted && (
            <div className="p-4 bg-[#FEF7EB] border border-[#FCE1B6] rounded-[6px] space-y-2 text-xs text-[#A96818]">
              <div className="flex items-center gap-2 font-bold">
                <Clock className="w-4 h-4" />
                <span>Waitlist Queue Position #{waitlistPosition || 1}</span>
              </div>
              <p className="text-[11px] text-[#686C75] leading-relaxed">
                You are currently in line for an admission opening. If another participant cancels their reservation, our automated operations engine will immediately promote you to registered and dispatch an email with your active QR admission code.
              </p>
            </div>
          )}

          {isCancelled && (
            <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded-[4px] text-xs text-[#B43C3C]">
              This pass has been cancelled and cannot be scanned at admission.
            </div>
          )}

          {isCompleted && !isCheckedIn && !isCancelled && (
            <div className="p-4 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] text-xs text-[#686C75] space-y-1">
              <span className="font-bold text-[#191B20] block">This event has concluded</span>
              <p className="text-[11px] leading-relaxed">
                The scheduled session time has passed. This admission pass and its entry QR code have expired.
              </p>
            </div>
          )}
        </div>

        {/* Bottom: QR Code display or Completed/Waitlist/Pending Placeholder */}
        <div className="p-8 flex flex-col items-center justify-center bg-[#F7F6F2]/40 text-center space-y-4">
          {isPaymentPending ? (
            <div className="p-6 bg-white border border-[#FCE1B6] rounded-[8px] text-center max-w-xs space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-full bg-[#FEF7EB] text-[#A96818] flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#191B20] uppercase tracking-wider">
                  Payment Verification Pending
                </p>
                <p className="text-[11px] text-[#686C75] leading-normal">
                  Your admission QR ticket is only generated after your registration payment of ₹{eventOps.price} is completed and verified.
                </p>
              </div>
              {event?.slug && (
                <Link
                  href={`/events/${event.slug}`}
                  className="inline-block w-full py-2 bg-[#3457D5] hover:bg-[#2643AA] text-white text-xs font-semibold rounded-[4px] uppercase tracking-wider transition-colors"
                >
                  Complete Payment Now &rarr;
                </Link>
              )}
            </div>
          ) : isWaitlisted ? (
            <div className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] text-center max-w-xs space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-full bg-[#FEF7EB] text-[#A96818] flex items-center justify-center mx-auto">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#191B20] uppercase tracking-wider">
                  Admission QR Paused
                </p>
                <p className="text-[11px] text-[#686C75] leading-normal">
                  QR admission codes are activated immediately upon promotion from the waitlist.
                </p>
              </div>
            </div>
          ) : isCompleted ? (
            <div className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] text-center max-w-xs space-y-3 shadow-xs">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                  isCheckedIn ? 'bg-[#E8F5EE] text-[#287A54]' : 'bg-[#F7F6F2] text-[#686C75]'
                }`}
              >
                {isCheckedIn ? <Award className="w-6 h-6 text-[#A96818]" /> : <Clock className="w-6 h-6" />}
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#191B20] uppercase tracking-wider">
                  {isCheckedIn ? 'Attendance Verified' : 'Pass Expired'}
                </p>
                <p className="text-[11px] text-[#686C75] leading-normal">
                  {isCheckedIn
                    ? 'This event has concluded. Your admission pass was verified at the gate. Entry QR is closed.'
                    : 'This event has ended. The entry gate QR pass is deactivated and no longer valid for admission.'}
                </p>
              </div>
              {isCheckedIn && (
                <div className="pt-2">
                  <a
                    href={`/api/certificates/${registration.id}`}
                    download
                    className="inline-flex items-center gap-1.5 bg-[#287A54] hover:bg-[#206344] text-white text-xs font-semibold uppercase px-4 py-2 rounded transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> Download Certificate (PDF)
                  </a>
                </div>
              )}
            </div>
          ) : qrDataUrl ? (
            <div className="p-3 bg-white border border-[#E5E4DF] rounded-[6px] shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="QR Attendance Pass"
                className={`w-44 h-44 sm:w-48 sm:h-48 block ${isCancelled ? 'opacity-30 grayscale' : ''}`}
              />
            </div>
          ) : null}

          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#191B20] uppercase tracking-wider">
              {isPaymentPending
                ? 'Payment Required'
                : isWaitlisted
                ? 'Waitlist Reservation'
                : isCompleted
                ? isCheckedIn
                  ? 'Event Concluded'
                  : 'Event Concluded'
                : 'Admission QR Pass'}
            </p>
            <p className="text-[11px] text-[#686C75] max-w-xs">
              {isPaymentPending
                ? 'Finish the online registration payment to unlock your attendance pass.'
                : isWaitlisted
                ? 'We will notify you by email as soon as an attendee spot opens up.'
                : isCompleted
                ? isCheckedIn
                  ? 'Access and verify your participation credentials anytime from your passbook.'
                  : 'This event has concluded. Past registrations are retained in your history.'
                : 'Present this cryptographic QR at the entry gate for instant scanner check-in.'}
            </p>
          </div>

          {/* Cancellation Action for attendee */}
          {!isCancelled && !isCheckedIn && !isPaymentPending && !isCompleted && (
            <div className="pt-2 w-full max-w-xs flex justify-center">
              <CancelPassButton registrationId={registration.id} isWaitlist={isWaitlisted} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
