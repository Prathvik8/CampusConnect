import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { getAuthEmailMap } from '@/lib/supabase/emailCache';
import {
  BarChart3,
  TrendingUp,
  Users,
  CheckCircle2,
  ArrowLeft,
  IndianRupee,
  RotateCcw,
  Clock,
  XCircle,
  AlertCircle,
  QrCode,
  ShieldCheck,
  Building2,
  FileText,
} from 'lucide-react';
import Link from 'next/link';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  parseEventOperations,
  getRegistrationPaymentDetails,
  getRegistrationRefundDetails,
} from '@/lib/eventOperationsHelper';
import { calculateClubDirectFinancialSummary } from '@/lib/clubFinanceHelper';

export default async function AnalyticsDashboardPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login?next=/dashboard/analytics');
  }

  // 1. Fetch user role, memberships, and schema capabilities in parallel
  const adminClient = createAdminClient();

  const [{ data: profile }, { data: memberRows }, { data: createdOrgs }, caps] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    adminClient.from('organization_members').select('organization_id').eq('user_id', user.id),
    adminClient.from('organizations').select('id').eq('created_by', user.id),
    getSchemaCapabilities(adminClient),
  ]);

  // Strict RBAC: Administrators and Participants must NOT access club financial analytics or participant refund details.
  if (profile?.role === 'admin') {
    redirect('/admin/dashboard');
  }
  if (profile?.role === 'participant') {
    redirect('/participant/dashboard');
  }

  let orgIds = memberRows?.map((m) => m.organization_id) || [];

  if (orgIds.length === 0 && createdOrgs && createdOrgs.length > 0) {
    orgIds = createdOrgs.map((o) => o.id);
  }

  let events: any[] = [];
  if (orgIds.length > 0) {
    const { data: clubEvents } = await adminClient
      .from('events')
      .select('id, title, capacity, description, created_at, starts_at, is_paid, price, organization_id')
      .in('organization_id', orgIds);
    events = clubEvents || [];
  }
  const eventIds = events?.map((e) => e.id) || [];

  const eventStats: {
    id: string;
    title: string;
    registered: number;
    cancelled: number;
    checkedIn: number;
    rate: number;
    isPaid: boolean;
    price: number;
    revenue: number;
    refunds: number;
    pendingVerifications: number;
  }[] = [];

  const cancelledRecordsList: Array<{
    id: string;
    participantName: string;
    participantEmail: string;
    eventName: string;
    cancelledAt: string;
    originalAmount: number;
    refundAmount: number;
    reason: string;
    refundStatus: string;
  }> = [];

  let totalCheckins = 0;
  let allRegRows: any[] = [];

  if (eventIds.length > 0) {
    const regCols = caps.hasCustomResponses
      ? 'id, event_id, user_id, status, ticket_token_hash, payment_id, payment_status, amount_paid, currency, custom_responses, registered_at, created_at, cancelled_at, profiles (full_name)'
      : 'id, event_id, user_id, status, ticket_token_hash, payment_id, payment_status, amount_paid, currency, registered_at, created_at, cancelled_at, profiles (full_name)';

    const [
      { data: regRows },
      { data: checkinRows },
      emailMap,
    ] = await Promise.all([
      adminClient
        .from('registrations')
        .select(regCols)
        .in('event_id', eventIds),
      adminClient
        .from('event_checkins')
        .select('registrations!inner(event_id)')
        .in('registrations.event_id', eventIds),
      getAuthEmailMap(adminClient, 250),
    ]);

    allRegRows = regRows || [];

    const eventMap = new Map<string, any>();
    for (const ev of events || []) {
      eventMap.set(ev.id, ev);
    }

    const regCountMap: Record<string, number> = {};
    const cancelCountMap: Record<string, number> = {};
    const eventRevenueMap: Record<string, number> = {};
    const eventRefundMap: Record<string, number> = {};
    const eventPendingMap: Record<string, number> = {};

    for (const r of allRegRows) {
      const ev = eventMap.get(r.event_id);
      const p = getRegistrationPaymentDetails(r, ev);
      const rf = getRegistrationRefundDetails(r, ev);
      const evOps = parseEventOperations(ev);

      if (r.status === 'registered') {
        regCountMap[r.event_id] = (regCountMap[r.event_id] || 0) + 1;
        if (p.payment_status === 'paid') {
          const rev = p.amount_paid > 0 ? p.amount_paid : (evOps.price || 0);
          eventRevenueMap[r.event_id] = (eventRevenueMap[r.event_id] || 0) + rev;
        } else if (p.payment_status === 'pending_verification' || p.payment_status === 'pending') {
          eventPendingMap[r.event_id] = (eventPendingMap[r.event_id] || 0) + 1;
        }
      } else if (r.status === 'cancelled') {
        cancelCountMap[r.event_id] = (cancelCountMap[r.event_id] || 0) + 1;
        if (rf.refund_amount > 0 && rf.refund_status === 'successful') {
          eventRefundMap[r.event_id] = (eventRefundMap[r.event_id] || 0) + rf.refund_amount;
        }

        const prof = (r as any).profiles;
        const origFee = p.amount_paid > 0 ? p.amount_paid : (evOps.price || 0);

        cancelledRecordsList.push({
          id: r.id,
          participantName: prof?.full_name || 'Participant',
          participantEmail: prof?.email || emailMap[r.user_id] || '—',
          eventName: ev?.title || 'Campus Event',
          cancelledAt: r.cancelled_at || r.created_at || '',
          originalAmount: origFee,
          refundAmount: rf.refund_amount || 0,
          reason: rf.cancellation_reason || 'Attendee requested cancellation',
          refundStatus: rf.refund_status || (origFee > 0 ? 'pending' : 'not_eligible'),
        });
      }
    }

    const checkinCountMap: Record<string, number> = {};
    for (const c of checkinRows || []) {
      const evId = (c as any).registrations?.event_id;
      if (evId) {
        totalCheckins++;
        checkinCountMap[evId] = (checkinCountMap[evId] || 0) + 1;
      }
    }

    // Build per-event statistics
    for (const ev of events || []) {
      const rCount = regCountMap[ev.id] || 0;
      const cnCount = cancelCountMap[ev.id] || 0;
      const cCount = checkinCountMap[ev.id] || 0;
      const rate = rCount > 0 ? Math.round((cCount / rCount) * 100) : 0;
      const ops = parseEventOperations(ev);
      const isPaidEvent = Boolean(ev.is_paid || ops.is_paid);
      const eventPrice = ev.price || ops.price || 0;
      const rev = eventRevenueMap[ev.id] || 0;
      const ref = eventRefundMap[ev.id] || 0;
      const pendingV = eventPendingMap[ev.id] || 0;

      eventStats.push({
        id: ev.id,
        title: ev.title,
        registered: rCount,
        cancelled: cnCount,
        checkedIn: cCount,
        rate,
        isPaid: isPaidEvent,
        price: eventPrice,
        revenue: rev,
        refunds: ref,
        pendingVerifications: pendingV,
      });
    }
  }

  // Compute 10 Direct Peer-to-Peer Financial Metrics
  const directRegistrations = allRegRows.map((r) => {
    const ev = (events || []).find((e) => e.id === r.event_id);
    const p = getRegistrationPaymentDetails(r, ev);
    const evOps = parseEventOperations(ev);
    const amt = p.amount_paid > 0 ? p.amount_paid : (evOps.price || 0);
    return {
      status: r.status,
      payment_status: p.payment_status,
      amount: amt,
    };
  });

  const directRefunds = allRegRows
    .filter((r) => r.status === 'cancelled')
    .map((r) => {
      const ev = (events || []).find((e) => e.id === r.event_id);
      const rf = getRegistrationRefundDetails(r, ev);
      return {
        status: rf.refund_status,
        amount: rf.refund_amount,
      };
    });

  const directSummary = calculateClubDirectFinancialSummary({
    registrations: directRegistrations,
    refunds: directRefunds,
  });

  const overallAttendanceRate =
    directSummary.totalRegistrations > 0
      ? Math.round((totalCheckins / (directSummary.totalRegistrations - directSummary.totalCancelled || 1)) * 100)
      : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      {/* Top Header */}
      <div className="border-b border-[#E5E4DF] pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/club/dashboard"
            className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] flex items-center gap-1.5 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Club Studio
          </Link>
          <h1 className="text-3xl font-serif font-bold text-[#191B20]">
            Direct Payment & Financial Analytics
          </h1>
          <p className="text-xs text-[#686C75] mt-0.5">
            Real-time peer-to-peer club collections, payment verification telemetry, and cancellation ledger.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/club/payments"
            className="text-xs font-semibold uppercase tracking-wider bg-white hover:bg-[#F7F6F2] text-[#191B20] border border-[#E5E4DF] px-3.5 py-2 rounded-[4px] shadow-xs"
          >
            Payment Verifications &rarr;
          </Link>
          <Link
            href="/club/refunds"
            className="text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px]"
          >
            Refunds Console &rarr;
          </Link>
        </div>
      </div>

      {/* 10 Required Metric Cards Grid */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#686C75]">
          Direct Financial & Admission Statistics
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {/* 1. Total Registrations */}
          <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#686C75] flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#3457D5]" /> Total Registrations
            </span>
            <p className="text-2xl font-bold text-[#191B20]">{directSummary.totalRegistrations}</p>
            <span className="text-[10px] text-[#686C75]">All registration entries</span>
          </div>

          {/* 2. Successful Payments */}
          <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#287A54] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#287A54]" /> Successful Payments
            </span>
            <p className="text-2xl font-bold text-[#287A54]">{directSummary.successfulPayments}</p>
            <span className="text-[10px] text-[#287A54]">Verified & QR passes issued</span>
          </div>

          {/* 3. Pending Payment Verifications */}
          <div className="p-4 bg-[#FEF7EB] border border-[#FCE1B6] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#A96818] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#A96818]" /> Pending Verifications
            </span>
            <p className="text-2xl font-bold text-[#A96818]">{directSummary.pendingVerifications}</p>
            <span className="text-[10px] text-[#A96818]">Awaiting organizer approval</span>
          </div>

          {/* 4. Rejected Payments */}
          <div className="p-4 bg-[#FDF0F0] border border-[#F8C8C8] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#B43C3C] flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5 text-[#B43C3C]" /> Rejected Payments
            </span>
            <p className="text-2xl font-bold text-[#B43C3C]">{directSummary.rejectedPayments}</p>
            <span className="text-[10px] text-[#B43C3C]">Unconfirmed or invalid UTR</span>
          </div>

          {/* 5. Total Received Directly */}
          <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#287A54] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#287A54]" /> Total Received Directly
            </span>
            <p className="text-2xl font-bold text-[#287A54]">
              ₹{directSummary.totalAmountReceived.toLocaleString('en-IN')}
            </p>
            <span className="text-[10px] text-[#686C75]">100% direct club revenue</span>
          </div>

          {/* 6. Total Cancelled Registrations */}
          <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#B43C3C] flex items-center gap-1">
              <RotateCcw className="w-3.5 h-3.5 text-[#B43C3C]" /> Cancelled Registrations
            </span>
            <p className="text-2xl font-bold text-[#191B20]">{directSummary.totalCancelled}</p>
            <span className="text-[10px] text-[#686C75]">Tickets released</span>
          </div>

          {/* 7. Total Refunds Issued */}
          <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#B43C3C] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#B43C3C]" /> Total Refunds Issued
            </span>
            <p className="text-2xl font-bold text-[#B43C3C]">
              ₹{directSummary.totalRefundsIssued.toLocaleString('en-IN')}
            </p>
            <span className="text-[10px] text-[#686C75]">Disbursed to attendees</span>
          </div>

          {/* 8. Pending Refunds */}
          <div className="p-4 bg-[#FEF7EB] border border-[#FCE1B6] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#A96818] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#A96818]" /> Pending Refunds
            </span>
            <p className="text-2xl font-bold text-[#A96818]">
              ₹{directSummary.pendingRefunds.toLocaleString('en-IN')}
            </p>
            <span className="text-[10px] text-[#A96818]">Awaiting club UPI transfer</span>
          </div>

          {/* 9. Failed Refunds */}
          <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#686C75] flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-[#686C75]" /> Failed Refunds
            </span>
            <p className="text-2xl font-bold text-[#191B20]">{directSummary.failedRefunds}</p>
            <span className="text-[10px] text-[#686C75]">Unprocessed transfers</span>
          </div>

          {/* 10. Net Event Revenue */}
          <div className="p-4 bg-[#E9EDFF] border border-[#C7D7FE] rounded-[6px] space-y-1 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#3457D5] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#3457D5]" /> Net Event Revenue
            </span>
            <p className="text-2xl font-bold text-[#3457D5]">
              ₹{directSummary.netEventRevenue.toLocaleString('en-IN')}
            </p>
            <span className="text-[10px] text-[#3457D5]">Gross received − refunds</span>
          </div>
        </div>
      </div>

      {/* Visual Analytics Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Registrations vs Cancellations Ratio */}
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3">
            <h3 className="font-semibold text-sm text-[#191B20] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#3457D5]" /> Registrations vs Cancellations
            </h3>
            <span className="text-[11px] text-[#686C75]">Overall volume</span>
          </div>

          <div className="space-y-3 pt-1">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#191B20]">Active / Confirmed Passes</span>
                <span className="font-bold text-[#287A54]">
                  {directSummary.totalRegistrations - directSummary.totalCancelled} (
                  {directSummary.totalRegistrations > 0
                    ? Math.round(
                        ((directSummary.totalRegistrations - directSummary.totalCancelled) /
                          directSummary.totalRegistrations) *
                          100
                      )
                    : 0}
                  %)
                </span>
              </div>
              <div className="w-full bg-[#E5E4DF]/60 h-2.5 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${
                      directSummary.totalRegistrations > 0
                        ? Math.round(
                            ((directSummary.totalRegistrations - directSummary.totalCancelled) /
                              directSummary.totalRegistrations) *
                              100
                          )
                        : 0
                    }%`,
                  }}
                  className="bg-[#287A54] h-full transition-all"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#191B20]">Cancelled Registrations</span>
                <span className="font-bold text-[#B43C3C]">
                  {directSummary.totalCancelled} (
                  {directSummary.totalRegistrations > 0
                    ? Math.round(
                        (directSummary.totalCancelled / directSummary.totalRegistrations) * 100
                      )
                    : 0}
                  %)
                </span>
              </div>
              <div className="w-full bg-[#E5E4DF]/60 h-2.5 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${
                      directSummary.totalRegistrations > 0
                        ? Math.round(
                            (directSummary.totalCancelled / directSummary.totalRegistrations) * 100
                          )
                        : 0
                    }%`,
                  }}
                  className="bg-[#B43C3C] h-full transition-all"
                />
              </div>
            </div>
          </div>

          <div className="p-3 bg-[#F7F6F2] rounded text-[11px] text-[#686C75] flex items-center justify-between">
            <span>Gate Turnout Rate:</span>
            <span className="font-bold text-[#191B20]">{overallAttendanceRate}%</span>
          </div>
        </div>

        {/* Chart 2: Direct Payment Status Distribution */}
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3">
            <h3 className="font-semibold text-sm text-[#191B20] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#287A54]" /> Direct UPI Verification Distribution
            </h3>
            <span className="text-[11px] text-[#686C75]">Review pipeline</span>
          </div>

          <div className="space-y-3 pt-1">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#287A54]">Verified & Pass Released</span>
                <span className="font-bold text-[#287A54]">{directSummary.successfulPayments}</span>
              </div>
              <div className="w-full bg-[#E5E4DF]/60 h-2.5 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${
                      directSummary.totalRegistrations > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (directSummary.successfulPayments / directSummary.totalRegistrations) * 100
                            )
                          )
                        : 0
                    }%`,
                  }}
                  className="bg-[#287A54] h-full"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#A96818]">Pending Verification</span>
                <span className="font-bold text-[#A96818]">{directSummary.pendingVerifications}</span>
              </div>
              <div className="w-full bg-[#E5E4DF]/60 h-2.5 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${
                      directSummary.totalRegistrations > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (directSummary.pendingVerifications / directSummary.totalRegistrations) * 100
                            )
                          )
                        : 0
                    }%`,
                  }}
                  className="bg-[#A96818] h-full"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#B43C3C]">Rejected Payments</span>
                <span className="font-bold text-[#B43C3C]">{directSummary.rejectedPayments}</span>
              </div>
              <div className="w-full bg-[#E5E4DF]/60 h-2.5 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${
                      directSummary.totalRegistrations > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (directSummary.rejectedPayments / directSummary.totalRegistrations) * 100
                            )
                          )
                        : 0
                    }%`,
                  }}
                  className="bg-[#B43C3C] h-full"
                />
              </div>
            </div>
          </div>

          <div className="p-3 bg-[#F7F6F2] rounded text-[11px] text-[#686C75] flex items-center justify-between">
            <span>Verification Integrity:</span>
            <span className="font-bold text-[#287A54]">
              {directSummary.successfulPayments + directSummary.rejectedPayments} reviewed
            </span>
          </div>
        </div>
      </div>

      {/* Event-wise Revenue & Cancellation Breakdown */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-4">
          <div>
            <h2 className="text-base font-semibold text-[#191B20]">
              Event-Wise Revenue & Cancellation Breakdown
            </h2>
            <p className="text-xs text-[#686C75] mt-0.5">
              Net direct revenue and attendee retention per organized event.
            </p>
          </div>
        </div>

        {eventStats.length > 0 ? (
          <div className="space-y-4">
            {eventStats.map((item) => (
              <div
                key={item.id}
                className="p-4 border border-[#E5E4DF] rounded-[6px] hover:border-[#3457D5]/40 transition-colors space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-[#191B20]">{item.title}</span>
                      {item.isPaid ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]">
                          Paid ₹{item.price}
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F7F6F2] text-[#686C75] border border-[#E5E4DF]">
                          Free Entry
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#686C75]">
                      {item.registered} registered • {item.checkedIn} checked in ({item.rate}%) •{' '}
                      {item.cancelled} cancelled
                      {item.pendingVerifications > 0 && ` • ${item.pendingVerifications} pending verification`}
                    </p>
                  </div>

                  <div className="text-right sm:shrink-0 space-y-0.5">
                    <p className="text-base font-bold text-[#287A54]">
                      ₹{(item.revenue - item.refunds).toLocaleString('en-IN')}
                    </p>
                    <p className="text-[11px] text-[#686C75]">
                      Gross: ₹{item.revenue.toLocaleString('en-IN')}{' '}
                      {item.refunds > 0 ? `(−₹${item.refunds} ref)` : ''}
                    </p>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-[#E5E4DF]/60 h-2 rounded-full overflow-hidden flex">
                  <div
                    style={{ width: `${Math.min(100, item.rate)}%` }}
                    className="bg-[#3457D5] h-full transition-all"
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#686C75] text-center py-8">
            No events available for financial telemetry.
          </p>
        )}
      </div>

      {/* Detailed Cancellation & Refund Audit Table */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] overflow-hidden shadow-xs">
        <div className="p-5 border-b border-[#E5E4DF] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-sm text-[#191B20]">
              Detailed Cancellation & Refund Audit Ledger
            </h3>
            <p className="text-xs text-[#686C75]">
              Full audit trail of self-service and administrative cancellations.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#686C75]">
            {cancelledRecordsList.length} total cancellations
          </span>
        </div>

        {cancelledRecordsList.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/70 text-[#686C75] font-semibold uppercase tracking-wider text-[11px]">
                  <th className="p-3.5">Participant</th>
                  <th className="p-3.5">Event</th>
                  <th className="p-3.5">Cancellation Date</th>
                  <th className="p-3.5 text-right">Original Fee</th>
                  <th className="p-3.5 text-right">Refund Amount</th>
                  <th className="p-3.5">Reason</th>
                  <th className="p-3.5">Refund Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {cancelledRecordsList.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F7F6F2]/40 transition-colors">
                    <td className="p-3.5">
                      <p className="font-bold text-[#191B20]">{c.participantName}</p>
                      <p className="text-[11px] text-[#686C75]">{c.participantEmail}</p>
                    </td>
                    <td className="p-3.5 font-medium text-[#191B20] max-w-xs truncate">
                      {c.eventName}
                    </td>
                    <td className="p-3.5 text-[#686C75]">
                      {c.cancelledAt ? formatDate(c.cancelledAt) : '—'}
                    </td>
                    <td className="p-3.5 text-right font-medium text-[#191B20]">
                      ₹{c.originalAmount}
                    </td>
                    <td className="p-3.5 text-right font-bold text-[#287A54]">
                      ₹{c.refundAmount}
                    </td>
                    <td className="p-3.5 text-[#686C75] max-w-xs truncate">
                      {c.reason}
                    </td>
                    <td className="p-3.5">
                      {c.refundStatus === 'successful' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]">
                          <CheckCircle2 className="w-3 h-3" /> Refunded
                        </span>
                      ) : c.refundStatus === 'pending' || c.refundStatus === 'processing' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FEF7EB] text-[#A96818] border border-[#FCE1B6]">
                          <Clock className="w-3 h-3" /> Pending Transfer
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F7F6F2] text-[#686C75] border border-[#E5E4DF]">
                          Non-Refundable
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-[#686C75]">
            No cancellations recorded across events.
          </div>
        )}
      </div>
    </div>
  );
}
