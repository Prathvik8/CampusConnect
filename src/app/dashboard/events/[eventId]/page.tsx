import { notFound, redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { getAuthEmailMap } from '@/lib/supabase/emailCache';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import { SendRemindersButton } from '@/components/events/SendRemindersButton';
import {
  getEffectiveRegistrationStatus,
  parseFullRegistrationResponses,
  parseEventOperations,
  getRegistrationPaymentDetails,
} from '@/lib/eventOperationsHelper';
import { generateCertificateCode } from '@/lib/certificates';
import {
  Calendar,
  Users,
  QrCode,
  Download,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Award,
  HelpCircle,
  CreditCard,
  IndianRupee,
} from 'lucide-react';
import Link from 'next/link';

interface ManageEventProps {
  params: Promise<{ eventId: string }>;
}

export const dynamic = 'force-dynamic';

export default async function ManageEventPage({ params }: ManageEventProps) {
  const [{ eventId }, user] = await Promise.all([params, getFastServerUser()]);

  if (!user) {
    redirect(`/login?next=/dashboard/events/${eventId}`);
  }

  const adminClient = createAdminClient();

  // 1. Fetch event, profile role, and schema capabilities in parallel
  const [{ data: event, error }, { data: profile }, caps] = await Promise.all([
    adminClient.from('events').select('*, organizations(id, name, slug)').eq('id', eventId).single(),
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    getSchemaCapabilities(adminClient),
  ]);

  if (error || !event) {
    notFound();
  }

  const { custom_questions, is_paid, price } = parseEventOperations(event);
  const isAdmin = profile?.role === 'admin';

  // 2. Fetch membership (if needed), attendee registrations, and email lookup cache in parallel
  const regSelectCols = caps.hasCustomResponses
    ? `id, status, ticket_token_hash, registered_at, custom_responses, user_id, payment_status, amount_paid, payment_id, profiles (full_name), event_checkins (checked_in_at, gate_name)`
    : `id, status, ticket_token_hash, registered_at, user_id, payment_status, amount_paid, payment_id, profiles (full_name), event_checkins (checked_in_at, gate_name)`;

  const [membershipRes, regsRes, emailMap] = await Promise.all([
    !isAdmin
      ? adminClient
          .from('organization_members')
          .select('role')
          .eq('organization_id', event.organization_id)
          .eq('user_id', user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    adminClient
      .from('registrations')
      .select(regSelectCols)
      .eq('event_id', event.id)
      .order('registered_at', { ascending: false }),
    getAuthEmailMap(adminClient, 250),
  ]);

  if (!isAdmin && !membershipRes.data && event.created_by !== user.id) {
    return (
      <div className="max-w-md mx-auto my-20 p-6 bg-white border border-[#E5E4DF] rounded-[6px] text-center space-y-4 shadow-xs">
        <h2 className="text-lg font-bold text-[#B43C3C]">Unauthorized Event Access</h2>
        <p className="text-xs text-[#686C75] leading-relaxed">
          You do not have operator permissions to manage events for {(event as any).organizations?.name || 'this club'}.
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

  const registrations: any[] = (regsRes.data as any[]) || [];

  const getCheckin = (reg: any) => {
    if (!reg.event_checkins) return null;
    if (Array.isArray(reg.event_checkins)) {
      return reg.event_checkins[0] || null;
    }
    return reg.event_checkins;
  };

  const activeRegistrations =
    registrations?.filter((r) => getEffectiveRegistrationStatus(r) === 'registered') || [];

  const waitlistedRegistrations =
    registrations
      ?.filter((r) => getEffectiveRegistrationStatus(r) === 'waitlisted')
      .sort((a, b) => {
        const timeA = new Date(a.registered_at || 0).getTime();
        const timeB = new Date(b.registered_at || 0).getTime();
        return timeA - timeB;
      }) || [];

  const checkedInCount = activeRegistrations.filter((r) => Boolean(getCheckin(r))).length;
  const turnoutPercent =
    activeRegistrations.length > 0 ? Math.round((checkedInCount / activeRegistrations.length) * 100) : 0;

  // Payment & Revenue telemetry
  let totalRevenue = 0;
  let paidCount = 0;
  let pendingPaymentCount = 0;
  let freeCount = 0;

  for (const reg of registrations || []) {
    const p = getRegistrationPaymentDetails(reg, event);
    if (p.payment_status === 'paid') {
      paidCount++;
      totalRevenue += p.amount_paid > 0 ? p.amount_paid : price;
    } else if (p.payment_status === 'pending') {
      pendingPaymentCount++;
    } else {
      freeCount++;
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-5">
        <div className="space-y-1">
          <Link
            href={isAdmin ? '/admin/dashboard' : '/club/dashboard'}
            className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to {isAdmin ? 'Admin Console' : 'Club Studio'}
          </Link>
          <div className="flex items-center gap-3 pt-1">
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20]">
              {event.title}
            </h1>
            <Badge
              variant={
                event.status === 'published'
                  ? 'success'
                  : event.status === 'draft'
                  ? 'warning'
                  : 'error'
              }
            >
              {event.status}
            </Badge>
            {is_paid ? (
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-[4px] bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]">
                {isAdmin ? 'Paid Event' : `Paid (₹${price})`}
              </span>
            ) : (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-[4px] bg-[#F7F6F2] text-[#686C75] border border-[#E5E4DF]">
                Free Admission
              </span>
            )}
          </div>
          <p className="text-xs text-[#686C75]">
            {event.venue} • Starts {formatDate(event.starts_at)}
            {event.registration_deadline ? ` • Reg. closes ${formatDate(event.registration_deadline)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/dashboard/events/${event.id}/edit`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors"
          >
            Edit Event Details
          </Link>
          <Link
            href={`/api/events/${event.id}/export`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Link>
          <Link
            href={`/check-in/${event.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#287A54] hover:bg-[#206344] text-white px-3.5 py-2 rounded-[4px] transition-colors"
          >
            <QrCode className="w-3.5 h-3.5" /> Open Gate Scanner
          </Link>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#3457D5]" /> Confirmed Passes
          </span>
          <p className="text-2xl font-bold text-[#191B20]">
            {activeRegistrations.length} / {event.capacity}
          </p>
          <p className="text-xs text-[#686C75]">{Math.max(0, event.capacity - activeRegistrations.length)} seats left</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A96818] flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#A96818]" /> Waitlist Queue
          </span>
          <p className="text-2xl font-bold text-[#A96818]">{waitlistedRegistrations.length}</p>
          <p className="text-xs text-[#686C75]">Auto-promoted on cancel</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#287A54]" /> Verified Check-Ins
          </span>
          <p className="text-2xl font-bold text-[#287A54]">{checkedInCount}</p>
          <p className="text-xs text-[#686C75]">Certificate eligible</p>
        </div>

        <div className="p-5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
            Turnout Rate
          </span>
          <p className="text-2xl font-bold text-[#191B20]">{turnoutPercent}%</p>
          <p className="text-xs text-[#686C75]">Actual verified attendance</p>
        </div>
      </div>

      {/* Revenue & Payment Telemetry (for Paid Events) - Exclusively accessible to Club Organizers */}
      {is_paid && !isAdmin && (
        <div className="p-6 bg-white border border-[#E5E4DF] rounded-[8px] space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3">
            <div className="space-y-0.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#191B20] flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-[#287A54]" /> Payment & Revenue Operations
              </span>
              <p className="text-[11px] text-[#686C75]">
                Real-time collection analytics powered by Razorpay online transactions.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold px-2.5 py-1 bg-[#F7F6F2] border border-[#E5E4DF] rounded text-[#191B20]">
              Pass Fee: ₹{price} INR
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-1">
            <div className="p-4 bg-[#E8F5EE]/40 border border-[#B7E2CD] rounded-[6px] space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54]">
                Total Revenue Collected
              </span>
              <p className="text-2xl font-bold text-[#287A54]">
                ₹{totalRevenue.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#686C75]">From confirmed admissions</p>
            </div>

            <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#191B20]">
                Successful Paid Passes
              </span>
              <p className="text-2xl font-bold text-[#191B20]">{paidCount}</p>
              <p className="text-[11px] text-[#686C75]">Payments captured</p>
            </div>

            <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A96818]">
                Pending Payments
              </span>
              <p className="text-2xl font-bold text-[#A96818]">{pendingPaymentCount}</p>
              <p className="text-[11px] text-[#686C75]">Orders awaiting completion</p>
            </div>

            <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
                Revenue Realization
              </span>
              <p className="text-2xl font-bold text-[#191B20]">
                {event.capacity > 0 ? Math.round((paidCount / event.capacity) * 100) : 0}%
              </p>
              <p className="text-[11px] text-[#686C75]">Of total event potential</p>
            </div>
          </div>
        </div>
      )}

      {/* Organizer Quick Automation Bar */}
      <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <span className="text-xs font-semibold text-[#191B20] uppercase tracking-wider">
            Automated Operations Tools
          </span>
          <p className="text-xs text-[#686C75]">
            Trigger 24-hour reminder emails to confirmed participants with personalized QR ticket links.
          </p>
        </div>
        <SendRemindersButton eventId={event.id} />
      </div>

      {/* Confirmed Attendee Roster Table */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
        <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#191B20]">Confirmed Registrations</h2>
            <p className="text-xs text-[#686C75]">
              List of admitted participants with gate check-in and certificate status.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#287A54] bg-[#E8F5EE] px-2.5 py-1 rounded">
            {activeRegistrations.length} Confirmed
          </span>
        </div>

        {activeRegistrations.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/50 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-4">Participant Name</th>
                  <th className="p-4">Registration Time</th>
                  {!isAdmin && <th className="p-4">Payment</th>}
                  <th className="p-4">Admission Status</th>
                  <th className="p-4">Check-in Gate</th>
                  {custom_questions.length > 0 && <th className="p-4">Custom Details</th>}
                  <th className="p-4">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {activeRegistrations.map((reg) => {
                  const profile = (reg as any).profiles;
                  const checkin = getCheckin(reg);
                  const userEmail = emailMap[reg.user_id];
                  const responses = parseFullRegistrationResponses(reg);
                  const certCode = generateCertificateCode(reg.id, event.slug);

                  return (
                    <tr key={reg.id} className="hover:bg-[#F7F6F2]/30 transition-colors">
                      <td className="p-4">
                        <p className="font-semibold text-sm text-[#191B20]">
                          {profile?.full_name || 'Student Member'}
                        </p>
                        {userEmail && <p className="text-[11px] text-[#686C75]">{userEmail}</p>}
                      </td>
                      <td className="p-4 text-[#686C75]">
                        {formatDate(reg.registered_at)}
                      </td>
                      {!isAdmin && (
                        <td className="p-4">
                          {is_paid ? (
                            (() => {
                              const regP = getRegistrationPaymentDetails(reg, event);
                              return (
                                <div className="space-y-0.5">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                      regP.payment_status === 'paid'
                                        ? 'bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]'
                                        : 'bg-[#FEF7EB] text-[#A96818] border border-[#FCE1B6]'
                                    }`}
                                  >
                                    {regP.payment_status === 'paid'
                                      ? `Paid ₹${regP.amount_paid || price}`
                                      : 'Pending'}
                                  </span>
                                  {regP.payment_id && (
                                    <p className="font-mono text-[9px] text-[#686C75] truncate max-w-[120px]" title={regP.payment_id}>
                                      {regP.payment_id}
                                    </p>
                                  )}
                                </div>
                              );
                            })()
                          ) : (
                            <span className="text-[11px] text-[#686C75] font-medium">Free Pass</span>
                          )}
                        </td>
                      )}
                      <td className="p-4">
                        <Badge variant={checkin ? 'success' : 'default'}>
                          {checkin ? 'Admitted' : 'Registered'}
                        </Badge>
                      </td>
                      <td className="p-4 text-[#686C75]">
                        {checkin ? (
                          <span>
                            {checkin.gate_name || 'Main Gate'} ({formatDate(checkin.checked_in_at)})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      {custom_questions.length > 0 && (
                        <td className="p-4 text-[11px] text-[#191B20]">
                          {Object.keys(responses).length > 0 ? (
                            <div className="space-y-0.5">
                              {custom_questions.map((q) => {
                                const ans = responses[q.id];
                                if (!ans) return null;
                                return (
                                  <div key={q.id}>
                                    <span className="text-[#686C75] font-semibold">{q.label}: </span>
                                    <span>{String(ans)}</span>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-[#686C75] italic">None provided</span>
                          )}
                        </td>
                      )}
                      <td className="p-4">
                        {checkin ? (
                          <div className="flex items-center gap-1.5">
                            <Link
                              href={`/api/certificates/${reg.id}`}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3457D5] hover:underline"
                            >
                              <Download className="w-3 h-3" /> PDF
                            </Link>
                            <span className="text-[#686C75]">•</span>
                            <Link
                              href={`/verify/${certCode}`}
                              className="text-[11px] font-semibold text-[#287A54] hover:underline"
                            >
                              Verify
                            </Link>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#686C75]">Check-in required</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-xs text-[#686C75]">
            No participants have registered for this event yet.
          </div>
        )}
      </div>

      {/* Waitlist Queue Table */}
      {waitlistedRegistrations.length > 0 && (
        <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
          <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between bg-[#FEF7EB]/30">
            <div>
              <h2 className="text-base font-semibold text-[#191B20] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#A96818]" /> Automated Waitlist Queue
              </h2>
              <p className="text-xs text-[#686C75]">
                Students waiting for openings. If an active attendee cancels, the top waitlisted student is automatically enrolled.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#A96818] bg-[#FEF7EB] px-2.5 py-1 rounded border border-[#FCE1B6]">
              {waitlistedRegistrations.length} in Queue
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/50 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-4">Queue Pos</th>
                  <th className="p-4">Participant Name</th>
                  <th className="p-4">Waitlisted At</th>
                  <th className="p-4">Custom Responses</th>
                  <th className="p-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {waitlistedRegistrations.map((reg, idx) => {
                  const profile = (reg as any).profiles;
                  const userEmail = emailMap[reg.user_id];
                  const responses = parseFullRegistrationResponses(reg);

                  return (
                    <tr key={reg.id} className="hover:bg-[#F7F6F2]/30 transition-colors">
                      <td className="p-4">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#FEF7EB] text-[#A96818] font-bold text-xs border border-[#FCE1B6]">
                          #{idx + 1}
                        </span>
                      </td>
                      <td className="p-4">
                        <p className="font-semibold text-sm text-[#191B20]">
                          {profile?.full_name || 'Student Member'}
                        </p>
                        {userEmail && <p className="text-[11px] text-[#686C75]">{userEmail}</p>}
                      </td>
                      <td className="p-4 text-[#686C75]">
                        {formatDate(reg.registered_at)}
                      </td>
                      <td className="p-4 text-[11px] text-[#191B20]">
                        {Object.keys(responses).length > 0 ? (
                          <div className="space-y-0.5">
                            {Object.entries(responses).map(([k, v]) => (
                              <div key={k}>
                                <span className="text-[#686C75]">{k}: </span>
                                <span>{String(v)}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[#686C75] italic">—</span>
                        )}
                      </td>
                      <td className="p-4">
                        <Badge variant="warning">Waitlisted</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
