'use client';

import { useState, useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/utils';
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  IndianRupee,
  Copy,
  Check,
  ShieldCheck,
} from 'lucide-react';

export interface PaymentVerificationRecord {
  id: string;
  userId: string;
  participantName: string;
  participantEmail: string;
  eventId: string;
  eventTitle: string;
  amount: number;
  paymentId: string | null;
  orderId: string | null;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded' | string;
  paidAt: string;
}

interface ClubPaymentVerificationTableProps {
  records: PaymentVerificationRecord[];
  events: Array<{ id: string; title: string }>;
  clubName: string;
}

export function ClubPaymentVerificationTable({
  records,
  events,
  clubName,
}: ClubPaymentVerificationTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEventId, setSelectedEventId] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(text);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const metrics = useMemo(() => {
    const total = records.length;
    const pending = records.filter(
      (r) => r.paymentStatus === 'pending' || r.paymentStatus === 'pending_verification'
    ).length;
    const verified = records.filter((r) => r.paymentStatus === 'paid').length;
    const failed = records.filter(
      (r) => r.paymentStatus === 'failed' || r.paymentStatus === 'rejected'
    ).length;
    const grossReceived = records
      .filter((r) => r.paymentStatus === 'paid')
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

    return { total, pending, verified, failed, grossReceived };
  }, [records]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (selectedEventId !== 'all' && r.eventId !== selectedEventId) return false;

      if (selectedStatus !== 'all') {
        if (selectedStatus === 'pending') {
          if (r.paymentStatus !== 'pending' && r.paymentStatus !== 'pending_verification') return false;
        } else if (selectedStatus === 'failed') {
          if (r.paymentStatus !== 'failed' && r.paymentStatus !== 'rejected') return false;
        } else if (r.paymentStatus !== selectedStatus) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = r.participantName.toLowerCase().includes(q);
        const matchesEmail = r.participantEmail.toLowerCase().includes(q);
        const matchesPayId = r.paymentId?.toLowerCase().includes(q);
        const matchesOrderId = r.orderId?.toLowerCase().includes(q);
        const matchesEvent = r.eventTitle.toLowerCase().includes(q);
        if (!matchesName && !matchesEmail && !matchesPayId && !matchesOrderId && !matchesEvent) {
          return false;
        }
      }

      return true;
    });
  }, [records, selectedEventId, selectedStatus, searchQuery]);

  return (
    <div className="space-y-8">
      {/* Live Financial Metrics Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#686C75]">
            Total Transactions
          </span>
          <p className="text-2xl font-bold text-[#191B20]">{metrics.total}</p>
          <span className="text-[11px] text-[#686C75]">Gateway checkout attempts</span>
        </div>

        <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] space-y-1 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#287A54] flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Auto-Verified Paid
          </span>
          <p className="text-2xl font-bold text-[#287A54]">{metrics.verified}</p>
          <span className="text-[11px] text-[#287A54]">Confirmed passes issued</span>
        </div>

        <div className="p-4 bg-[#FEF7EB] border border-[#FCE1B6] rounded-[6px] space-y-1 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#A96818] flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Incomplete / Pending
          </span>
          <p className="text-2xl font-bold text-[#A96818]">{metrics.pending + metrics.failed}</p>
          <span className="text-[11px] text-[#A96818]">Unconfirmed checkout attempts</span>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#287A54] flex items-center gap-1">
            <IndianRupee className="w-3.5 h-3.5" /> Gross Collected
          </span>
          <p className="text-2xl font-bold text-[#287A54]">
            ₹{metrics.grossReceived.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-[#686C75]">Verified Razorpay revenue for {clubName}</span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] p-4 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#686C75]" />
          <Input
            type="text"
            placeholder="Search attendee, email, Razorpay ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 text-xs h-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {events.length > 1 && (
            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="text-xs border border-[#E5E4DF] rounded-[4px] px-3 py-2 bg-white text-[#191B20] focus:outline-hidden focus:border-[#3457D5]"
            >
              <option value="all">All Events ({events.length})</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          )}

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="text-xs border border-[#E5E4DF] rounded-[4px] px-3 py-2 bg-white text-[#191B20] focus:outline-hidden focus:border-[#3457D5]"
          >
            <option value="all">All Statuses ({records.length})</option>
            <option value="paid">Verified Paid ({metrics.verified})</option>
            <option value="pending">Pending Checkout ({metrics.pending})</option>
            <option value="failed">Failed ({metrics.failed})</option>
          </select>
        </div>
      </div>

      {/* Payment Records Table */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden shadow-xs">
        <div className="p-4 border-b border-[#E5E4DF] flex items-center justify-between bg-[#F7F6F2]/40">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#191B20]">
            Razorpay Gateway Transactions ({filteredRecords.length})
          </span>
          <span className="text-[11px] text-[#287A54] font-semibold inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Backend Signature Verified
          </span>
        </div>

        {filteredRecords.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/70 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-3.5">Attendee / Contact</th>
                  <th className="p-3.5">Event</th>
                  <th className="p-3.5">Amount</th>
                  <th className="p-3.5">Razorpay Payment ID</th>
                  <th className="p-3.5">Razorpay Order ID</th>
                  <th className="p-3.5">Timestamp</th>
                  <th className="p-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {filteredRecords.map((record) => {
                  const isPaid = record.paymentStatus === 'paid';
                  const isFailed = record.paymentStatus === 'failed' || record.paymentStatus === 'rejected';

                  return (
                    <tr key={record.id} className="hover:bg-[#F7F6F2]/40 transition-colors">
                      <td className="p-3.5">
                        <p className="font-bold text-[#191B20]">{record.participantName}</p>
                        <p className="text-[11px] text-[#686C75]">{record.participantEmail}</p>
                      </td>

                      <td className="p-3.5">
                        <p className="font-medium text-[#191B20] line-clamp-1">{record.eventTitle}</p>
                      </td>

                      <td className="p-3.5 font-bold text-sm text-[#191B20]">
                        ₹{record.amount}
                      </td>

                      <td className="p-3.5">
                        {record.paymentId ? (
                          <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#191B20] bg-[#F7F6F2] px-2 py-1 rounded border border-[#E5E4DF] w-fit">
                            <span>{record.paymentId}</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(record.paymentId!)}
                              className="text-[#686C75] hover:text-[#191B20] transition-colors"
                              title="Copy Razorpay Payment ID"
                            >
                              {copiedId === record.paymentId ? (
                                <Check className="w-3.5 h-3.5 text-[#287A54]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#686C75] italic">—</span>
                        )}
                      </td>

                      <td className="p-3.5 font-mono text-[11px] text-[#686C75]">
                        {record.orderId || '—'}
                      </td>

                      <td className="p-3.5 text-[11px] text-[#686C75]">
                        {record.paidAt ? formatDate(record.paidAt) : '—'}
                      </td>

                      <td className="p-3.5">
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]">
                            <CheckCircle2 className="w-3 h-3" /> Verified Paid
                          </span>
                        ) : isFailed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FDF0F0] text-[#B43C3C] border border-[#F8C8C8]">
                            <XCircle className="w-3 h-3" /> Failed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FEF7EB] text-[#A96818] border border-[#FCE1B6]">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#191B20]">No payment records match filters</p>
            <p className="text-xs text-[#686C75]">
              Completed Razorpay payments for your paid events will appear here automatically.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
