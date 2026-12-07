import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getCachedEventBySlug } from '@/lib/data/cache';
import { Badge } from '@/components/ui/badge';
import { RegisterButton } from '@/components/events/RegisterButton';
import {
  parseEventOperations,
  getEffectiveRegistrationStatus,
  getWaitlistQueuePosition,
  getRegistrationPaymentDetails,
  getRegistrationWindowState,
} from '@/lib/eventOperationsHelper';
import { parseClubProfile } from '@/lib/clubProfileHelper';
import { formatRefundPolicy } from '@/lib/refundPolicyHelper';
import { Calendar, MapPin, Users, Building, ShieldAlert, ArrowLeft, Clock } from 'lucide-react';
import { formatDate, formatShortDate, formatTime, stripHtmlCommentMeta } from '@/lib/utils';
import Link from 'next/link';

interface EventDetailPageProps {
  params: Promise<{ slug: string }>;
}

export default async function EventDetailPage({ params }: EventDetailPageProps) {
  const { slug } = await params;
  const adminClient = createAdminClient();

  // Parallel fetch: cached event metadata + fast local JWKS user session
  const [rawEvent, user] = await Promise.all([
    getCachedEventBySlug(slug),
    getFastServerUser(),
  ]);

  if (!rawEvent || rawEvent.status !== 'published') {
    notFound();
  }

  const hostOrg = (rawEvent as any).organizations || null;
  const hostClubProfile = hostOrg ? parseClubProfile(hostOrg) : null;
  const { custom_questions, waitlist_enabled, clean_description, is_paid, price, refund_policy } = parseEventOperations(rawEvent);
  const refundPolicyInfo = formatRefundPolicy(refund_policy);

  // 2. Fetch registrations & user profile in parallel
  const [regsRes, profileRes] = await Promise.all([
    adminClient
      .from('registrations')
      .select('id, user_id, status, ticket_token_hash, registered_at, created_at, payment_status, amount_paid, payment_id')
      .eq('event_id', rawEvent.id),
    user
      ? adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const allRegs = regsRes.data || [];
  const activeRegistrations = allRegs.filter(
    (r) => getEffectiveRegistrationStatus(r) === 'registered'
  );
  const waitlistedRegistrations = allRegs.filter(
    (r) => getEffectiveRegistrationStatus(r) === 'waitlisted'
  );

  const activeCount = activeRegistrations.length;
  const seatsLeft = Math.max(0, rawEvent.capacity - activeCount);
  const isFull = seatsLeft <= 0;

  let isRegistered = false;
  let isWaitlisted = false;
  let waitlistPosition: number | undefined;
  let userRegistrationId: string | undefined;
  let isClubOrAdmin = false;
  let userPaymentStatus: string = is_paid ? 'pending' : 'free';

  if (user) {
    const profile = profileRes.data;
    if (profile?.role === 'club' || profile?.role === 'admin') {
      isClubOrAdmin = true;
    }

    const userReg = allRegs.find((r) => r.user_id === user.id);
    if (userReg) {
      const eff = getEffectiveRegistrationStatus(userReg);
      const payment = getRegistrationPaymentDetails(userReg, rawEvent);
      userRegistrationId = userReg.id;
      userPaymentStatus = payment.payment_status;

      if (eff === 'registered') {
        isRegistered = true;
      } else if (eff === 'waitlisted') {
        isWaitlisted = true;
        waitlistPosition = getWaitlistQueuePosition(allRegs, userReg.id);
      }
    }
  }

  const clubDisplayName = hostOrg?.name || 'Campus Club';

  const { isClosed, isEventEnded } = getRegistrationWindowState(rawEvent);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-12 space-y-6 sm:space-y-10">
      <Link
        href="/events"
        className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider font-semibold text-[#686C75] hover:text-[#191B20] transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to directory
      </Link>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{rawEvent.category}</Badge>
          {is_paid ? (
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-[4px] bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]">
              ₹{price} INR
            </span>
          ) : (
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-[4px] bg-[#F7F6F2] text-[#686C75] border border-[#E5E4DF]">
              Free Entry
            </span>
          )}
          <span className="text-xs text-[#686C75]">•</span>
          <span className="text-xs font-medium text-[#686C75]">
            Organized by{' '}
            {hostOrg?.slug ? (
              <Link href={`/clubs/${hostOrg.slug}`} className="text-[#3457D5] hover:underline font-semibold">
                {hostOrg.name}
              </Link>
            ) : (
              hostOrg?.name || 'Campus Organization'
            )}
          </span>
        </div>

        <h1 className="text-2xl sm:text-5xl font-serif font-bold text-[#191B20] leading-tight">
          {rawEvent.title}
        </h1>

        {/* Mobile Quick Registration Jump Bar */}
        <div className="md:hidden flex items-center justify-between gap-3 p-3.5 bg-white border border-[#E5E4DF] rounded-[6px] shadow-xs">
          <div>
            <span className="text-[10px] uppercase font-semibold text-[#686C75] block">
              {is_paid ? 'Admission Fee' : 'Campus Entry'}
            </span>
            <span className="text-base font-bold text-[#191B20]">
              {is_paid ? `₹${price}` : 'Free'}
            </span>
            <span className="text-[11px] text-[#686C75] ml-2">
              • {seatsLeft > 0 ? `${seatsLeft} seats left` : 'At capacity'}
            </span>
          </div>
          <a
            href="#register-card"
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-[4px] bg-[#3457D5] text-white text-xs font-semibold uppercase tracking-wider shrink-0"
          >
            {isRegistered ? 'View Pass ↓' : isWaitlisted ? 'Waitlist ↓' : 'Register ↓'}
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
        {/* Left: Event Details & Description */}
        <div className="md:col-span-2 space-y-6 sm:space-y-8">
          {rawEvent.poster_path && (
            <div className="rounded-[8px] overflow-hidden border border-[#E5E4DF] bg-[#F7F6F2] shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={rawEvent.poster_path}
                alt={rawEvent.title}
                className="w-full max-h-[520px] object-contain mx-auto"
              />
            </div>
          )}

          <div className="p-4 sm:p-6 bg-white border border-[#E5E4DF] rounded-[6px] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#191B20]">
            <div className="flex items-start gap-3">
              <Calendar className="w-4 h-4 text-[#3457D5] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold uppercase text-[#686C75]">Event Schedule</p>
                <p className="mt-0.5 font-medium">
                  Starts: {formatDate(rawEvent.starts_at)}
                </p>
                <p className="text-[#686C75]">
                  Ends:{' '}
                  {formatShortDate(rawEvent.starts_at) === formatShortDate(rawEvent.ends_at)
                    ? formatTime(rawEvent.ends_at)
                    : formatDate(rawEvent.ends_at)}
                </p>
                {rawEvent.registration_deadline && (
                  <p className="text-[#3457D5] font-medium mt-1">
                    Registration closes: {formatDate(rawEvent.registration_deadline)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#3457D5] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold uppercase text-[#686C75]">Venue Location</p>
                <p className="mt-0.5 font-medium">{rawEvent.venue}</p>
                <p className="text-[#686C75]">Campus facility</p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E5E4DF] rounded-[6px] p-4 sm:p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#191B20]">About this event</h2>
            <div className="text-sm text-[#191B20]/80 leading-relaxed whitespace-pre-line">
              {clean_description || rawEvent.description}
            </div>
          </div>

          {/* Custom Questions notice if any */}
          {custom_questions.length > 0 && (
            <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-2 text-xs">
              <p className="font-semibold text-[#191B20] uppercase tracking-wider text-[11px]">
                Registration Information Required
              </p>
              <p className="text-[#686C75]">
                Attendees will be prompted to provide: {custom_questions.map((q) => q.label).join(', ')}.
              </p>
            </div>
          )}

          {hostOrg && (
            <div className="bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] p-4 sm:p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building className="w-4 h-4 text-[#3457D5]" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#191B20]">
                    Host Club: {hostOrg.name}
                  </span>
                </div>
                {hostOrg.slug && (
                  <Link
                    href={`/clubs/${hostOrg.slug}`}
                    className="text-xs font-semibold text-[#3457D5] hover:underline"
                  >
                    View Club Profile &rarr;
                  </Link>
                )}
              </div>
              {(hostClubProfile?.short_description || hostClubProfile?.clean_description) && (
                <p className="text-xs text-[#686C75] leading-relaxed">
                  {stripHtmlCommentMeta(hostClubProfile.short_description || hostClubProfile.clean_description)}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right: Registration Card */}
        <div id="register-card" className="space-y-6 scroll-mt-24">
          <div className="bg-white border border-[#E5E4DF] rounded-[6px] p-5 sm:p-6 space-y-5 md:sticky md:top-24 shadow-[0_2px_4px_rgba(0,0,0,0.02)]">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E4DF]">
              <span className="text-xs uppercase font-semibold text-[#686C75]">Pass Price</span>
              {is_paid ? (
                <div className="text-right">
                  <span className="text-xl font-bold text-[#191B20]">₹{price}</span>
                  <span className="text-[10px] text-[#686C75] block uppercase font-mono">Online Payment</span>
                </div>
              ) : (
                <span className="text-base font-bold text-[#287A54]">Free (Campus Student)</span>
              )}
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#686C75] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Total Capacity
                </span>
                <span className="font-medium text-[#191B20]">{rawEvent.capacity} seats</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#686C75]">Available Passes</span>
                <span className={`font-semibold ${seatsLeft <= 5 && seatsLeft > 0 ? 'text-[#A96818]' : 'text-[#191B20]'}`}>
                  {seatsLeft > 0 ? `${seatsLeft} remaining` : 'At Capacity'}
                </span>
              </div>
              {rawEvent.registration_deadline && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-dashed border-[#E5E4DF]">
                  <span className="text-[#686C75] shrink-0">Reg. Closes</span>
                  <span className={`font-medium text-right ${isClosed ? 'text-[#B43C3C]' : 'text-[#191B20]'}`}>
                    {formatDate(rawEvent.registration_deadline)}
                  </span>
                </div>
              )}
              {waitlistedRegistrations.length > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-dashed border-[#E5E4DF] text-[11px]">
                  <span className="text-[#A96818] flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Waitlist Queue
                  </span>
                  <span className="font-semibold text-[#A96818]">
                    {waitlistedRegistrations.length} students waiting
                  </span>
                </div>
              )}

              {is_paid && (
                <div className="pt-2.5 border-t border-[#E5E4DF] space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#686C75] flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5 text-[#3457D5]" /> Refund Policy
                    </span>
                    <span className="font-semibold text-[#287A54] bg-[#E8F5EE] border border-[#B7E2CD] px-2 py-0.5 rounded text-[10px]">
                      {refundPolicyInfo.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#686C75] leading-relaxed">
                    {refundPolicyInfo.summary}
                  </p>
                </div>
              )}
            </div>

            <RegisterButton
              eventId={rawEvent.id}
              eventSlug={rawEvent.slug}
              eventTitle={rawEvent.title}
              isRegistered={isRegistered}
              isWaitlisted={isWaitlisted}
              waitlistPosition={waitlistPosition}
              registrationId={userRegistrationId}
              isClosed={isClosed}
              isEventEnded={isEventEnded}
              isFull={isFull}
              isAuthenticated={Boolean(user)}
              isClubOrAdmin={isClubOrAdmin}
              customQuestions={custom_questions}
              isPaid={is_paid}
              price={price}
              clubName={clubDisplayName}
              paymentStatus={userPaymentStatus}
            />

            <div className="pt-2 text-[11px] text-[#686C75] leading-normal flex items-start gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#3457D5]" />
              <span>
                Ticket passes generate an admission cryptographic QR verified at the gate. Attendance unlocks participation certificates.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
