import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { getAuthEmailMap } from '@/lib/supabase/emailCache';
import { parseClubFinancials, type ClubUpiDetails } from '@/lib/clubFinanceHelper';
import Link from 'next/link';
import { ArrowLeft, CreditCard, ShieldCheck } from 'lucide-react';
import {
  parseEventOperations,
  getRegistrationPaymentDetails,
} from '@/lib/eventOperationsHelper';
import { ClubReceivingUpiCard } from '@/components/club/ClubReceivingUpiCard';
import {
  ClubPaymentVerificationTable,
  PaymentVerificationRecord,
} from '@/components/club/ClubPaymentVerificationTable';

export const dynamic = 'force-dynamic';

export default async function ClubPaymentsVerificationPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login/club?next=/club/payments');
  }

  const adminClient = createAdminClient();

  // 1. Fetch role, club memberships, created orgs, and schema capabilities in ONE parallel roundtrip
  const [{ data: prof }, { data: memberRows }, { data: createdOrgs }, caps] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    adminClient
      .from('organization_members')
      .select('organization_id, role, organizations(*)')
      .eq('user_id', user.id),
    adminClient.from('organizations').select('*').eq('created_by', user.id),
    getSchemaCapabilities(adminClient),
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

  if (!primaryClub) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#191B20]">No Club Account Linked</h1>
        <p className="text-xs text-[#686C75]">
          Your account is not linked as an organizer for any active society.
        </p>
        <Link href="/club/dashboard" className="text-xs font-semibold text-[#3457D5] hover:underline">
          Return to Club Console &rarr;
        </Link>
      </div>
    );
  }

  // Fetch club receiving UPI details and club events in parallel
  const [upiTableRes, { data: events }] = await Promise.all([
    caps.hasClubUpiTable
      ? (adminClient as any)
          .from('club_upi_details')
          .select('*')
          .eq('organization_id', primaryClub.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    adminClient
      .from('events')
      .select('*')
      .in('organization_id', orgIds)
      .order('created_at', { ascending: false }),
  ]);

  const fallbackUpi = parseClubFinancials(primaryClub).upiDetails;
  const clubUpi: ClubUpiDetails | null = upiTableRes?.data?.upi_id
    ? {
        upi_id: upiTableRes.data.upi_id,
        account_holder_name: upiTableRes.data.account_holder_name || primaryClub.name,
        bank_name: upiTableRes.data.bank_name || null,
        status: upiTableRes.data.status || 'verified',
        rejection_reason: upiTableRes.data.rejection_reason || null,
        submitted_at: upiTableRes.data.submitted_at,
        verified_at: upiTableRes.data.verified_at,
      }
    : fallbackUpi;

  const eventMap = new Map<string, any>();
  for (const e of events || []) {
    eventMap.set(e.id, e);
  }

  const eventIds = (events || []).map((e) => e.id);
  const paymentRecords: PaymentVerificationRecord[] = [];

  if (eventIds.length > 0) {
    const [regRes, emailMap] = await Promise.all([
      (adminClient as any)
        .from('registrations')
        .select('*, profiles (full_name)')
        .in('event_id', eventIds)
        .order('created_at', { ascending: false }),
      getAuthEmailMap(adminClient, 250),
    ]);

    let regRows: any[] = regRes.data || [];
    if (regRes.error) {
      const { data: fallbackRegs } = await (adminClient as any)
        .from('registrations')
        .select('*')
        .in('event_id', eventIds)
        .order('created_at', { ascending: false });
      regRows = fallbackRegs || [];
    }

    for (const reg of regRows || []) {
      const ev = eventMap.get(reg.event_id);
      if (!ev) continue;

      const pDetails = getRegistrationPaymentDetails(reg, ev);
      const evOps = parseEventOperations(ev);

      const isPaidEvent = Boolean(ev.is_paid || evOps.is_paid);
      const isPaymentRelated =
        isPaidEvent ||
        pDetails.payment_status === 'paid' ||
        pDetails.payment_status === 'pending' ||
        pDetails.payment_status === 'failed' ||
        Boolean(pDetails.payment_id);

      if (!isPaymentRelated) continue;

      const profRow = reg.profiles as any;
      const originalAmount = pDetails.amount_paid > 0 ? pDetails.amount_paid : (evOps.price || 0);

      paymentRecords.push({
        id: reg.id,
        userId: reg.user_id,
        participantName: profRow?.full_name || 'Participant',
        participantEmail: profRow?.email || emailMap[reg.user_id] || '—',
        eventId: ev.id,
        eventTitle: ev.title,
        amount: originalAmount,
        paymentId: pDetails.payment_id || null,
        orderId: pDetails.order_id || null,
        paymentStatus: pDetails.payment_status || 'pending',
        paidAt: pDetails.paid_at || reg.paid_at || reg.registered_at || reg.created_at || '',
      });
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Header & Back Link */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-5">
        <div>
          <Link
            href="/club/dashboard"
            className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Club Studio
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20]">
            Razorpay Payments Ledger
          </h1>
          <p className="text-xs text-[#686C75] mt-0.5">
            Automatically verified Razorpay UPI, card, netbanking, and wallet transactions for {primaryClub.name}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/club/refunds"
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px]"
          >
            Cancellations &amp; Refunds &rarr;
          </Link>
        </div>
      </div>

      {/* Gateway Verification Overview Card */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-[6px] bg-[#E9EDFF] text-[#3457D5] flex items-center justify-center shrink-0">
            <CreditCard className="w-6 h-6" />
          </div>
          <div className="space-y-0.5">
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#686C75]">
              Automated Payment Verification
            </span>
            <p className="text-base font-bold text-[#191B20]">
              Razorpay Payment Gateway (UPI • Cards • Netbanking • Wallets)
            </p>
            <p className="text-[11px] text-[#686C75]">
              Every registration is verified cryptographically via HMAC SHA-256 on the backend before issuing an entry QR pass.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#E8F5EE] border border-[#B7E2CD] text-xs font-semibold text-[#287A54] shrink-0">
          <ShieldCheck className="w-4 h-4" /> Auto-Verified Gateway
        </span>
      </div>

      {/* Receiving UPI ID Configuration Section */}
      <ClubReceivingUpiCard
        organizationId={primaryClub.id}
        clubName={primaryClub.name}
        initialUpi={clubUpi}
      />

      {/* Payments Table */}
      <ClubPaymentVerificationTable
        records={paymentRecords}
        events={(events || []).map((e) => ({ id: e.id, title: e.title }))}
        clubName={primaryClub.name}
      />
    </div>
  );
}
