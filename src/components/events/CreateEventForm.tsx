'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createEventAction } from '@/lib/actions/events';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CustomQuestionsBuilder } from '@/components/events/CustomQuestionsBuilder';
import { EventPosterUpload } from '@/components/events/EventPosterUpload';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, IndianRupee, CreditCard, ShieldAlert } from 'lucide-react';

interface CreateEventFormProps {
  organizations: { id: string; name: string }[];
  isAdmin: boolean;
}

export function CreateEventForm({ organizations, isAdmin }: CreateEventFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState(199);
  const [refundPolicyType, setRefundPolicyType] = useState<'full' | 'partial' | 'no_refund' | 'time_based'>('full');
  const [refundPercentage, setRefundPercentage] = useState(100);
  const [cancellationDeadlineHours, setCancellationDeadlineHours] = useState(24);
  const [refundPolicyDesc, setRefundPolicyDesc] = useState('');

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
      const res = await createEventAction(formData);
      if (res.success && res.eventId) {
        setSuccess(true);
        router.push(`/dashboard/events/${res.eventId}`);
        router.refresh();
      } else {
        setError(res.message || 'Failed to create event. Please check the form.');
        setLoading(false);
      }
    } catch (err: any) {
      console.error('Event creation submission error:', err);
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
            <p className="font-semibold">Unable to create event</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {success && (
        <div className="p-3.5 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] text-xs text-[#287A54] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <p className="font-semibold">Event created successfully! Redirecting to event manager...</p>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="organization_id" className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
          Host Organization / Club
        </label>
        {organizations.length > 0 ? (
          <select
            name="organization_id"
            id="organization_id"
            required
            className="w-full h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="p-3 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-xs text-[#A96818]">
            No active club organizations found. Please create or join a club before hosting events.
          </div>
        )}
      </div>

      <Input
        id="title"
        name="title"
        label="Event Title"
        placeholder="e.g. 2026 Systems Architecture Hackathon"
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
          placeholder="e.g. Science Hall 101"
          required
        />
      </div>

      <Textarea
        id="description"
        name="description"
        label="Event Description"
        placeholder="Provide event schedule, rules, guidelines, speaker bios, and participant requirements..."
        required
        rows={5}
      />

      <EventPosterUpload />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          id="starts_at"
          name="starts_at"
          label="Starts At"
          type="datetime-local"
          required
        />
        <Input
          id="ends_at"
          name="ends_at"
          label="Ends At"
          type="datetime-local"
          required
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          id="registration_deadline"
          name="registration_deadline"
          label="Registration Deadline (Optional)"
          type="datetime-local"
        />
        <Input
          id="capacity"
          name="capacity"
          label="Maximum Attendee Capacity"
          type="number"
          min={1}
          defaultValue={50}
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
              Choose whether participants can register for free or must pay an online admission fee.
            </p>
          </div>
        </div>

        <input type="hidden" name="is_paid" value={isPaid ? 'true' : 'false'} />

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setIsPaid(false)}
            className={`p-3 rounded-[6px] border text-left transition-all ${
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
            onClick={() => setIsPaid(true)}
            className={`p-3 rounded-[6px] border text-left transition-all ${
              isPaid
                ? 'border-[#3457D5] bg-white ring-1 ring-[#3457D5] shadow-xs'
                : 'border-[#E5E4DF] bg-white/60 hover:bg-white text-[#686C75]'
            }`}
          >
            <span className="text-xs font-bold block text-[#191B20]">Paid Event</span>
            <span className="text-[11px] text-[#686C75]">Accept online payments via Razorpay</span>
          </button>
        </div>

        {isPaid && (
          <div className="pt-3 border-t border-[#E5E4DF] space-y-4">
            <div className="space-y-2">
              <label htmlFor="price" className="block text-xs font-semibold text-[#191B20]">
                Registration Fee (INR ₹)
              </label>
              <div className="relative max-w-xs">
                <IndianRupee className="w-4 h-4 absolute left-3 top-3 text-[#686C75]" />
                <input
                  type="number"
                  id="price"
                  name="price"
                  min={1}
                  step={1}
                  value={price}
                  onChange={(e) => setPrice(Math.max(1, parseFloat(e.target.value) || 0))}
                  required={isPaid}
                  placeholder="199"
                  className="w-full h-10 pl-9 pr-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-[#686C75]">
                Attendees will pay this amount online via Razorpay before their admission pass and QR code are issued.
              </p>
            </div>

            {/* Cancellation & Refund Policy Settings */}
            <div className="p-3.5 bg-white border border-[#E5E4DF] rounded-[6px] space-y-3">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#191B20] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-[#3457D5]" /> Cancellation & Refund Policy
                </span>
                <p className="text-[11px] text-[#686C75]">
                  Define the rules and refund percentage applicable when an attendee cancels their ticket.
                </p>
              </div>

              <input type="hidden" name="refund_policy_type" value={refundPolicyType} />
              <input type="hidden" name="refund_percentage" value={refundPercentage} />
              <input type="hidden" name="cancellation_deadline_hours" value={cancellationDeadlineHours} />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRefundPolicyType('full');
                    setRefundPercentage(100);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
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
                  onClick={() => {
                    setRefundPolicyType('partial');
                    setRefundPercentage(50);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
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
                  onClick={() => {
                    setRefundPolicyType('time_based');
                    setRefundPercentage(100);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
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
                  onClick={() => {
                    setRefundPolicyType('no_refund');
                    setRefundPercentage(0);
                  }}
                  className={`p-2.5 rounded border text-left transition-all ${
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
                      name="refund_policy_description"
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

      {/* Custom Registration Questions */}
      <div className="pt-2 border-t border-[#E5E4DF]">
        <CustomQuestionsBuilder />
      </div>

      {/* Waitlist Feature Toggle */}
      <div className="p-3 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] space-y-1">
        <label className="flex items-center gap-2 cursor-pointer text-xs text-[#191B20]">
          <input
            type="checkbox"
            name="waitlist_enabled"
            value="true"
            defaultChecked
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
          Initial Status
        </label>
        <select
          name="status"
          id="status"
          className="w-full h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
        >
          <option value="published">Publish Immediately</option>
          <option value="draft">Save as Draft</option>
        </select>
      </div>

      <div className="pt-4 border-t border-[#E5E4DF] flex items-center justify-end gap-3">
        <Link
          href={isAdmin ? "/admin/dashboard" : "/club/dashboard"}
          className="px-4 py-2 border border-[#E5E4DF] rounded-[6px] text-xs font-semibold uppercase tracking-wider text-[#191B20] hover:bg-[#F7F6F2]"
        >
          Cancel
        </Link>
        <Button
          type="submit"
          variant="primary"
          disabled={loading || organizations.length === 0}
          className="min-w-[130px]"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating...
            </span>
          ) : (
            'Create Event'
          )}
        </Button>
      </div>
    </form>
  );
}
