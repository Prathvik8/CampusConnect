import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getAuthEmailMap } from '@/lib/supabase/emailCache';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, XCircle, ShieldAlert } from 'lucide-react';
import {
  parseEventOperations,
  getRegistrationPaymentDetails,
  getRegistrationRefundDetails,
  getEffectiveRegistrationStatus,
} from '@/lib/eventOperationsHelper';
import { ClubRefundsTable, RefundTableRow } from '@/components/club/ClubRefundsTable';

export default async function ClubRefundsPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login/club?next=/club/refunds');
  }

  const adminClient = createAdminClient();

  // Strict RBAC, club memberships, and fallback created orgs in ONE parallel roundtrip
  const [{ data: prof }, { data: memberRows }, { data: createdOrgs }] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    adminClient
      .from('organization_members')
      .select('organization_id, role, organizations(*)')
      .eq('user_id', user.id),
    adminClient.from('organizations').select('*').eq('created_by', user.id),
  ]);

  if (prof?.role === 'admin') {
    redirect('/admin/dashboard');
  }
  if (prof?.role === 'participant') {
    redirect('/participant/dashboard');
  }

  let orgIds = memberRows?.map((m) => m.organization_id) || [];
  let primaryClub = (memberRows?.[0]?.organizations as any) || null;

  if (orgIds.length === 0 && createdOrgs && createdOrgs.length > 0) {
    orgIds = createdOrgs.map((o) => o.id);
    primaryClub = createdOrgs[0] as any;
  }

  // 2. Fetch events belonging to this club
  let events: any[] = [];
  if (orgIds.length > 0) {
    const { data: orgEvents } = await adminClient
      .from('events')
      .select('id, title, description, starts_at, category, is_paid, price')
      .in('organization_id', orgIds)
      .order('created_at', { ascending: false });
    events = orgEvents || [];
  }

  const eventIds = events.map((e) => e.id);
  const eventMap = new Map<string, any>();
  for (const e of events) {
    eventMap.set(e.id, e);
  }

  // 3. Fetch all cancelled registrations for this club
  const refundRows: RefundTableRow[] = [];

  if (eventIds.length > 0) {
    const [{ data: cancelledRegs }, emailMap] = await Promise.all([
      (adminClient as any)
        .from('registrations')
        .select(`
          id,
          event_id,
          user_id,
          status,
          ticket_token_hash,
          registered_at,
          created_at,
          cancelled_at,
          payment_status,
          amount_paid,
          currency,
          profiles (full_name)
        `)
        .in('event_id', eventIds)
        .eq('status', 'cancelled')
        .order('cancelled_at', { ascending: false }),
      getAuthEmailMap(adminClient, 250),
    ]);

    for (const reg of (cancelledRegs as any[]) || []) {
      const ev = eventMap.get(reg.event_id);
      if (!ev) continue;

      const pDetails = getRegistrationPaymentDetails(reg, ev);
      const rfDetails = getRegistrationRefundDetails(reg, ev);
      const evOps = parseEventOperations(ev);

      const originalFee = pDetails.amount_paid > 0 ? pDetails.amount_paid : (evOps.is_paid ? evOps.price : 0);
      const refundAmt = rfDetails.refund_amount > 0 ? rfDetails.refund_amount : 0;
      const retainedAmt = Math.max(0, originalFee - refundAmt);

      const refundPercentage = originalFee > 0 ? Math.round((refundAmt / originalFee) * 100) : 0;
      const prof = reg.profiles as any;

      refundRows.push({
        id: reg.id,
        participantName: prof?.full_name || 'Participant',
        participantEmail: prof?.email || emailMap[reg.user_id] || '—',
        eventName: ev.title,
        eventId: ev.id,
        registeredAt: reg.registered_at || reg.created_at || '',
        cancelledAt: reg.cancelled_at || '',
        originalAmount: originalFee,
        refundPercentage,
        refundAmount: refundAmt,
        nonRefundableAmount: retainedAmt,
        reason: rfDetails.cancellation_reason || (reg as any).cancellation_reason || 'Attendee requested cancellation',
        status: (rfDetails.refund_status as any) || (originalFee > 0 ? (rfDetails.refund_status || 'successful') : 'not_eligible'),
        refundId: rfDetails.refund_id || (reg as any).refund_id || null,
      });
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-5">
        <div>
          <Link
            href="/club/dashboard"
            className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Club Console
          </Link>
          <h1 className="text-3xl font-serif font-bold text-[#191B20]">
            Cancellations & Refunds Audit
          </h1>
          <p className="text-sm text-[#686C75] mt-1">
            Complete transaction ledger of cancelled admissions, policy calculations, and Razorpay refund disbursements for {primaryClub?.name || 'your club'}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/club/payments"
            className="inline-flex items-center justify-center text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors gap-1.5"
          >
            Razorpay Payments &rarr;
          </Link>
        </div>
      </div>

      {/* Interactive Refunds Table */}
      <ClubRefundsTable
        records={refundRows}
        events={events.map((e) => ({ id: e.id, title: e.title }))}
        clubName={primaryClub?.name || 'Club'}
      />
    </div>
  );
}
