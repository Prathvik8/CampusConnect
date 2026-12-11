'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { updateEventDetailsAction } from '@/lib/actions/events';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CustomQuestionsBuilder } from '@/components/events/CustomQuestionsBuilder';
import { EventPosterUpload } from '@/components/events/EventPosterUpload';
import type { CustomQuestion } from '@/types/database';
import { RefundPolicy, DEFAULT_REFUND_POLICY } from '@/lib/refundPolicyHelper';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, CreditCard, IndianRupee, Lock, ShieldAlert } from 'lucide-react';

interface EditEventFormProps {
  event: any;
  startsAtDefault: string;
  endsAtDefault: string;
  deadlineDefault: string;
  custom_questions: CustomQuestion[];
  waitlist_enabled: boolean;
  clean_description: string;
  is_paid?: boolean;
  price?: number;
  refund_policy?: RefundPolicy;
  hasPaidRegistrations?: boolean;
}

export function EditEventForm({
  event,
  startsAtDefault,
  endsAtDefault,
  deadlineDefault,
  custom_questions,
  waitlist_enabled,
  clean_description,
  is_paid: initialIsPaid = false,
  price: initialPrice = 0,
  refund_policy: initialRefundPolicy,
  hasPaidRegistrations = false,
}: EditEventFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isPaid, setIsPaid] = useState(Boolean(initialIsPaid));
  const [price, setPrice] = useState(
    hasPaidRegistrations ? (initialPrice ?? 0) : (initialPrice || 199)
  );

  const activePolicy = initialRefundPolicy || DEFAULT_REFUND_POLICY;
  const [refundPolicyType, setRefundPolicyType] = useState<any>(activePolicy.type || 'full');
  const [refundPercentage, setRefundPercentage] = useState(activePolicy.refund_percentage ?? 100);
  const [cancellationDeadlineHours, setCancellationDeadlineHours] = useState(activePolicy.cancellation_deadline_hours ?? 24);
  const [refundPolicyDesc, setRefundPolicyDesc] = useState(activePolicy.description || '');

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);

    // Client-side quick check
    const startsAt = formData.get('starts_at') as string;
    const endsAt = formData.get('ends_at') as string;
    if (startsAt && endsAt) {
      if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
        setError('Event end time must be after the start time.');
        setLoading(false);
        return;
      }
    }

    try {
      const res = await updateEventDetailsAction(event.id, formData);
      if (res.success) {
        setSuccess(true);
        router.refresh();
        router.push(`/dashboard/events/${event.id}`);
      } else {
        setError(res.message || 'Failed to update event. Please check the form.');
        setLoading(false);
      }
    } catch (err: any) {
      console.error('Event edit submission error:', err);
      setError(err?.message || 'A network error occurred. Please try again.');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-6 shadow-xs">
      {error && (
        <div className="p-3.5 bg-[#FDF0F0] border border-[#F8C8C8] rounded-[6px] text-xs text-[#B43C3C] flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">Unable to update event</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {success && (
        <div className="p-3.5 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] text-xs text-[#287A54] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <p className="font-semibold">Event updated successfully! Redirecting...</p>
        </div>
      )}

      <Input
        id="title"
        name="title"
        label="Event Title"
        defaultValue={event.title}
        required
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="category" className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
            Category
          </label>
          <select
            name="category"
            id="category"
            defaultValue={event.category}
            required
            className="w-full h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
          >
            <option value="Hackathon">Hackathon</option>
            <option value="Workshop">Workshop</option>
            <option value="Keynote">Keynote</option>
            <option value="Competition">Competition</option>
            <option value="Social">Social</option>
          </select>
        </div>

        <Input
          id="venue"
          name="venue"
          label="Campus Venue"
          defaultValue={event.venue}
          required
        />
      </div>

      <Textarea
        id="description"
        name="description"
        label="Event Description"
        defaultValue={clean_description}
        required
        rows={5}
      />

      <EventPosterUpload initialValue={event.poster_path || ''} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          id="starts_at"
          name="starts_at"
          label="Starts At"
          type="datetime-local"
          defaultValue={startsAtDefault}
          required
        />
        <Input
          id="ends_at"
          name="ends_at"
          label="Ends At"
          type="datetime-local"
          defaultValue={endsAtDefault}
          required
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          id="registration_deadline"
          name="registration_deadline"
          label="Registration Deadline (Optional)"
          type="datetime-local"
          defaultValue={deadlineDefault}
        />
        <Input
          id="capacity"
          name="capacity"
          label="Maximum Attendee Capacity"
          type="number"
          min={1}
          defaultValue={event.capacity}
          required
        />
      </div>

      {/* Event Pricing & Ticketing */}
      <div className="p-4 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[8px] space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#191B20] flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[#3457D5]" /> Event Ticketing & Pricing
            </span>
            <p className="text-[11px] text-[#686C75]">
              Configure whether this event is free or requires paid attendee registration.
            </p>
          </div>

          {hasPaidRegistrations && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-[11px] font-semibold text-[#A96818]">
              <Lock className="w-3 h-3" /> Pricing Locked
            </span>
          )}
        </div>

        {hasPaidRegistrations && (
          <div className="p-3 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-xs text-[#A96818] flex items-start gap-2">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              <strong>Pricing cannot be modified:</strong> Attendee payments have already been received for this event. To maintain billing consistency, fees cannot be changed.
            </p>
          </div>
        )}

        <input type="hidden" name="is_paid" value={isPaid ? 'true' : 'false'} />

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={hasPaidRegistrations}
            onClick={() => !hasPaidRegistrations && setIsPaid(false)}
            className={`p-3 rounded-[6px] border text-left transition-all ${
              hasPaidRegistrations ? 'opacity-60 cursor-not-allowed' : ''
            } ${
              !isPaid
                ? 'border-[#3457D5] bg-white ring-1 ring-[#3457D5] shadow-xs'
                : 'border-[#E5E4DF] bg-white/60 hover:bg-white text-[#686C75]'
            }`}
          >
            <span className="text-xs font-bold block text-[#191B20]">Free Registration</span>
            <span className="text-[11px] text-[#686C75]">Zero admission charge for participants</span>
          </button>

          <button
            type="button"
            disabled={hasPaidRegistrations}
            onClick={() => !hasPaidRegistrations && setIsPaid(true)}
            className={`p-3 rounded-[6px] border text-left transition-all ${
              hasPaidRegistrations ? 'opacity-60 cursor-not-allowed' : ''
            } ${
              isPaid
                ? 'border-[#3457D5] bg-white ring-1 ring-[#3457D5] shadow-xs'
                : 'border-[#E5E4DF] bg-white/60 hover:bg-white text-[#686C75]'
            }`}
          >
            <span className="text-xs font-bold block text-[#191B20]">Paid Event</span>
            <span className="text-[11px] text-[#686C75]">Online payments collected via Razorpay</span>
          </button>
        </div>

        {isPaid && (
          <div className="pt-3 border-t border-[#E5E4DF] space-y-4">
            {hasPaidRegistrations && (
              <input type="hidden" name="price" value={price} />
            )}
            <div className="space-y-2">
              <label htmlFor="price" className="block text-xs font-semibold text-[#191B20]">
                Registration Fee (INR ₹)
              </label>
              <div className="relative max-w-xs">
                <IndianRupee className="w-4 h-4 absolute left-3 top-3 text-[#686C75]" />
                <input
                  type="number"
                  id="price"
                  name={hasPaidRegistrations ? undefined : 'price'}
                  min={1}
                  step={1}
                  disabled={hasPaidRegistrations}
                  value={price}
                  onChange={(e) => setPrice(Math.max(1, parseFloat(e.target.value) || 0))}
                  required={isPaid}
                  className={`w-full h-10 pl-9 pr-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none ${
                    hasPaidRegistrations ? 'opacity-60 cursor-not-allowed bg-gray-50' : ''
                  }`}
                />
              </div>
              {hasPaidRegistrations ? (
                <p className="text-[11px] text-[#A96818]">
                  This fee is locked for already-paid attendee passes.
                </p>
              ) : (
                <p className="text-[11px] text-[#686C75]">
                  Attendees will pay this amount via Razorpay before their admission ticket and QR code are issued.
                </p>
              )}
            </div>

            {/* Cancellation & Refund Policy Settings */}
            <div className="p-3.5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#191B20] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#3457D5]" /> Cancellation & Refund Policy
                  </span>
                  <p className="text-[11px] text-[#686C75]">
                    Rules and refund percentages applicable to ticket cancellations.
                  </p>
                </div>
                {hasPaidRegistrations && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-[10px] font-semibold text-[#A96818]">
                    <Lock className="w-3 h-3" /> Policy Locked
                  </span>
                )}
              </div>

              {hasPaidRegistrations && (
                <p className="text-[11px] text-[#A96818] bg-[#FEF7EB] p-2.5 rounded border border-[#FCE1B6]">
                  <strong>Policy Protected:</strong> Attendees have already registered under this refund policy. Terms are immutable to preserve buyer protection guarantees.
                </p>
              )}

              <input type="hidden" name="refund_policy_type" value={refundPolicyType} />
              <input type="hidden" name="refund_percentage" value={refundPercentage} />
              <input type="hidden" name="cancellation_deadline_hours" value={cancellationDeadlineHours} />
              {hasPaidRegistrations && (
                <input type="hidden" name="refund_policy_description" value={refundPolicyDesc} />
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={hasPaidRegistrations}
                  onClick={() => {
                    setRefundPolicyType('full');
                    setRefundPercentage(100);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
                    hasPaidRegistrations ? 'opacity-60 cursor-not-allowed' : ''
                  } ${
                    refundPolicyType === 'full'
                      ? 'border-[#3457D5] bg-[#E9EDFF] text-[#3457D5] font-semibold ring-1 ring-[#3457D5]'
                      : 'border-[#E5E4DF] bg-[#F7F6F2] hover:bg-white text-[#686C75]'
                  }`}
                >
                  <span className="text-xs block font-bold">Full Refund</span>
                  <span className="text-[10px]">100% money back</span>
                </button>

                <button
                  type="button"
                  disabled={hasPaidRegistrations}
                  onClick={() => {
                    setRefundPolicyType('partial');
                    setRefundPercentage(50);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
                    hasPaidRegistrations ? 'opacity-60 cursor-not-allowed' : ''
                  } ${
                    refundPolicyType === 'partial'
                      ? 'border-[#3457D5] bg-[#E9EDFF] text-[#3457D5] font-semibold ring-1 ring-[#3457D5]'
                      : 'border-[#E5E4DF] bg-[#F7F6F2] hover:bg-white text-[#686C75]'
                  }`}
                >
                  <span className="text-xs block font-bold">Partial Refund</span>
                  <span className="text-[10px]">Custom percentage</span>
                </button>

                <button
                  type="button"
                  disabled={hasPaidRegistrations}
                  onClick={() => {
                    setRefundPolicyType('time_based');
                    setRefundPercentage(100);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
                    hasPaidRegistrations ? 'opacity-60 cursor-not-allowed' : ''
                  } ${
                    refundPolicyType === 'time_based'
                      ? 'border-[#3457D5] bg-[#E9EDFF] text-[#3457D5] font-semibold ring-1 ring-[#3457D5]'
                      : 'border-[#E5E4DF] bg-[#F7F6F2] hover:bg-white text-[#686C75]'
                  }`}
                >
                  <span className="text-xs block font-bold">Tiered Time</span>
                  <span className="text-[10px]">Early cancel bonus</span>
                </button>

                <button
                  type="button"
                  disabled={hasPaidRegistrations}
                  onClick={() => {
                    setRefundPolicyType('no_refund');
                    setRefundPercentage(0);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
                    hasPaidRegistrations ? 'opacity-60 cursor-not-allowed' : ''
                  } ${
                    refundPolicyType === 'no_refund'
                      ? 'border-[#B43C3C] bg-[#FDF0F0] text-[#B43C3C] font-semibold ring-1 ring-[#B43C3C]'
                      : 'border-[#E5E4DF] bg-[#F7F6F2] hover:bg-white text-[#686C75]'
                  }`}
                >
                  <span className="text-xs block font-bold">No Refund</span>
                  <span className="text-[10px]">Strictly final sale</span>
                </button>
              </div>

              {refundPolicyType === 'partial' && (
                <div className="space-y-1.5 pt-1">
                  <label className="block text-xs font-semibold text-[#191B20]">
                    Refund Percentage to return ({refundPercentage}%)
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    step={5}
                    disabled={hasPaidRegistrations}
                    value={refundPercentage}
                    onChange={(e) => setRefundPercentage(Number(e.target.value))}
                    className="w-full accent-[#3457D5]"
                  />
                  <div className="flex justify-between text-[10px] text-[#686C75]">
                    <span>10% (Strict)</span>
                    <span>50% (Standard)</span>
                    <span>90% (Generous)</span>
                  </div>
                </div>
              )}

              {refundPolicyType !== 'no_refund' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#191B20]">
                      Cancellation Deadline Window
                    </label>
                    <select
                      disabled={hasPaidRegistrations}
                      value={cancellationDeadlineHours}
                      onChange={(e) => setCancellationDeadlineHours(Number(e.target.value))}
                      className="w-full h-9 px-2.5 rounded border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5]"
                    >
                      <option value={12}>Up to 12 hours before event</option>
                      <option value={24}>Up to 24 hours before event (Recommended)</option>
                      <option value={48}>Up to 48 hours before event</option>
                      <option value={72}>Up to 3 days before event</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[#191B20]">
                      Policy Note to Display
                    </label>
                    <input
                      type="text"
                      name={hasPaidRegistrations ? undefined : 'refund_policy_description'}
                      disabled={hasPaidRegistrations}
                      value={refundPolicyDesc}
                      onChange={(e) => setRefundPolicyDesc(e.target.value)}
                      placeholder="e.g. Refunds processed within 5-7 banking days."
                      className="w-full h-9 px-2.5 rounded border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Custom Questions Editor */}
      <div className="pt-2 border-t border-[#E5E4DF]">
        <CustomQuestionsBuilder initialQuestions={custom_questions} />
      </div>

      {/* Waitlist Feature Toggle */}
      <div className="p-3 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] space-y-1">
        <label className="flex items-center gap-2 cursor-pointer text-xs text-[#191B20]">
          <input
            type="checkbox"
            name="waitlist_enabled"
            value="true"
            defaultChecked={waitlist_enabled}
            className="rounded border-[#E5E4DF] text-[#3457D5] focus:ring-[#3457D5]"
          />
          <span className="font-semibold">Enable Automated Waitlist</span>
        </label>
        <p className="text-[11px] text-[#686C75] pl-5">
          When capacity is full, students join a queue and are automatically moved to registered if an attendee cancels.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="status" className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
          Status
        </label>
        <select
          name="status"
          id="status"
          defaultValue={event.status}
          className="w-full h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
        >
          <option value="published">Published (Accepting Registrations)</option>
          <option value="draft">Draft (Hidden from Public)</option>
          <option value="cancelled">Cancelled</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      <div className="pt-4 border-t border-[#E5E4DF] flex items-center justify-end gap-3">
        <Link
          href={`/dashboard/events/${event.id}`}
          className="px-4 py-2 border border-[#E5E4DF] rounded-[6px] text-xs font-semibold uppercase tracking-wider text-[#191B20] hover:bg-[#F7F6F2]"
        >
          Cancel
        </Link>
        <Button
          type="submit"
          variant="primary"
          disabled={loading}
          className="min-w-[130px]"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
            </span>
          ) : (
            'Save Changes'
          )}
        </Button>
      </div>
    </form>
  );
}
