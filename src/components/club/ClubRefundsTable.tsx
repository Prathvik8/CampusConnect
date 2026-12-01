'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  Filter,
  Download,
  IndianRupee,
  AlertCircle,
  CheckCircle2,
  Clock,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/utils';
import { retryRazorpayRefundAction } from '@/lib/actions/refunds';

export interface RefundTableRow {
  id: string;
  participantName: string;
  participantEmail: string;
  eventName: string;
  eventId: string;
  registeredAt: string;
  cancelledAt: string;
  originalAmount: number;
  refundPercentage: number;
  refundAmount: number;
  nonRefundableAmount: number;
  reason: string;
  status: 'successful' | 'processing' | 'pending' | 'not_eligible' | 'failed' | 'none' | string;
  refundId: string | null;
}

interface ClubRefundsTableProps {
  records: RefundTableRow[];
  events: Array<{ id: string; title: string }>;
  clubName?: string;
}

export function ClubRefundsTable({ records, events, clubName = 'Club' }: ClubRefundsTableProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEventId, setSelectedEventId] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleRetryRazorpayRefund = async (record: RefundTableRow) => {
    setRetryingId(record.id);
    setFeedback(null);

    try {
      const res = await retryRazorpayRefundAction({ registrationId: record.id });
      if (res.success) {
        setFeedback({ type: 'success', message: res.message });
        router.refresh();
      } else {
        setFeedback({ type: 'error', message: res.message });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to initiate Razorpay refund.' });
    } finally {
      setRetryingId(null);
    }
  };

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (selectedEventId !== 'ALL' && r.eventId !== selectedEventId) {
        return false;
      }

      if (selectedStatus !== 'ALL') {
        if (selectedStatus === 'successful' && r.status !== 'successful') return false;
        if (selectedStatus === 'pending' && r.status !== 'pending' && r.status !== 'processing') return false;
        if (selectedStatus === 'not_eligible' && r.status !== 'not_eligible' && r.status !== 'none') return false;
        if (selectedStatus === 'failed' && r.status !== 'failed') return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesName = r.participantName.toLowerCase().includes(q);
        const matchesEmail = r.participantEmail.toLowerCase().includes(q);
        const matchesEvent = r.eventName.toLowerCase().includes(q);
        const matchesId = (r.refundId || '').toLowerCase().includes(q);
        if (!matchesName && !matchesEmail && !matchesEvent && !matchesId) {
          return false;
        }
      }

      return true;
    });
  }, [records, selectedEventId, selectedStatus, searchTerm]);

  const stats = useMemo(() => {
    const count = filteredRecords.length;
    const totalRefunded = filteredRecords
      .filter((r) => r.status === 'successful' || r.status === 'processing')
      .reduce((acc, r) => acc + r.refundAmount, 0);
    const totalRetained = filteredRecords.reduce((acc, r) => acc + r.nonRefundableAmount, 0);
    const successfulCount = filteredRecords.filter((r) => r.status === 'successful' || r.status === 'processing').length;
    const pendingCount = filteredRecords.filter((r) => r.status === 'pending' || r.status === 'failed').length;

    return {
      count,
      totalRefunded,
      totalRetained,
      successfulCount,
      pendingCount,
    };
  }, [filteredRecords]);

  const handleExportCSV = () => {
    const headers = [
      'Registration ID',
      'Participant Name',
      'Participant Email',
      'Event Name',
      'Registered Date',
      'Cancelled Date',
      'Original Fee (INR)',
      'Refund Percentage (%)',
      'Refund Amount (INR)',
      'Retained Fee (INR)',
      'Cancellation Reason',
      'Refund Status',
      'Razorpay Refund ID',
    ];

    const rows = filteredRecords.map((r) => [
      `"${r.id}"`,
      `"${r.participantName.replace(/"/g, '""')}"`,
      `"${r.participantEmail.replace(/"/g, '""')}"`,
      `"${r.eventName.replace(/"/g, '""')}"`,
      `"${r.registeredAt ? formatDate(r.registeredAt) : ''}"`,
      `"${r.cancelledAt ? formatDate(r.cancelledAt) : ''}"`,
      r.originalAmount,
      r.refundPercentage,
      r.refundAmount,
      r.nonRefundableAmount,
      `"${(r.reason || '').replace(/"/g, '""')}"`,
      `"${r.status}"`,
      `"${r.refundId || ''}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `cancellations_refunds_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-4 rounded-[6px] border text-xs flex items-center justify-between gap-3 animate-in fade-in duration-200 ${
            feedback.type === 'success'
              ? 'bg-[#E8F5EE] border-[#B7E2CD] text-[#287A54]'
              : 'bg-[#FDF0F0] border-[#F8C8C8] text-[#B43C3C]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <p className="font-semibold">{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold opacity-60 hover:opacity-100"
          >
            &times;
          </button>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-[#B43C3C]" /> Total Cancellations
          </span>
          <p className="text-2xl font-bold text-[#191B20]">{stats.count}</p>
          <p className="text-xs text-[#686C75]">Tickets cancelled for {clubName}</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54] flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5 text-[#287A54]" /> Refunds Dispatched
          </span>
          <p className="text-2xl font-bold text-[#287A54]">₹{stats.totalRefunded.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#686C75]">{stats.successfulCount} Razorpay refunds initiated</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A96818] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#A96818]" /> Needs Attention
          </span>
          <p className="text-2xl font-bold text-[#A96818]">{stats.pendingCount}</p>
          <p className="text-xs text-[#686C75]">Pending or failed gateway refunds</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3457D5] flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5 text-[#3457D5]" /> Retained Revenue
          </span>
          <p className="text-2xl font-bold text-[#3457D5]">₹{stats.totalRetained.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#686C75]">Non-refundable policy deductions</p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] p-4 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#686C75]" />
          <Input
            type="text"
            placeholder="Search participant, email, refund ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 text-xs h-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {events.length > 0 && (
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-[#686C75]" />
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="text-xs border border-[#E5E4DF] rounded-[4px] px-3 py-2 bg-white text-[#191B20] focus:outline-hidden focus:border-[#3457D5]"
              >
                <option value="ALL">All Events ({events.length})</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="text-xs border border-[#E5E4DF] rounded-[4px] px-3 py-2 bg-white text-[#191B20] focus:outline-hidden focus:border-[#3457D5]"
          >
            <option value="ALL">All Statuses</option>
            <option value="successful">Refunded</option>
            <option value="pending">Processing</option>
            <option value="not_eligible">Non-Refundable</option>
            <option value="failed">Failed</option>
          </select>

          <Button onClick={handleExportCSV} variant="outline" size="sm" className="text-xs gap-1.5">
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Refunds Table */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden shadow-xs">
        {filteredRecords.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/70 text-[#686C75] font-semibold uppercase tracking-wider text-[11px]">
                  <th className="p-3.5">Participant</th>
                  <th className="p-3.5">Event</th>
                  <th className="p-3.5">Dates</th>
                  <th className="p-3.5 text-right">Fee</th>
                  <th className="p-3.5 text-right">Tier %</th>
                  <th className="p-3.5 text-right">Refund</th>
                  <th className="p-3.5 text-right">Retained</th>
                  <th className="p-3.5">Reason</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 font-mono">Razorpay Refund ID</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F7F6F2]/40 transition-colors">
                    <td className="p-3.5">
                      <p className="font-semibold text-[#191B20]">{r.participantName}</p>
                      <p className="text-[11px] text-[#686C75]">{r.participantEmail}</p>
                    </td>

                    <td className="p-3.5">
                      <p className="font-medium text-[#191B20] max-w-xs truncate">{r.eventName}</p>
                    </td>

                    <td className="p-3.5 text-[11px] text-[#686C75] space-y-0.5">
                      <p>Reg: {r.registeredAt ? formatDate(r.registeredAt) : '—'}</p>
                      <p className="text-[#B43C3C]">Cancelled: {r.cancelledAt ? formatDate(r.cancelledAt) : '—'}</p>
                    </td>

                    <td className="p-3.5 text-right font-medium text-[#191B20]">
                      ₹{r.originalAmount}
                    </td>

                    <td className="p-3.5 text-right font-medium text-[#686C75]">
                      {r.refundPercentage}%
                    </td>

                    <td className="p-3.5 text-right font-bold text-[#287A54]">
                      ₹{r.refundAmount}
                    </td>

                    <td className="p-3.5 text-right text-[#A96818] font-medium">
                      ₹{r.nonRefundableAmount}
                    </td>

                    <td className="p-3.5 text-[11px] text-[#686C75] max-w-xs truncate">
                      {r.reason || 'Self-service cancel'}
                    </td>

                    <td className="p-3.5">
                      {r.status === 'successful' ? (
                        <Badge variant="outline" className="bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD] text-[10px] font-semibold">
                          Refunded
                        </Badge>
                      ) : r.status === 'processing' || r.status === 'pending' ? (
                        <Badge variant="warning" className="text-[10px] bg-[#FEF7EB] text-[#A96818] border-[#FCE1B6]">
                          Processing
                        </Badge>
                      ) : r.status === 'not_eligible' ? (
                        <Badge variant="outline" className="text-[#686C75] text-[10px]">
                          Non-Refundable
                        </Badge>
                      ) : r.status === 'failed' ? (
                        <Badge variant="error" className="text-[10px]">
                          Failed
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">
                          Cancelled
                        </Badge>
                      )}
                    </td>

                    <td className="p-3.5 text-[11px] font-mono text-[#686C75]">
                      {r.refundId || '—'}
                    </td>

                    <td className="p-3.5 text-right">
                      {r.refundAmount > 0 && (r.status === 'failed' || r.status === 'pending') ? (
                        <Button
                          onClick={() => handleRetryRazorpayRefund(r)}
                          disabled={retryingId === r.id}
                          variant="outline"
                          size="sm"
                          className="text-[11px] h-7 bg-[#E8F5EE] border-[#B7E2CD] text-[#287A54] hover:bg-[#D7EFE2] font-semibold"
                        >
                          <RefreshCw className="w-3 h-3 mr-1" />
                          {retryingId === r.id ? 'Processing...' : 'Issue via Razorpay'}
                        </Button>
                      ) : (
                        <span className="text-[11px] text-[#686C75]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-[#191B20]">No cancellations found</p>
            <p className="text-xs text-[#686C75]">
              There are no attendee cancellation or refund records matching the selected filters.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
