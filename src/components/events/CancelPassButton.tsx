'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  getPreCancellationSummaryAction,
  cancelRegistrationWithRefundAction,
} from '@/lib/actions/refunds';
import {
  XCircle,
  AlertCircle,
  IndianRupee,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';

interface CancelPassButtonProps {
  registrationId: string;
  isWaitlist?: boolean;
}

export function CancelPassButton({ registrationId, isWaitlist = false }: CancelPassButtonProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [reason, setReason] = useState('Schedule conflict');
  const [customReason, setCustomReason] = useState('');

  const [summary, setSummary] = useState<any>(null);

  const openModal = async () => {
    setModalOpen(true);
    setLoadingSummary(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await getPreCancellationSummaryAction(registrationId);
      if (res.success && res.summary) {
        setSummary(res.summary);
      } else {
        setError(res.message || 'Could not fetch cancellation summary.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load refund details.');
    } finally {
      setLoadingSummary(false);
    }
  };

  const closeModal = () => {
    if (cancelling) return;
    setModalOpen(false);
    setError(null);
  };

  const handleConfirmCancel = async () => {
    setError(null);

    setCancelling(true);
    const finalReason = reason === 'Other' ? customReason.trim() || 'Other' : reason;

    try {
      const res = await cancelRegistrationWithRefundAction({
        registrationId,
        cancellationReason: finalReason,
      });

      if (res.success) {
        setSuccessMsg(res.message);
        setTimeout(() => {
          setModalOpen(false);
          router.refresh();
        }, 1800);
      } else {
        setError(res.message || 'Failed to process cancellation.');
        setCancelling(false);
      }
    } catch (err: any) {
      setError(err?.message || 'A network error occurred while cancelling.');
      setCancelling(false);
    }
  };

  return (
    <>
      <Button
        onClick={openModal}
        variant="outline"
        size="sm"
        className="text-[11px] font-semibold text-[#B43C3C] border-[#F8C8C8] hover:bg-[#FDF0F0] hover:text-[#942E2E]"
      >
        <XCircle className="w-3 h-3 mr-1" />
        {isWaitlist ? 'Leave Waitlist' : 'Cancel Pass & Refund'}
      </Button>

      {modalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
          <div
            className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white rounded-[8px] border border-[#E5E4DF] shadow-xl overflow-hidden text-left my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-5 border-b border-[#E5E4DF] flex items-center justify-between bg-[#F7F6F2] shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#FDF0F0] text-[#B43C3C] flex items-center justify-center">
                  <XCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-[#191B20]">
                    {isWaitlist ? 'Leave Waitlist Queue' : 'Cancel Event Pass & Refund Review'}
                  </h3>
                  <p className="text-[11px] text-[#686C75]">
                    Review applicable refund calculations before confirming admission cancellation.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={cancelling}
                className="text-[#686C75] hover:text-[#191B20] text-sm p-1 rounded font-bold"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5 text-xs text-[#191B20]">
              {loadingSummary ? (
                <div className="py-12 text-center space-y-3">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#3457D5]" />
                  <p className="text-xs text-[#686C75]">Computing refund policy calculation...</p>
                </div>
              ) : successMsg ? (
                <div className="p-4 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] space-y-2 text-[#287A54] text-center">
                  <CheckCircle2 className="w-8 h-8 mx-auto" />
                  <p className="font-semibold text-sm">Cancellation Confirmed</p>
                  <p className="text-xs">{successMsg}</p>
                </div>
              ) : (
                <>
                  {error && (
                    <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-[#B43C3C] flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <p className="font-medium">{error}</p>
                    </div>
                  )}

                  {summary && (
                    <div className="space-y-4">
                      {/* Event Overview */}
                      <div className="p-3.5 bg-[#F7F6F2] rounded-[6px] border border-[#E5E4DF] space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#686C75]">
                          Event Admission Pass
                        </span>
                        <p className="font-semibold text-sm text-[#191B20]">{summary.eventTitle}</p>
                        <p className="text-[11px] text-[#686C75]">
                          Scheduled for {formatDate(summary.eventStartsAt)}
                        </p>
                      </div>

                      {/* Refund Breakdown Card */}
                      {summary.originalAmount > 0 ? (
                        <div className="border border-[#E5E4DF] rounded-[6px] p-4 bg-white space-y-3 shadow-xs">
                          <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-2.5">
                            <span className="font-semibold text-xs text-[#191B20]">
                              Original Registration Fee
                            </span>
                            <span className="font-bold text-sm text-[#191B20]">
                              ₹{summary.originalAmount}
                            </span>
                          </div>

                          <div className="space-y-1.5 text-[11px] text-[#686C75]">
                            <div className="flex items-center justify-between">
                              <span>Applicable Policy Rule:</span>
                              <span className="font-semibold text-[#191B20]">
                                {summary.policyType === 'full'
                                  ? '100% Full Refund Window'
                                  : summary.policyType === 'partial'
                                  ? `Partial Refund (${summary.refundPercentage}%)`
                                  : summary.policyType === 'time_based'
                                  ? `Tiered Window (${summary.refundPercentage}%)`
                                  : 'Strictly Non-Refundable'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between">
                              <span>Refund Percentage Applied:</span>
                              <span className="font-bold text-[#287A54]">
                                {summary.refundPercentage}%
                              </span>
                            </div>

                            {summary.nonRefundableAmount > 0 && (
                              <div className="flex items-center justify-between text-[#A96818]">
                                <span>Non-Refundable Fee Retained:</span>
                                <span>₹{summary.nonRefundableAmount}</span>
                              </div>
                            )}
                          </div>

                          <div className="pt-2.5 border-t border-[#E5E4DF] flex items-center justify-between bg-[#E8F5EE]/40 p-2.5 rounded">
                            <span className="font-bold text-xs text-[#287A54] flex items-center gap-1">
                              <IndianRupee className="w-3.5 h-3.5" /> Total Refund to be Credited
                            </span>
                            <span className="font-bold text-base text-[#287A54]">
                              ₹{summary.refundAmount}
                            </span>
                          </div>

                          <p className="text-[10px] text-[#686C75] italic leading-tight">
                            Note: Eligible refunds are processed automatically through Razorpay back to your original payment method (UPI, Card, or Netbanking) within 5–7 business days.
                          </p>
                        </div>
                      ) : (
                        <div className="p-3 bg-[#E9EDFF] border border-[#C7D7FE] rounded text-xs text-[#3457D5] space-y-1">
                          <p className="font-semibold">Free Registration Pass</p>
                          <p className="text-[11px]">
                            {isWaitlist
                              ? 'Leaving the waitlist queue will release your spot to subsequent students.'
                              : 'Cancelling this confirmed pass will immediately reassign your seat to the first student waiting in the official event waitlist queue.'}
                          </p>
                        </div>
                      )}

                      {/* Reason Input */}
                      <div className="space-y-1.5 pt-1">
                        <label className="block text-xs font-semibold text-[#191B20]">
                          Reason for Cancellation (Optional)
                        </label>
                        <select
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          className="w-full h-9 px-3 rounded border border-[#E5E4DF] bg-white text-xs focus:ring-1 focus:ring-[#3457D5] focus:outline-none"
                        >
                          <option value="Schedule conflict">Schedule conflict</option>
                          <option value="Academic exam / Assignment submission">Academic exam / Assignment submission</option>
                          <option value="Illness or medical emergency">Illness or medical emergency</option>
                          <option value="Travel / Away from campus">Travel / Away from campus</option>
                          <option value="Registered by mistake">Registered by mistake</option>
                          <option value="Other">Other reason...</option>
                        </select>

                        {reason === 'Other' && (
                          <input
                            type="text"
                            placeholder="Please specify brief reason..."
                            value={customReason}
                            onChange={(e) => setCustomReason(e.target.value)}
                            className="w-full h-8 px-2.5 rounded border border-[#E5E4DF] text-xs mt-1.5 focus:outline-none focus:ring-1 focus:ring-[#3457D5]"
                          />
                        )}
                      </div>

                      {/* Ticket Invalidation Warning */}
                      <div className="p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded flex items-start gap-2 text-[#B43C3C]">
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 text-[11px]">
                          <p className="font-bold">Permanent Ticket Invalidation</p>
                          <p className="leading-snug">
                            Upon confirmation, your digital cryptographic QR admission pass will be immediately revoked and permanently blocked at entry gate scanners.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E4DF]">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={closeModal}
                      disabled={cancelling}
                    >
                      Keep Pass
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      onClick={handleConfirmCancel}
                      isLoading={cancelling}
                      className="bg-[#B43C3C] hover:bg-[#942E2E] text-white"
                    >
                      Confirm Cancellation {summary?.refundAmount > 0 && `(₹${summary.refundAmount})`}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
