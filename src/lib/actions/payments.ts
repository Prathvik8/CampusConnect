'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import {
  createRazorpayOrder,
  verifyRazorpaySignature,
  fetchRazorpayPayment,
  getRazorpayCredentials,
  isRazorpayConfigured,
} from '@/lib/razorpay';
import { generateTicketToken, hashTicketToken } from '@/lib/tickets';
import {
  parseEventOperations,
  getEffectiveRegistrationStatus,
  getRegistrationPaymentDetails,
  createPaidPaymentTokenHash,
  getRegistrationWindowState,
} from '@/lib/eventOperationsHelper';
import { DEFAULT_REFUND_POLICY } from '@/lib/refundPolicyHelper';
import { sendRegistrationConfirmationEmail } from '@/lib/email';
import { formatDate } from '@/lib/utils';
import { resolveSiteUrl } from '@/lib/serverUrl';
import { revalidatePath, updateTag } from 'next/cache';

export interface CreatePaymentOrderResult {
  success: boolean;
  message?: string;
  orderId?: string;
  amount?: number; // in paise
  amountInINR?: number;
  currency?: string;
  keyId?: string;
  registrationId?: string;
  eventTitle?: string;
  userDetails?: {
    name: string;
    email: string;
  };
}

export interface VerifyPaymentResult {
  success: boolean;
  message: string;
  registrationId?: string;
}

function revalidateAllEventPaths(eventId: string) {
  updateTag('events');
  revalidatePath('/');
  revalidatePath(`/events/${eventId}`);
  revalidatePath('/events');
  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath(`/check-in/${eventId}`);
  revalidatePath('/club/dashboard');
  revalidatePath('/club/payments');
  revalidatePath('/club/refunds');
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/registrations');
  revalidatePath('/dashboard/analytics');
  revalidatePath('/participant/dashboard');
  revalidatePath('/profile');
  revalidatePath('/admin/dashboard');
}

/**
 * Creates a Razorpay Order for a paid event registration.
 * Keeps registration unconfirmed (`status: 'cancelled'`, `payment_status: 'pending'`)
 * until server-side Razorpay signature & payment verification succeeds.
 */
