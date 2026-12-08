'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IndianRupee,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Building,
  Download,
  Plus,
  Search,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { verifyClubUpiAction, recordClubSettlementAction } from '@/lib/actions/settlements';
import { formatDate } from '@/lib/utils';
import { ClubUpiDetails, ClubSettlementRecord } from '@/lib/clubFinanceHelper';

export interface AdminClubFinance {
  id: string;
  name: string;
  slug: string;
  institution_name?: string | null;
  grossCollected: number;
  totalRefunds: number;
  platformFee: number;
  netPayable: number;
  settledAmount: number;
  pendingBalance: number;
  upiDetails: ClubUpiDetails | null;
}

interface AdminSettlementManagerProps {
  clubs: AdminClubFinance[];
  settlements: ClubSettlementRecord[];
}

export function AdminSettlementManager({ clubs, settlements }: AdminSettlementManagerProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'clubs' | 'upi' | 'settlements'>('clubs');
  const [searchTerm, setSearchTerm] = useState('');

  // Settlement payout modal state
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [selectedClub, setSelectedClub] = useState<AdminClubFinance | null>(null);
  const [utrNumber, setUtrNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutSuccess, setPayoutSuccess] = useState<string | null>(null);

  // UPI verification state
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [rejectPromptId, setRejectPromptId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Filter clubs
  const filteredClubs = clubs.filter((c) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.institution_name?.toLowerCase().includes(q) ||
      (c.upiDetails?.upi_id || '').toLowerCase().includes(q)
    );
  });

  const pendingUpiClubs = clubs.filter((c) => c.upiDetails && c.upiDetails.status === 'pending_verification');

  // Total campus financials
  const totals = clubs.reduce(
    (acc, c) => ({
      gross: acc.gross + c.grossCollected,
      refunds: acc.refunds + c.totalRefunds,
      fees: acc.fees + c.platformFee,
      net: acc.net + c.netPayable,
      settled: acc.settled + c.settledAmount,
      pending: acc.pending + c.pendingBalance,
    }),
    { gross: 0, refunds: 0, fees: 0, net: 0, settled: 0, pending: 0 }
  );

  // Handle UPI Verification
  const handleVerifyUpi = async (clubId: string, status: 'verified' | 'rejected') => {
    setVerifyingId(clubId);
    try {
      const res = await verifyClubUpiAction({
        organizationId: clubId,
        status,
        rejectionReason: status === 'rejected' ? rejectReason.trim() || 'Invalid banking details' : undefined,
      });

      if (res.success) {
        setRejectPromptId(null);
        setRejectReason('');
        router.refresh();
      } else {
        alert(res.message);
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to update verification status.');
    } finally {
      setVerifyingId(null);
    }
  };

  // Open payout modal
  const openPayoutModal = (club: AdminClubFinance) => {
    setSelectedClub(club);
    setUtrNumber('');
    setNotes('');
    setPayoutError(null);
    setPayoutSuccess(null);
    setPayoutModalOpen(true);
  };

  // Confirm settlement
  const handleConfirmPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClub) return;

    if (!utrNumber.trim()) {
      setPayoutError('Bank UTR / Transaction Reference number is mandatory.');
      return;
    }

    setPayoutLoading(true);
    setPayoutError(null);

    try {
      const res = await recordClubSettlementAction({
        organizationId: selectedClub.id,
        totalCollected: selectedClub.grossCollected,
        totalRefunded: selectedClub.totalRefunds,
        platformFee: selectedClub.platformFee,
        netPayable: selectedClub.pendingBalance,
        utrNumber: utrNumber.trim(),
        notes: notes.trim() || `Disbursed to ${selectedClub.upiDetails?.upi_id}`,
      });

      if (res.success) {
        setPayoutSuccess(res.message);
        setTimeout(() => {
          setPayoutModalOpen(false);
          router.refresh();
        }, 1600);
      } else {
        setPayoutError(res.message);
        setPayoutLoading(false);
      }
    } catch (err: any) {
      setPayoutError(err?.message || 'Failed to record settlement.');
      setPayoutLoading(false);
    }
  };

  // Consolidated Financial Export
  const handleExportConsolidatedReport = () => {
    const headers = [
      'Club Name',
      'Institution',
      'UPI ID',
      'UPI Status',
      'Gross Collections (INR)',
      'Refunds Issued (INR)',
      'Platform Fee (2%) (INR)',
      'Net Payable (INR)',
      'Settled Payouts (INR)',
      'Pending Balance (INR)',
    ];

    const rows = clubs.map((c) => [
      `"${c.name.replace(/"/g, '""')}"`,
      `"${(c.institution_name || 'Global Academy of Technology').replace(/"/g, '""')}"`,
      `"${c.upiDetails?.upi_id || 'Not Configured'}"`,
      `"${c.upiDetails?.status || 'none'}"`,
      c.grossCollected,
      c.totalRefunds,
      c.platformFee,
      c.netPayable,
      c.settledAmount,
      c.pendingBalance,
    ]);

    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csv);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `campus_consolidated_finance_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Consolidated High-Level KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5 text-[#3457D5]" /> Campus Gross Volume
          </span>
          <p className="text-2xl font-bold text-[#191B20]">₹{totals.gross.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#686C75]">All event admissions</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B43C3C] flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5 text-[#B43C3C]" /> Total Refunds Issued
          </span>
          <p className="text-2xl font-bold text-[#B43C3C]">₹{totals.refunds.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#686C75]">Disbursed to attendees</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3457D5] flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5 text-[#3457D5]" /> Platform Revenue (2%)
          </span>
          <p className="text-2xl font-bold text-[#3457D5]">₹{totals.fees.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#686C75]">CampusConnect commission</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#287A54]" /> Settled to Clubs
          </span>
          <p className="text-2xl font-bold text-[#287A54]">₹{totals.settled.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#686C75]">Disbursed with bank UTRs</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1 bg-[#FEF7EB]/40">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A96818] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#A96818]" /> Pending Settlements
          </span>
          <p className="text-2xl font-bold text-[#A96818]">₹{totals.pending.toLocaleString('en-IN')}</p>
          <p className="text-xs text-[#A96818] font-medium">Awaiting payout transfer</p>
        </div>
      </div>

      {/* Tabs & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E4DF] pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('clubs')}
            className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold uppercase tracking-wider transition-colors ${
              activeTab === 'clubs' ? 'bg-[#3457D5] text-white' : 'text-[#686C75] hover:bg-[#F7F6F2]'
            }`}
          >
            Club Balances ({clubs.length})
          </button>

          <button
            onClick={() => setActiveTab('upi')}
            className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold uppercase tracking-wider transition-colors flex items-center gap-1.5 ${
              activeTab === 'upi' ? 'bg-[#3457D5] text-white' : 'text-[#686C75] hover:bg-[#F7F6F2]'
            }`}
          >
            UPI Verifications
            {pendingUpiClubs.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-[#B43C3C] text-white text-[10px] flex items-center justify-center font-bold">
                {pendingUpiClubs.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('settlements')}
            className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold uppercase tracking-wider transition-colors ${
              activeTab === 'settlements' ? 'bg-[#3457D5] text-white' : 'text-[#686C75] hover:bg-[#F7F6F2]'
            }`}
          >
            Disbursement Ledger ({settlements.length})
          </button>
        </div>

        <Button
          onClick={handleExportConsolidatedReport}
          variant="outline"
          size="sm"
          className="text-xs h-9 gap-1.5 shrink-0"
        >
          <Download className="w-3.5 h-3.5" /> Consolidated Report (CSV)
        </Button>
      </div>

      {/* TAB 1: CLUB BALANCES */}
      {activeTab === 'clubs' && (
        <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E5E4DF] flex items-center justify-between">
            <h3 className="font-semibold text-sm text-[#191B20]">
              Society Financial Accounts & Net Payables
            </h3>
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#686C75]" />
              <input
                type="text"
                placeholder="Search club or UPI..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-8 pl-8 pr-2.5 rounded border border-[#E5E4DF] text-xs focus:outline-none focus:ring-1 focus:ring-[#3457D5]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/60 text-[#686C75] font-semibold uppercase tracking-wider text-[11px]">
                  <th className="p-3.5">Club Name</th>
                  <th className="p-3.5">Verified UPI</th>
                  <th className="p-3.5 text-right">Gross Collected</th>
                  <th className="p-3.5 text-right">Refunds</th>
                  <th className="p-3.5 text-right">Platform (2%)</th>
                  <th className="p-3.5 text-right">Net Payable</th>
                  <th className="p-3.5 text-right">Settled</th>
                  <th className="p-3.5 text-right">Pending Balance</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {filteredClubs.map((club) => {
                  const isVerified = club.upiDetails?.status === 'verified';
                  const canPayout = club.pendingBalance > 0 && isVerified;

                  return (
                    <tr key={club.id} className="hover:bg-[#F7F6F2]/40 transition-colors">
                      <td className="p-3.5">
                        <p className="font-semibold text-sm text-[#191B20]">{club.name}</p>
                        <p className="text-[11px] text-[#686C75]">{club.institution_name || 'Global Academy'}</p>
                      </td>

                      <td className="p-3.5">
                        {club.upiDetails ? (
                          <div className="space-y-0.5">
                            <span className="font-mono text-xs font-semibold text-[#191B20]">
                              {club.upiDetails.upi_id}
                            </span>
                            <div>
                              {club.upiDetails.status === 'verified' ? (
                                <Badge variant="outline" className="bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD] text-[10px]">
                                  Verified
                                </Badge>
                              ) : club.upiDetails.status === 'rejected' ? (
                                <Badge variant="error" className="text-[10px]">
                                  Rejected
                                </Badge>
                              ) : (
                                <Badge variant="warning" className="text-[10px]">
                                  Pending Verification
                                </Badge>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-[#686C75] italic">Not submitted</span>
                        )}
                      </td>

                      <td className="p-3.5 text-right font-medium">
                        ₹{club.grossCollected.toLocaleString('en-IN')}
                      </td>

                      <td className="p-3.5 text-right text-[#B43C3C] font-medium">
                        -₹{club.totalRefunds.toLocaleString('en-IN')}
                      </td>

                      <td className="p-3.5 text-right text-[#686C75]">
                        -₹{club.platformFee.toLocaleString('en-IN')}
                      </td>

                      <td className="p-3.5 text-right font-semibold text-[#191B20]">
                        ₹{club.netPayable.toLocaleString('en-IN')}
                      </td>

                      <td className="p-3.5 text-right text-[#287A54] font-medium">
                        ₹{club.settledAmount.toLocaleString('en-IN')}
                      </td>

                      <td className="p-3.5 text-right font-bold text-sm text-[#A96818]">
                        ₹{club.pendingBalance.toLocaleString('en-IN')}
                      </td>

                      <td className="p-3.5 text-right">
                        <Button
                          size="sm"
                          disabled={!canPayout}
                          onClick={() => openPayoutModal(club)}
                          className={
                            canPayout
                              ? 'bg-[#287A54] hover:bg-[#206344] text-white text-xs h-8 px-3'
                              : 'opacity-40 cursor-not-allowed text-xs h-8 px-3'
                          }
                        >
                          Disburse Settlement
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: UPI VERIFICATIONS */}
      {activeTab === 'upi' && (
        <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E5E4DF]">
            <h3 className="font-semibold text-sm text-[#191B20]">
              Pending Club UPI Verification Requests ({pendingUpiClubs.length})
            </h3>
            <p className="text-xs text-[#686C75]">
              Verify that the submitted Virtual Payment Address (VPA) matches official student society banking credentials before unlocking payouts.
            </p>
          </div>

          {pendingUpiClubs.length > 0 ? (
            <div className="divide-y divide-[#E5E4DF]">
              {pendingUpiClubs.map((club) => {
                const upi = club.upiDetails!;
                const isPromptingReject = rejectPromptId === club.id;

                return (
                  <div key={club.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-[#191B20]">{club.name}</h4>
                        <span className="px-2 py-0.5 rounded bg-[#FEF7EB] border border-[#FCE1B6] text-[#A96818] text-[10px] font-semibold">
                          Awaiting Review
                        </span>
                      </div>
                      <p className="text-xs font-mono font-semibold text-[#3457D5]">
                        UPI ID: {upi.upi_id}
                      </p>
                      <p className="text-xs text-[#686C75]">
                        Account Holder: <strong>{upi.account_holder_name}</strong> • Bank: {upi.bank_name || 'Standard Gateway'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {isPromptingReject ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Rejection reason..."
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            className="h-8 px-2 rounded border border-[#E5E4DF] text-xs"
                          />
                          <Button
                            size="sm"
                            onClick={() => handleVerifyUpi(club.id, 'rejected')}
                            isLoading={verifyingId === club.id}
                            className="bg-[#B43C3C] text-white text-xs h-8"
                          >
                            Confirm Reject
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setRejectPromptId(null)}
                            className="text-xs h-8"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handleVerifyUpi(club.id, 'verified')}
                            isLoading={verifyingId === club.id}
                            className="bg-[#287A54] hover:bg-[#206344] text-white text-xs h-8 px-3.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve UPI
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRejectPromptId(club.id);
                              setRejectReason('');
                            }}
                            className="text-xs h-8 px-3 border-[#F8C8C8] text-[#B43C3C] hover:bg-[#FDF0F0]"
                          >
                            <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[#287A54] mx-auto" />
              <p className="text-sm font-semibold text-[#191B20]">All Club UPI IDs Verified</p>
              <p className="text-xs text-[#686C75]">There are no pending verification requests in the queue.</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DISBURSEMENT LEDGER */}
      {activeTab === 'settlements' && (
        <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E5E4DF] flex items-center justify-between">
            <h3 className="font-semibold text-sm text-[#191B20]">
              Disbursement Transfer Ledger ({settlements.length})
            </h3>
            <span className="text-xs text-[#686C75]">Authenticated Bank UTR Records</span>
          </div>

          {settlements.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/60 text-[#686C75] font-semibold uppercase tracking-wider text-[11px]">
                    <th className="p-3.5">Ref ID</th>
                    <th className="p-3.5">Event / Scope</th>
                    <th className="p-3.5 text-right">Net Amount</th>
                    <th className="p-3.5">Beneficiary UPI</th>
                    <th className="p-3.5 font-mono">Bank UTR Ref</th>
                    <th className="p-3.5">Settlement Date</th>
                    <th className="p-3.5">Notes</th>
                    <th className="p-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E4DF]">
                  {settlements.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F7F6F2]/40 transition-colors">
                      <td className="p-3.5 font-mono text-xs font-semibold text-[#191B20]">
                        {s.id}
                      </td>

                      <td className="p-3.5 font-medium text-[#191B20]">
                        {s.event_title || 'General Campus Batch'}
                      </td>

                      <td className="p-3.5 text-right font-bold text-sm text-[#287A54]">
                        ₹{s.net_payable.toLocaleString('en-IN')}
                      </td>

                      <td className="p-3.5 font-mono text-[11px] text-[#686C75]">
                        {s.upi_id}
                      </td>

                      <td className="p-3.5 font-mono text-[11px] font-bold text-[#191B20]">
                        {s.utr_number || '—'}
                      </td>

                      <td className="p-3.5 text-[#686C75]">
                        {s.settled_at ? formatDate(s.settled_at) : formatDate(s.created_at)}
                      </td>

                      <td className="p-3.5 text-[11px] text-[#686C75] max-w-xs truncate">
                        {s.notes || '—'}
                      </td>

                      <td className="p-3.5">
                        <Badge variant="outline" className="bg-[#E8F5EE] text-[#287A54] border-[#B7E2CD] text-[10px]">
                          Completed
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-[#191B20]">No settlements recorded yet</p>
              <p className="text-xs text-[#686C75]">
                Use the &quot;Disburse Settlement&quot; button in the Club Balances tab to log payouts with verified Bank UTR numbers.
              </p>
            </div>
          )}
        </div>
      )}

      {/* SETTLEMENT PAYOUT MODAL */}
      {payoutModalOpen && selectedClub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white rounded-[8px] border border-[#E5E4DF] shadow-xl overflow-hidden text-left">
            <div className="p-4 border-b border-[#E5E4DF] bg-[#F7F6F2] flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-sm text-[#191B20]">
                  Record Bank Settlement Payout
                </h3>
                <p className="text-[11px] text-[#686C75]">
                  Transfer funds to {selectedClub.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayoutModalOpen(false)}
                className="text-[#686C75] hover:text-[#191B20] text-sm p-1 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmPayout} className="p-5 space-y-4 text-xs">
              {payoutError && (
                <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-[#B43C3C] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="font-medium">{payoutError}</p>
                </div>
              )}

              {payoutSuccess && (
                <div className="p-3 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-[#287A54] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="font-medium">{payoutSuccess}</p>
                </div>
              )}

              {/* Settlement Calculation Review */}
              <div className="p-3.5 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[#686C75]">Beneficiary Club:</span>
                  <span className="font-bold text-[#191B20]">{selectedClub.name}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#686C75]">Verified UPI ID:</span>
                  <span className="font-mono font-bold text-[#3457D5]">{selectedClub.upiDetails?.upi_id}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#686C75]">Account Holder Name:</span>
                  <span className="font-semibold text-[#191B20]">{selectedClub.upiDetails?.account_holder_name}</span>
                </div>

                <div className="border-t border-[#E5E4DF] pt-2 flex items-center justify-between">
                  <span className="font-bold text-[#287A54] text-xs">
                    Net Settlement Disbursement:
                  </span>
                  <span className="font-bold text-base text-[#287A54]">
                    ₹{selectedClub.pendingBalance.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* UTR Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#191B20]">
                  Bank UTR / Transaction Reference Number <span className="text-[#B43C3C]">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. 432178905621 or UPI/4321/..."
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  required
                  className="w-full h-9 px-2.5 rounded border border-[#E5E4DF] font-mono text-xs focus:ring-1 focus:ring-[#3457D5] focus:outline-none"
                />
                <p className="text-[10px] text-[#686C75]">
                  Mandatory bank reference from institutional netbanking or NEFT/IMPS/UPI payout.
                </p>
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#191B20]">
                  Disbursement Remarks / Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Settled via University Canara Bank Account"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-9 px-2.5 rounded border border-[#E5E4DF] text-xs focus:ring-1 focus:ring-[#3457D5] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5E4DF]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPayoutModalOpen(false)}
                  disabled={payoutLoading}
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  size="sm"
                  isLoading={payoutLoading}
                  className="bg-[#287A54] hover:bg-[#206344] text-white"
                >
                  Confirm Settlement Payout
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
