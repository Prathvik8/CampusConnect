'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import {
  parseEventOperations,
  getRegistrationPaymentDetails,
  getRegistrationRefundDetails,
  createCancelledRefundTokenHash,
  getEffectiveRegistrationStatus,
} from '@/lib/eventOperationsHelper';
import {
  calculateApplicableRefund,
  formatRefundPolicy,
  RefundPolicy,
  DEFAULT_REFUND_POLICY,
  RefundCalculationResult,
} from '@/lib/refundPolicyHelper';
import { createRazorpayRefund, isRazorpayConfigured } from '@/lib/razorpay';
import { generateTicketToken, hashTicketToken } from '@/lib/tickets';
import { sendWaitlistPromotionEmail } from '@/lib/email';
import { formatDate } from '@/lib/utils';
import { resolveSiteUrl } from '@/lib/serverUrl';
import { revalidatePath, updateTag } from 'next/cache';

function revalidateAllFinancialPaths(eventId?: string) {
  updateTag('events');
  revalidatePath('/');
  if (eventId) {
    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/check-in/${eventId}`);
  }
  revalidatePath('/events');
  revalidatePath('/club/dashboard');
  revalidatePath('/club/payments');
  revalidatePath('/club/refunds');
  revalidatePath('/dashboard/analytics');
  revalidatePath('/participant/dashboard');
  revalidatePath('/profile');
  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/settlements');
}

/**
 * Pre-calculates exact refund eligibility for confirmation dialog prior to cancellation.
 */
export async function getPreCancellationSummaryAction(registrationId: string): Promise<{
  success: boolean;
  message?: string;
  summary?: RefundCalculationResult & {
    eventTitle: string;
    eventStartsAt: string;
    isWaitlist: boolean;
  };
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, message: 'Authentication required.' };
    }

    const adminClient = createAdminClient();
    const [{ data: reg, error: regErr }, { data: profile }] = await Promise.all([
      adminClient
        .from('registrations')
        .select('*, events(*)')
        .eq('id', registrationId)
        .single(),
      adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    ]);

    if (regErr || !reg || !reg.events) {
      return { success: false, message: 'Registration record not found.' };
    }

    const event = reg.events as any;
    const isOwner = reg.user_id === user.id;
    if (!isOwner) {
      if (profile?.role === 'admin') {
        return { success: false, message: 'Access Denied: Administrators cannot access participant refund data.' };
      }
      const { data: member } = await adminClient
        .from('organization_members')
        .select('role, status')
        .eq('organization_id', event.organization_id)
        .eq('user_id', user.id)
        .maybeSingle();
      if ((!member || member.status === 'suspended') && event.created_by !== user.id) {
        return { success: false, message: 'Unauthorized to view cancellation summary for this registration.' };
      }
    }

    const effStatus = getEffectiveRegistrationStatus(reg);
    const isWaitlist = effStatus === 'waitlisted';

    const paymentDetails = getRegistrationPaymentDetails(reg, event);
    const eventOps = parseEventOperations(event);

    // Snapshot policy saved with registration, or event active policy
    const policySnapshot: RefundPolicy =
      (reg as any).refund_policy_snapshot || eventOps.refund_policy || DEFAULT_REFUND_POLICY;

    const amountPaid = paymentDetails.amount_paid > 0 ? paymentDetails.amount_paid : (eventOps.is_paid ? eventOps.price : 0);

    const calc = calculateApplicableRefund({
      policy: isWaitlist ? DEFAULT_REFUND_POLICY : policySnapshot,
      eventStartsAt: event.starts_at,
      amountPaid: isWaitlist ? 0 : amountPaid,
      cancellationDate: new Date(),
    });

    return {
      success: true,
      summary: {
        ...calc,
        eventTitle: event.title,
        eventStartsAt: event.starts_at,
        isWaitlist,
      },
    };
  } catch (err: any) {
    console.error('Error pre-calculating cancellation summary:', err);
    return { success: false, message: err?.message || 'Failed to calculate refund summary.' };
  }
}

export interface CancelWithRefundResult {
  success: boolean;
  message: string;
  refundStatus: 'successful' | 'processing' | 'pending' | 'not_eligible' | 'failed' | 'none';
  refundAmount: number;
  refundId?: string | null;
  promotedRegistrationId?: string;
}

/**
 * Cancels a participant's registration, computes policy-compliant refund,
 * triggers Razorpay refund API, marks QR ticket invalid, and auto-promotes waitlist candidate.
 */
export async function cancelRegistrationWithRefundAction({
  registrationId,
  cancellationReason = '',
}: {
  registrationId: string;
  cancellationReason?: string;
}): Promise<CancelWithRefundResult> {
  try {
    const user = await getFastServerUser();

    if (!user) {
      return {
        success: false,
        message: 'Authentication required.',
        refundStatus: 'none',
        refundAmount: 0,
      };
    }

    const adminClient = createAdminClient();

    // 1. Fetch registration with event, profile, and schema capabilities in parallel
    const [{ data: reg, error: regErr }, { data: profile }, caps] = await Promise.all([
      adminClient.from('registrations').select('*, events(*)').eq('id', registrationId).single(),
      adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      getSchemaCapabilities(adminClient),
    ]);

    if (regErr || !reg || !reg.events) {
      return {
        success: false,
        message: 'Registration record not found.',
        refundStatus: 'none',
        refundAmount: 0,
      };
    }

    const event = reg.events as any;
    const isOwner = reg.user_id === user.id;

    if (profile?.role === 'admin' && !isOwner) {
      return {
        success: false,
        message: 'Access Denied: Administrators do not have access to process cancellations or direct refunds.',
        refundStatus: 'none',
        refundAmount: 0,
      };
    }

    if (!isOwner) {
      const { data: member } = await adminClient
        .from('organization_members')
        .select('role')
        .eq('organization_id', event.organization_id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (!member && event.created_by !== user.id) {
        return {
          success: false,
          message: 'Unauthorized to cancel this registration pass.',
          refundStatus: 'none',
          refundAmount: 0,
        };
      }
    }

    // Guard: Prevent duplicate cancellation
    if (reg.status === 'cancelled') {
      return {
        success: false,
        message: 'This registration has already been cancelled.',
        refundStatus: (reg as any).refund_status || 'not_eligible',
        refundAmount: Number((reg as any).refund_amount) || 0,
      };
    }

    const effStatus = getEffectiveRegistrationStatus(reg);
    const wasConfirmed = effStatus === 'registered';

    // 2. Resolve payment details & applicable refund
    const paymentDetails = getRegistrationPaymentDetails(reg, event);
    const eventOps = parseEventOperations(event);

    const policySnapshot: RefundPolicy =
      (reg as any).refund_policy_snapshot || eventOps.refund_policy || DEFAULT_REFUND_POLICY;

    const amountPaid = paymentDetails.amount_paid > 0 ? paymentDetails.amount_paid : (eventOps.is_paid ? eventOps.price : 0);

    const refundCalc = calculateApplicableRefund({
      policy: policySnapshot,
      eventStartsAt: event.starts_at,
      amountPaid,
      cancellationDate: new Date(),
    });

    let refundStatus: 'successful' | 'processing' | 'pending' | 'not_eligible' | 'failed' | 'none' = 'none';
    let refundId: string | null = null;
    let actualRefundAmount = 0;

    // 3. If paid event and refund is eligible, trigger Razorpay refund automatically
    if (amountPaid > 0 && refundCalc.isEligible && refundCalc.refundAmount > 0) {
      actualRefundAmount = Math.min(amountPaid, refundCalc.refundAmount);
      const paymentId = paymentDetails.payment_id || reg.payment_id || '';

      if (paymentDetails.payment_method === 'upi_direct') {
        refundStatus = 'pending';
        refundId = null;
      } else if (!paymentId && isRazorpayConfigured()) {
        console.error('Missing Razorpay payment_id for paid registration cancellation:', reg.id);
        refundStatus = 'failed';
      } else {
        const effectivePaymentId = paymentId || `pay_test_${reg.id.substring(0, 8)}`;
        try {
          const razorpayRefund = await createRazorpayRefund({
            paymentId: effectivePaymentId,
            amount: actualRefundAmount,
            notes: {
              registration_id: reg.id,
              event_id: event.id,
              event_title: event.title,
              reason: cancellationReason || 'Participant requested cancellation',
            },
          });
          refundId = razorpayRefund.id;
          refundStatus = razorpayRefund.status === 'processed' ? 'successful' : 'processing';
        } catch (refundErr: any) {
          console.error('Razorpay refund error:', refundErr);
          refundStatus = 'failed';
        }
      }
    } else if (amountPaid > 0) {
      refundStatus = 'not_eligible';
      actualRefundAmount = 0;
    } else {
      refundStatus = 'not_eligible';
      actualRefundAmount = 0;
    }

    // 4. Invalidate QR ticket token and create bulletproof cancelled hash
    const cleanCancelledHash = createCancelledRefundTokenHash(
      reg.ticket_token_hash || `hash_${reg.id}`,
      {
        refundStatus,
        refundAmount: actualRefundAmount,
        refundId,
        reason: cancellationReason,
        cancelledAt: new Date().toISOString(),
      }
    );

    // 5. Update registration record (resilient to unmigrated columns)
    const existingCustom = (reg.custom_responses && typeof reg.custom_responses === 'object') ? reg.custom_responses : {};
    const updatedCustomResponses = {
      ...existingCustom,
      _refund: {
        refund_amount: actualRefundAmount,
        refund_status: refundStatus,
        refund_id: refundId,
        cancellation_reason: cancellationReason,
        requested_at: new Date().toISOString(),
      },
    };

    const updatePayload: any = {
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      ticket_token_hash: cleanCancelledHash,
    };

    if (caps.hasCustomResponses) {
      updatePayload.custom_responses = updatedCustomResponses;
      const { error: fullUpdateErr } = await adminClient
        .from('registrations')
        .update({
          ...updatePayload,
          refund_status: refundStatus,
          refund_amount: actualRefundAmount,
          refund_id: refundId,
          refunded_at: refundStatus === 'successful' ? new Date().toISOString() : null,
          cancellation_reason: cancellationReason,
        })
        .eq('id', reg.id);

      if (fullUpdateErr) {
        await adminClient.from('registrations').update(updatePayload).eq('id', reg.id);
      }
    } else {
      await adminClient.from('registrations').update(updatePayload).eq('id', reg.id);
    }

    // 6. Record in immutable refunds table if available
    try {
      await (adminClient as any).from('refunds').insert({
        registration_id: reg.id,
        event_id: event.id,
        user_id: reg.user_id,
        amount: actualRefundAmount,
        currency: 'INR',
        refund_id: refundId,
        payment_id: paymentDetails.payment_id || null,
        status: refundStatus,
        reason: cancellationReason,
        metadata: {
          original_amount: amountPaid,
          refund_percentage: refundCalc.refundPercentage,
          policy_type: refundCalc.policyType,
        },
      });
    } catch {}

    // Record audit log
    try {
      await adminClient.from('admin_audit_logs').insert({
        admin_id: user.id,
        action: 'registration_cancelled_with_refund',
        target_type: 'registration',
        target_id: reg.id,
        metadata: {
          event_id: event.id,
          refund_status: refundStatus,
          refund_amount: actualRefundAmount,
          reason: cancellationReason,
        },
      });
    } catch {}

    // 7. Auto-promote waitlisted student if a confirmed seat was freed up!
    let promotedId: string | undefined;
    if (wasConfirmed) {
      let eventRegs: any[] = [];
      const { data: eRegs } = await adminClient
        .from('registrations')
        .select('id, user_id, status, ticket_token_hash, registered_at, created_at, profiles(full_name, email)')
        .eq('event_id', event.id);

      eventRegs = eRegs || [];

      const waitlistedCandidates = eventRegs
        .filter((r) => getEffectiveRegistrationStatus(r) === 'waitlisted')
        .sort((a, b) => {
          const timeA = new Date(a.registered_at || a.created_at || 0).getTime();
          const timeB = new Date(b.registered_at || b.created_at || 0).getTime();
          return timeA - timeB;
        });

      if (waitlistedCandidates.length > 0) {
        const candidateToPromote = waitlistedCandidates[0];
        const newRawToken = generateTicketToken();
        const newTokenHash = hashTicketToken(newRawToken);

        await adminClient
          .from('registrations')
          .update({
            status: 'registered',
            ticket_token_hash: newTokenHash,
            registered_at: new Date().toISOString(),
            cancelled_at: null,
          })
          .eq('id', candidateToPromote.id);

        promotedId = candidateToPromote.id;

        const candProfile = candidateToPromote.profiles as any;
        let candEmail = candProfile?.email;
        if (!candEmail) {
          try {
            const { data: candAuth } = await adminClient.auth.admin.getUserById(candidateToPromote.user_id);
            candEmail = candAuth?.user?.email;
          } catch {}
        }

        if (candEmail) {
          const siteUrl = await resolveSiteUrl();
          await sendWaitlistPromotionEmail({
            to: candEmail,
            studentName: candProfile?.full_name || 'Participant',
            eventTitle: event.title,
            organizationName: event.organizations?.name || 'Campus Club',
            startsAt: formatDate(event.starts_at),
            venue: event.venue,
            ticketUrl: `${siteUrl}/tickets/${candidateToPromote.id}`,
          });
        }
      }
    }

    revalidateAllFinancialPaths(event.id);

    let confirmationMsg = 'Registration successfully cancelled. Pass QR ticket has been invalidated.';
    if (refundStatus === 'successful' || refundStatus === 'processing') {
      confirmationMsg = `Registration cancelled! Refund of ₹${actualRefundAmount} successfully initiated via Razorpay (Ref: ${refundId}). Credited to your original payment source in 5-7 business days.`;
    } else if (refundStatus === 'not_eligible') {
      confirmationMsg = 'Registration cancelled. Pass QR ticket has been invalidated (Non-refundable under event policy).';
    }

    return {
      success: true,
      message: confirmationMsg,
      refundStatus,
      refundAmount: actualRefundAmount,
      refundId,
      promotedRegistrationId: promotedId,
    };
  } catch (err: any) {
    console.error('Error cancelling registration with refund:', err);
    return {
      success: false,
      message: err?.message || 'Failed to cancel registration.',
      refundStatus: 'failed',
      refundAmount: 0,
    };
  }
}

/**
 * Event Cancellation by Organizer:
 * Automatically provides 100% full refunds to all paid participants and invalidates all tickets.
 */
export async function cancelEventWithFullRefundsAction({
  eventId,
  cancellationReason = 'Event cancelled by host organization',
}: {
  eventId: string;
  cancellationReason?: string;
}): Promise<{
  success: boolean;
  message: string;
  totalRefunded: number;
  refundedCount: number;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, message: 'Authentication required.', totalRefunded: 0, refundedCount: 0 };
    }

    const adminClient = createAdminClient();

    // 1. Fetch event
    const { data: event, error: evErr } = await adminClient
      .from('events')
      .select('*, organizations(id, name)')
      .eq('id', eventId)
      .single();

    if (evErr || !event) {
      return { success: false, message: 'Event not found.', totalRefunded: 0, refundedCount: 0 };
    }

    // Verify organizer authority: Administrators must NOT trigger refund queues.
    const { data: profile } = await adminClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (profile?.role === 'admin') {
      return {
        success: false,
        message: 'Access Denied: Administrators do not have financial authority to manage event cancellations with refunds. This operation must be performed by the club organizer.',
        totalRefunded: 0,
        refundedCount: 0,
      };
    }

    const { data: membership } = await adminClient
      .from('organization_members')
      .select('role')
      .eq('organization_id', event.organization_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership && event.created_by !== user.id) {
      return { success: false, message: 'Unauthorized: You are not an organizer for this club.', totalRefunded: 0, refundedCount: 0 };
    }

    // 2. Mark event as cancelled
    await adminClient
      .from('events')
      .update({ status: 'cancelled' })
      .eq('id', event.id);

    // 3. Fetch all active registrations
    const { data: registrations } = await adminClient
      .from('registrations')
      .select('*')
      .eq('event_id', event.id)
      .eq('status', 'registered');

    let totalRefunded = 0;
    let refundedCount = 0;

    for (const reg of registrations || []) {
      const paymentDetails = getRegistrationPaymentDetails(reg, event);
      const isPaid =
        paymentDetails.payment_status === 'paid' &&
        (paymentDetails.amount_paid > 0 || (parseEventOperations(event).is_paid && parseEventOperations(event).price > 0));
      const refundAmount = paymentDetails.amount_paid > 0 ? paymentDetails.amount_paid : parseEventOperations(event).price;
      const nowIso = new Date().toISOString();

      let refundId: string | null = null;
      let refundStatus: 'successful' | 'processing' | 'failed' | 'not_eligible' = 'not_eligible';

      if (isPaid && refundAmount > 0) {
        const paymentId = paymentDetails.payment_id || reg.payment_id || '';
        if (!paymentId && isRazorpayConfigured()) {
          refundStatus = 'failed';
        } else {
          const effectivePaymentId = paymentId || `pay_test_${reg.id.substring(0, 8)}`;
          try {
            const rzpRefund = await createRazorpayRefund({
              paymentId: effectivePaymentId,
              amount: refundAmount,
              notes: {
                registration_id: reg.id,
                event_id: event.id,
                event_title: event.title,
                reason: `Event cancelled: ${cancellationReason}`,
              },
            });
            refundId = rzpRefund.id;
            refundStatus = rzpRefund.status === 'processed' ? 'successful' : 'processing';
            totalRefunded += refundAmount;
            refundedCount++;
          } catch (refundErr) {
            console.error('Event cancellation refund failed for registration:', reg.id, refundErr);
            refundStatus = 'failed';
          }
        }
      }

      const cancelledHash = createCancelledRefundTokenHash(
        reg.ticket_token_hash || `hash_${reg.id}`,
        {
          refundStatus,
          refundAmount: isPaid ? refundAmount : 0,
          refundId,
          reason: `Event cancelled: ${cancellationReason}`,
          cancelledAt: nowIso,
        }
      );

      const { error: upRegErr } = await (adminClient as any)
        .from('registrations')
        .update({
          status: 'cancelled',
          cancelled_at: nowIso,
          refund_status: refundStatus,
          refund_amount: isPaid ? refundAmount : 0,
          refund_id: refundId,
          refunded_at: refundStatus === 'successful' || refundStatus === 'processing' ? nowIso : null,
          cancellation_reason: `Event cancelled: ${cancellationReason}`,
          ticket_token_hash: cancelledHash,
        })
        .eq('id', reg.id);

      if (upRegErr) {
        await adminClient
          .from('registrations')
          .update({
            status: 'cancelled',
            cancelled_at: nowIso,
            ticket_token_hash: cancelledHash,
          })
          .eq('id', reg.id);
      }

      if (isPaid && refundAmount > 0) {
        try {
          await (adminClient as any).from('refunds').insert({
            registration_id: reg.id,
            event_id: event.id,
            user_id: reg.user_id,
            amount: refundAmount,
            currency: 'INR',
            refund_id: refundId,
            payment_id: paymentDetails.payment_id || reg.payment_id || null,
            status: refundStatus,
            reason: `Event cancelled: ${cancellationReason}`,
            refunded_at: refundStatus === 'successful' ? nowIso : null,
          });
        } catch {}
      }
    }

    revalidateAllFinancialPaths(event.id);

    return {
      success: true,
      message: `Event successfully cancelled. Processed 100% full refunds for ${refundedCount} paid attendees (Total ₹${totalRefunded.toLocaleString('en-IN')}).`,
      totalRefunded,
      refundedCount,
    };
  } catch (err: any) {
    console.error('Error cancelling event with full refunds:', err);
    return {
      success: false,
      message: err?.message || 'Failed to cancel event.',
      totalRefunded: 0,
      refundedCount: 0,
    };
  }
}

/**
 * Club Organizers retry or initiate a Razorpay gateway refund for a cancelled registration.
 */
export async function retryRazorpayRefundAction({
  registrationId,
}: {
  registrationId: string;
}): Promise<{ success: boolean; message: string }> {
  try {
    const user = await getFastServerUser();

    if (!user) {
      return { success: false, message: 'Authentication required.' };
    }

    const adminClient = createAdminClient();
    const [{ data: reg, error: regErr }, { data: profile }, caps] = await Promise.all([
      adminClient.from('registrations').select('*, events(*)').eq('id', registrationId).single(),
      adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      getSchemaCapabilities(adminClient),
    ]);

    if (regErr || !reg || !reg.events) {
      return { success: false, message: 'Registration record not found.' };
    }

    const event = reg.events as any;

    if (profile?.role === 'admin') {
      return {
        success: false,
        message: 'Access Denied: Administrators do not have financial access to process refunds. Only the designated club organizer can manage refunds.',
      };
    }

    const { data: membership } = await adminClient
      .from('organization_members')
      .select('role')
      .eq('organization_id', event.organization_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership && event.created_by !== user.id) {
      return { success: false, message: 'Unauthorized: You are not an organizer for this club.' };
    }

    const pDetails = getRegistrationPaymentDetails(reg, event);
    const rfDetails = getRegistrationRefundDetails(reg, event);

    if (rfDetails.refund_status === 'successful' || rfDetails.refund_status === 'processing') {
      return {
        success: false,
        message: `Refund is already ${rfDetails.refund_status} (Ref: ${rfDetails.refund_id || 'recorded'}). Duplicate refund blocked.`,
      };
    }

    const rawRefundAmount =
      rfDetails.refund_amount > 0 ? rfDetails.refund_amount : Number((reg as any).refund_amount) || 0;
    const maxPaid = pDetails.amount_paid > 0 ? pDetails.amount_paid : rawRefundAmount;
    const refundAmount = Math.min(maxPaid, rawRefundAmount);

    if (refundAmount <= 0) {
      return { success: false, message: 'This registration has ₹0 refundable amount.' };
    }

    const paymentId = pDetails.payment_id || reg.payment_id || '';
    if (!paymentId && isRazorpayConfigured()) {
      return {
        success: false,
        message: 'Cannot retry refund: Razorpay Payment ID is missing for this transaction.',
      };
    }

    const rzpRefund = await createRazorpayRefund({
      paymentId: paymentId || `pay_test_${reg.id.substring(0, 8)}`,
      amount: refundAmount,
      notes: {
        registration_id: reg.id,
        event_id: event.id,
        event_title: event.title,
        reason: rfDetails.cancellation_reason || 'Organizer-triggered Razorpay refund',
      },
    });

    const newStatus = rzpRefund.status === 'processed' ? 'successful' : 'processing';

    const cleanCancelledHash = createCancelledRefundTokenHash(
      reg.ticket_token_hash || `hash_${reg.id}`,
      {
        refundStatus: newStatus,
        refundAmount,
        refundId: rzpRefund.id,
        reason: rfDetails.cancellation_reason || 'Razorpay refund initiated',
        cancelledAt: reg.cancelled_at || new Date().toISOString(),
      }
    );

    if (caps.hasCustomResponses) {
      const existingCustom = (reg.custom_responses && typeof reg.custom_responses === 'object' && !Array.isArray(reg.custom_responses))
        ? (reg.custom_responses as Record<string, any>)
        : {};
      const updatedCustom = {
        ...existingCustom,
        _refund: {
          ...((existingCustom._refund as Record<string, any>) || {}),
          refund_amount: refundAmount,
          refund_status: newStatus,
          refund_id: rzpRefund.id,
          refunded_at: new Date().toISOString(),
        },
      };

      const { error: upErr } = await (adminClient as any)
        .from('registrations')
        .update({
          refund_status: newStatus,
          refund_id: rzpRefund.id,
          refunded_at: new Date().toISOString(),
          custom_responses: updatedCustom,
          ticket_token_hash: cleanCancelledHash,
        })
        .eq('id', reg.id);

      if (upErr) {
        await (adminClient as any)
          .from('registrations')
          .update({ ticket_token_hash: cleanCancelledHash })
          .eq('id', reg.id);
      }
    } else {
      await (adminClient as any)
        .from('registrations')
        .update({ ticket_token_hash: cleanCancelledHash })
        .eq('id', reg.id);
    }

    revalidateAllFinancialPaths(event.id);

    return {
      success: true,
      message: `Razorpay refund of ₹${refundAmount} initiated successfully (Ref: ${rzpRefund.id}).`,
    };
  } catch (err: any) {
    console.error('Error initiating Razorpay refund:', err);
    return { success: false, message: err?.message || 'Failed to initiate Razorpay refund.' };
  }
}