export async function createPaymentOrderAction({
  eventId,
  customResponses = {},
}: {
  eventId: string;
  customResponses?: Record<string, any>;
}): Promise<CreatePaymentOrderResult> {
  try {
    if (!eventId) {
      return { success: false, message: 'Event ID is required.' };
    }

    const user = await getFastServerUser();
    if (!user) {
      return {
        success: false,
        message: 'Authentication required. Please sign in to register.',
      };
    }

    const adminClient = createAdminClient();

    // Fetch profile, event, registrations, and schema capabilities in parallel
    const [
      { data: profile },
      { data: rawEvent, error: eventErr },
      { data: allEventRegs },
      caps,
    ] = await Promise.all([
      adminClient.from('profiles').select('full_name, role').eq('id', user.id).maybeSingle(),
      adminClient.from('events').select('*, organizations(name)').eq('id', eventId).single(),
      adminClient.from('registrations').select('*').eq('event_id', eventId),
      getSchemaCapabilities(adminClient),
    ]);

    if (profile?.role === 'club' || profile?.role === 'admin') {
      return {
        success: false,
        message:
          'Club organizers and administrators cannot claim attendee passes. Please log in with a student participant account.',
      };
    }

    // Ensure FK target exists in public.profiles
    if (!profile) {
      await adminClient.from('profiles').upsert(
        {
          id: user.id,
          full_name:
            user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            user.email?.split('@')[0] ||
            'Participant',
          role: 'participant',
        } as any,
        { onConflict: 'id', ignoreDuplicates: true }
      );
    }

    if (eventErr || !rawEvent) {
      return { success: false, message: 'Event does not exist.' };
    }

    if (rawEvent.status !== 'published') {
      return { success: false, message: 'Event is not open for registration.' };
    }

    const regWindow = getRegistrationWindowState(rawEvent);
    if (regWindow.isClosed) {
      return { success: false, message: regWindow.reason || 'Registration is closed.' };
    }

    const eventOps = parseEventOperations(rawEvent);
    if (!eventOps.is_paid || eventOps.price <= 0) {
      return {
        success: false,
        message: 'This is a free event. Please use standard registration.',
      };
    }

    const priceInINR = eventOps.price;

    // Duplicate registration check
    const existingReg = allEventRegs?.find((r) => r.user_id === user.id);
    if (existingReg) {
      const eff = getEffectiveRegistrationStatus(existingReg);
      const pDetails = getRegistrationPaymentDetails(existingReg, rawEvent);

      if (eff === 'registered' && (pDetails.payment_status === 'paid' || pDetails.payment_status === 'free')) {
        return {
          success: false,
          message: 'You already have an active confirmed registration pass for this event.',
        };
      }
    }

    // Capacity check (only confirmed active seats count towards limit)
    const confirmedCount = (allEventRegs || []).filter(
      (r) => getEffectiveRegistrationStatus(r) === 'registered'
    ).length;

    if (confirmedCount >= rawEvent.capacity) {
      return {
        success: false,
        message: 'Event is at full capacity. Paid registrations cannot be accepted.',
      };
    }

    // Create Razorpay Order
    const receiptId = `rcpt_${Date.now()}_${user.id.substring(0, 6)}`;
    const razorpayOrder = await createRazorpayOrder({
      amount: priceInINR,
      currency: 'INR',
      receipt: receiptId,
      notes: {
        event_id: eventId,
        user_id: user.id,
        event_title: rawEvent.title,
      },
    });

    const { keyId } = getRazorpayCredentials();

    const customWithPayment = {
      ...customResponses,
      _payment: {
        payment_status: 'pending',
        amount_paid: priceInINR,
        currency: 'INR',
        order_id: razorpayOrder.id,
        created_at: new Date().toISOString(),
      },
    };

    let registrationId = '';
    const tempHash = `pending_pay_${razorpayOrder.id}_${Math.random().toString(36).substring(2, 8)}`;

    if (existingReg) {
      const baseUpdate: Record<string, any> = {
        status: 'cancelled',
        ticket_token_hash: tempHash,
        payment_status: 'pending',
        amount_paid: priceInINR,
        currency: 'INR',
        order_id: razorpayOrder.id,
      };
      if (caps.hasCustomResponses) {
        baseUpdate.custom_responses = customWithPayment;
      }

      const { data: updated, error: upErr } = await adminClient
        .from('registrations')
        .update(baseUpdate as any)
        .eq('id', existingReg.id)
        .select('id')
        .single();

      if (upErr || !updated) {
        await adminClient
          .from('registrations')
          .update({
            status: 'cancelled',
            ticket_token_hash: tempHash,
          })
          .eq('id', existingReg.id);
      }

      registrationId = updated?.id || existingReg.id;
    } else {
      const baseInsert: Record<string, any> = {
        event_id: eventId,
        user_id: user.id,
        ticket_token_hash: tempHash,
        status: 'cancelled', // Unconfirmed until Razorpay payment is verified
        payment_status: 'pending',
        amount_paid: priceInINR,
        currency: 'INR',
        order_id: razorpayOrder.id,
      };
      if (caps.hasCustomResponses) {
        baseInsert.custom_responses = customWithPayment;
      }

      const { data: inserted, error: insErr } = await adminClient
        .from('registrations')
        .insert(baseInsert as any)
        .select('id')
        .single();

      if (!insErr && inserted) {
        registrationId = inserted.id;
      } else {
        const { data: fallbackReg } = await adminClient
          .from('registrations')
          .insert({
            event_id: eventId,
            user_id: user.id,
            ticket_token_hash: tempHash,
            status: 'cancelled',
          })
          .select('id')
          .single();

        registrationId = fallbackReg?.id || '';
      }
    }

    // Optional audit record in payments table if present
    try {
      await adminClient.from('payments').insert({
        registration_id: registrationId || null,
        event_id: eventId,
        user_id: user.id,
        order_id: razorpayOrder.id,
        amount: priceInINR,
        currency: 'INR',
        status: 'created',
        receipt: receiptId,
        metadata: {
          event_title: rawEvent.title,
          custom_responses: customResponses,
        },
      });
    } catch {}

    return {
      success: true,
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount, // paise
      amountInINR: priceInINR,
      currency: razorpayOrder.currency,
      keyId,
      registrationId,
      eventTitle: rawEvent.title,
      userDetails: {
        name: profile?.full_name || 'Participant',
        email: user.email || '',
      },
    };
  } catch (err: any) {
    console.error('Error in createPaymentOrderAction:', err);
    return {
      success: false,
      message: err?.message || 'Failed to initialize payment gateway. Please try again.',
    };
  }
}

/**
 * Server-side Razorpay payment verification.
 * Validates HMAC SHA-256 signature and confirms payment capture/authorization via Razorpay API.
 * ONLY on successful verification:
 * - Generates secure cryptographic QR ticket pass
 * - Confirms registration (`status: 'registered'`, `payment_status: 'paid'`)
 * - Dispatches confirmation email
 */
export async function verifyPaymentAction({
  eventId,
  registrationId,
  orderId,
  paymentId,
  signature,
  customResponses = {},
}: {
  eventId: string;
  registrationId?: string;
  orderId: string;
  paymentId: string;
  signature: string;
  customResponses?: Record<string, any>;
}): Promise<VerifyPaymentResult> {
  try {
    const user = await getFastServerUser();
    if (!user) {
      return { success: false, message: 'Authentication required.' };
    }

    if (!orderId || !paymentId || !signature) {
      return {
        success: false,
        message: 'Invalid payment response: missing transaction credentials.',
      };
    }

    const adminClient = createAdminClient();

    // 1. Cryptographically verify Razorpay HMAC SHA-256 signature
    const isValidSignature = verifyRazorpaySignature({
      orderId,
      paymentId,
      signature,
    });

    if (!isValidSignature) {
      try {
        await adminClient
          .from('payments')
          .update({
            status: 'failed',
            error_code: 'SIGNATURE_VERIFICATION_FAILED',
            error_description: 'Cryptographic signature did not match order and payment payload.',
            updated_at: new Date().toISOString(),
          })
          .eq('order_id', orderId);
      } catch {}

      return {
        success: false,
        message: 'Security validation failed: invalid payment signature. Registration was not confirmed.',
      };
    }

    // 2. Fetch event, capabilities, user profile, payment audit record, and event registrations in parallel
    const [{ data: event, error: eventErr }, caps, { data: profile }, { data: paymentRow }, { data: allEventRegs }] =
      await Promise.all([
        adminClient.from('events').select('*, organizations(name)').eq('id', eventId).single(),
        getSchemaCapabilities(adminClient),
        adminClient.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
        adminClient.from('payments').select('*').eq('order_id', orderId).maybeSingle(),
        adminClient.from('registrations').select('*').eq('event_id', eventId),
      ]);

    if (eventErr || !event) {
      return { success: false, message: 'Event not found.' };
    }

    if (event.status !== 'published') {
      return { success: false, message: 'Event is no longer open for registration.' };
    }

    // Verify order ownership when payment audit record exists
    if (paymentRow && (paymentRow.user_id !== user.id || paymentRow.event_id !== eventId)) {
      return {
        success: false,
        message: 'Security validation failed: order does not belong to this attendee or event.',
      };
    }

    // Idempotency check: if already confirmed & paid for this order/payment, return success cleanly
    const currentUserReg = (allEventRegs || []).find((r) => r.user_id === user.id);
    if (currentUserReg) {
      const effStatus = getEffectiveRegistrationStatus(currentUserReg);
      const existingPay = getRegistrationPaymentDetails(currentUserReg, event);
      if (
        effStatus === 'registered' &&
        existingPay.payment_status === 'paid' &&
        (existingPay.order_id === orderId || existingPay.payment_id === paymentId)
      ) {
        return {
          success: true,
          message: 'Payment already verified! Your attendee ticket pass is confirmed.',
          registrationId: currentUserReg.id,
        };
      }
    }

    // Capacity check excluding caller's own pending row
    const confirmedCount = (allEventRegs || []).filter(
      (r) => r.user_id !== user.id && getEffectiveRegistrationStatus(r) === 'registered'
    ).length;
    if (confirmedCount >= event.capacity) {
      return {
        success: false,
        message: 'Event capacity is full. Please contact the organizer regarding this payment.',
      };
    }

    const eventOps = parseEventOperations(event);
    const pricePaid = eventOps.price;
    const expectedPaise = Math.round(pricePaid * 100);

    // 3. Double-check payment status and exact amount directly with Razorpay API when configured
    if (isRazorpayConfigured()) {
      const rzpPayment = await fetchRazorpayPayment(paymentId);
      if (
        !rzpPayment ||
        rzpPayment.order_id !== orderId ||
        (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized') ||
        rzpPayment.currency !== 'INR' ||
        Number(rzpPayment.amount) !== expectedPaise
      ) {
        try {
          await adminClient
            .from('payments')
            .update({
              status: 'failed',
              error_code: 'PAYMENT_VERIFICATION_MISMATCH',
              error_description: `Gateway status=${rzpPayment?.status || 'unknown'}, order_id=${rzpPayment?.order_id || 'missing'}, amount=${rzpPayment?.amount || 'unknown'}`,
              updated_at: new Date().toISOString(),
            })
            .eq('order_id', orderId);
        } catch {}

        return {
          success: false,
          message: 'Payment could not be verified with Razorpay. Registration remains unconfirmed.',
        };
      }
    }

    const paidAt = new Date().toISOString();

    // 4. Generate cryptographic QR ticket token & resilient paid token hash
    const rawToken = generateTicketToken();
    const tokenHash = hashTicketToken(rawToken);
    const paidTokenHash = createPaidPaymentTokenHash(tokenHash, {
      amount: pricePaid,
      orderId,
      paymentId,
      paidAt,
      customResponses,
    });

    // 5. Confirm registration ('registered') only after verification passed
    const policySnapshot = eventOps.refund_policy || DEFAULT_REFUND_POLICY;
    const customWithPaidMeta = {
      ...customResponses,
      _payment: {
        payment_status: 'paid',
        payment_method: 'razorpay',
        amount_paid: pricePaid,
        currency: 'INR',
        order_id: orderId,
        payment_id: paymentId,
        paid_at: paidAt,
      },
      _refund_policy: policySnapshot,
    };

    const targetRegId = registrationId || currentUserReg?.id;
    let confirmedId = targetRegId;

    const nativePaidFields: Record<string, any> = {
      status: 'registered',
      payment_status: 'paid',
      amount_paid: pricePaid,
      currency: 'INR',
      order_id: orderId,
      payment_id: paymentId,
      payment_signature: signature,
      paid_at: paidAt,
      ticket_token_hash: paidTokenHash,
      registered_at: paidAt,
      cancelled_at: null,
    };

    if (caps.hasCustomResponses) {
      nativePaidFields.refund_policy_snapshot = policySnapshot;
      nativePaidFields.custom_responses = customWithPaidMeta;
    }

    if (targetRegId) {
      const { error: upErr } = await adminClient
        .from('registrations')
        .update(nativePaidFields as any)
        .eq('id', targetRegId);

      if (upErr) {
        await adminClient
          .from('registrations')
          .update({
            status: 'registered',
            ticket_token_hash: paidTokenHash,
            registered_at: paidAt,
            cancelled_at: null,
          })
          .eq('id', targetRegId);
      }
    } else {
      const { data: insRow, error: insErr } = await adminClient
        .from('registrations')
        .insert({
          event_id: eventId,
          user_id: user.id,
          ...nativePaidFields,
        } as any)
        .select('id')
        .single();

      if (!insErr && insRow) {
        confirmedId = insRow.id;
      } else {
        const { data: baseRow } = await adminClient
          .from('registrations')
          .insert({
            event_id: eventId,
            user_id: user.id,
            ticket_token_hash: paidTokenHash,
            status: 'registered',
            registered_at: paidAt,
          })
          .select('id')
          .single();

        confirmedId = baseRow?.id;
      }
    }

    if (!confirmedId) {
      const { data: finalLookup } = await adminClient
        .from('registrations')
        .select('id')
        .eq('event_id', eventId)
        .eq('user_id', user.id)
        .maybeSingle();
      confirmedId = finalLookup?.id;
    }

    // 6. Update audit record in payments table if present
    try {
      await adminClient
        .from('payments')
        .update({
          registration_id: confirmedId || null,
          payment_id: paymentId,
          signature,
          status: 'captured',
          updated_at: paidAt,
        })
        .eq('order_id', orderId);
    } catch {}

    // 7. Send email confirmation with QR ticket link
    const studentEmail = user.email || '';
    const studentName = profile?.full_name || 'Participant';
    const siteUrl = await resolveSiteUrl();

    if (studentEmail && confirmedId) {
      await sendRegistrationConfirmationEmail({
        to: studentEmail,
        studentName,
        eventTitle: event.title,
        organizationName: (event as any).organizations?.name || 'Campus Club',
        startsAt: formatDate(event.starts_at),
        venue: event.venue,
        ticketUrl: `${siteUrl}/tickets/${confirmedId}`,
        isWaitlisted: false,
      }).catch((e) => console.warn('Could not dispatch receipt email:', e));
    }

    revalidateAllEventPaths(eventId);

    return {
      success: true,
      message: 'Payment verified successfully! Your attendee ticket pass is confirmed.',
      registrationId: confirmedId,
    };
  } catch (err: any) {
    console.error('Error in verifyPaymentAction:', err);
    return {
      success: false,
      message: err?.message || 'Failed to complete payment verification.',
    };
  }
}
