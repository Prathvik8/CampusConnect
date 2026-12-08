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
  createPendingUpiPaymentTokenHash,
  createVerifiedUpiPaymentTokenHash,
  createRejectedUpiPaymentTokenHash,
  getRegistrationWindowState,
} from '@/lib/eventOperationsHelper';
import { buildUpiPaymentUri, isValidUpiId } from '@/lib/clubFinanceHelper';
import { resolveClubReceivingUpi } from '@/lib/clubUpiResolver';
import QRCode from 'qrcode';
import { DEFAULT_REFUND_POLICY } from '@/lib/refundPolicyHelper';
import { sendRegistrationConfirmationEmail } from '@/lib/email';
import { formatDate } from '@/lib/utils';
import { revalidatePath, revalidateTag } from 'next/cache';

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
  revalidateTag('events', 'max');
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
      adminClient
        .from('registrations')
        .select('*')
        .eq('event_id', eventId),
      getSchemaCapabilities(adminClient),
    ]);

    if (profile?.role === 'club' || profile?.role === 'admin') {
      return {
        success: false,
        message:
          'Club organizers and administrators cannot claim attendee passes. Please log in with a student participant account.',
      };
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

    // 2. Fetch event, capabilities, and user profile in parallel
    const [{ data: event, error: eventErr }, caps, { data: profile }] = await Promise.all([
      adminClient.from('events').select('*, organizations(name)').eq('id', eventId).single(),
      getSchemaCapabilities(adminClient),
      adminClient.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
    ]);

    if (eventErr || !event) {
      return { success: false, message: 'Event not found.' };
    }

    const eventOps = parseEventOperations(event);
    const pricePaid = eventOps.price;
    const expectedPaise = Math.round(pricePaid * 100);

    // 3. Double-check payment status and amount directly with Razorpay API when configured
    const isSimulatedTestTx = orderId.startsWith('order_test_') || paymentId.startsWith('pay_test_');
    if (isRazorpayConfigured() && !isSimulatedTestTx) {
      const rzpPayment = await fetchRazorpayPayment(paymentId);
      if (
        !rzpPayment ||
        rzpPayment.order_id !== orderId ||
        (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized') ||
        Number(rzpPayment.amount) < expectedPaise
      ) {
        try {
          await adminClient
            .from('payments')
            .update({
              status: 'failed',
              error_code: 'PAYMENT_VERIFICATION_MISMATCH',
              error_description: `Gateway status=${rzpPayment?.status || 'unknown'}, order_id=${rzpPayment?.order_id || 'missing'}`,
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

    let targetRegId = registrationId;
    if (!targetRegId) {
      const { data: existingUserReg } = await adminClient
        .from('registrations')
        .select('id')
        .eq('event_id', eventId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existingUserReg?.id) {
        targetRegId = existingUserReg.id;
      }
    }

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
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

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

export interface DirectUpiCheckoutInfoResult {
  success: boolean;
  message?: string;
  upiId?: string;
  payeeName?: string;
  bankName?: string | null;
  amountInINR?: number;
  upiUri?: string;
  qrDataUrl?: string;
  eventTitle?: string;
  organizationName?: string;
}

/**
 * Generates direct-to-club NPCI UPI checkout URI and QR code for a paid event.
 * Website collects ₹0 — funds transfer directly from attendee's UPI app to the club's UPI ID.
 */
export async function getDirectUpiCheckoutInfoAction({
  eventId,
}: {
  eventId: string;
}): Promise<DirectUpiCheckoutInfoResult> {
  try {
    const user = await getFastServerUser();
    if (!user) {
      return { success: false, message: 'Please sign in to register.' };
    }

    const adminClient = createAdminClient();
    const [{ data: profile }, { data: rawEvent, error: eventErr }, { data: allEventRegs }] =
      await Promise.all([
        adminClient.from('profiles').select('full_name, role').eq('id', user.id).maybeSingle(),
        adminClient.from('events').select('*, organizations(id, name, description)').eq('id', eventId).single(),
        adminClient
          .from('registrations')
          .select('*')
          .eq('event_id', eventId),
      ]);

    if (profile?.role === 'club' || profile?.role === 'admin') {
      return {
        success: false,
        message: 'Club organizers and administrators cannot claim attendee passes.',
      };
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
      return { success: false, message: 'This is a free event. No UPI payment needed.' };
    }

    const existingReg = allEventRegs?.find((r) => r.user_id === user.id);
    if (existingReg) {
      const eff = getEffectiveRegistrationStatus(existingReg);
      const pDetails = getRegistrationPaymentDetails(existingReg, rawEvent);
      if (eff === 'registered' && pDetails.payment_status === 'paid') {
        return {
          success: false,
          message: 'You already have an active confirmed registration pass for this event.',
        };
      }
    }

    const confirmedCount = (allEventRegs || []).filter(
      (r) => getEffectiveRegistrationStatus(r) === 'registered'
    ).length;

    if (confirmedCount >= rawEvent.capacity) {
      return {
        success: false,
        message: 'Event capacity is full.',
      };
    }

    const org = (rawEvent as any).organizations;
    const clubUpi = await resolveClubReceivingUpi(adminClient, rawEvent.organization_id, org);

    if (!clubUpi?.upi_id || !isValidUpiId(clubUpi.upi_id)) {
      return {
        success: false,
        message: `${org?.name || 'The host club'} has not configured a receiving UPI ID yet. Please ask the club organizer to add their UPI ID under Club Payments.`,
      };
    }

    const payeeName = clubUpi.account_holder_name || org?.name || 'Campus Club';
    const refId = `CC${Date.now().toString().slice(-8)}`;
    const upiUri = buildUpiPaymentUri({
      upiId: clubUpi.upi_id,
      payeeName,
      amount: eventOps.price,
      transactionNote: `${rawEvent.title} Registration`,
      transactionRef: refId,
    });

    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 260,
      margin: 1,
      color: { dark: '#191B20', light: '#FFFFFF' },
    });

    return {
      success: true,
      upiId: clubUpi.upi_id,
      payeeName,
      bankName: clubUpi.bank_name || null,
      amountInINR: eventOps.price,
      upiUri,
      qrDataUrl,
      eventTitle: rawEvent.title,
      organizationName: org?.name || 'Campus Club',
    };
  } catch (err: any) {
    console.error('Error in getDirectUpiCheckoutInfoAction:', err);
    return {
      success: false,
      message: err?.message || 'Could not load club UPI payment details.',
    };
  }
}

/**
 * Student submits their UTR / UPI Transaction Reference after paying directly to the club's UPI ID.
 * Creates or updates a pending_verification registration until the club operator confirms receipt.
 */
export async function submitDirectUpiPaymentAction({
  eventId,
  utrNumber,
  participantUpi,
  customResponses = {},
}: {
  eventId: string;
  utrNumber: string;
  participantUpi?: string;
  customResponses?: Record<string, any>;
}): Promise<{ success: boolean; message: string; registrationId?: string }> {
  try {
    const user = await getFastServerUser();
    if (!user) {
      return { success: false, message: 'Authentication required to submit payment.' };
    }

    const cleanUtr = utrNumber?.trim().toUpperCase();
    if (!cleanUtr || !/^[A-Z0-9-]{8,40}$/.test(cleanUtr)) {
      return {
        success: false,
        message: 'Please enter a valid 12-digit UPI UTR / Transaction Reference ID (8–40 letters/digits).',
      };
    }

    const cleanSenderUpi = participantUpi?.trim() || null;
    if (cleanSenderUpi && !isValidUpiId(cleanSenderUpi)) {
      return {
        success: false,
        message: 'Invalid payer UPI ID format (expected e.g. yourname@okicici).',
      };
    }

    const adminClient = createAdminClient();
    const [{ data: profile }, { data: rawEvent, error: eventErr }, regsRes, caps] =
      await Promise.all([
        adminClient.from('profiles').select('full_name, role').eq('id', user.id).maybeSingle(),
        adminClient.from('events').select('*, organizations(id, name, description)').eq('id', eventId).single(),
        adminClient
          .from('registrations')
          .select('*')
          .eq('event_id', eventId),
        getSchemaCapabilities(adminClient),
      ]);

    const allEventRegs = regsRes.data || [];

    if (profile?.role === 'club' || profile?.role === 'admin') {
      return { success: false, message: 'Club and admin accounts cannot register as attendees.' };
    }

    // Ensure FK target exists in public.profiles for older/OAuth accounts
    if (!profile) {
      await adminClient.from('profiles').upsert(
        {
          id: user.id,
          email: user.email || `${user.id}@campusconnect.local`,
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
      return { success: false, message: 'Event not found.' };
    }

    if (rawEvent.status !== 'published') {
      return { success: false, message: 'Event is not open for registration.' };
    }

    const regWindow = getRegistrationWindowState(rawEvent);
    if (regWindow.isClosed) {
      return { success: false, message: regWindow.reason || 'Registration deadline has passed.' };
    }

    const eventOps = parseEventOperations(rawEvent);
    if (!eventOps.is_paid || eventOps.price <= 0) {
      return { success: false, message: 'This event does not require paid verification.' };
    }

    const clubUpi = await resolveClubReceivingUpi(
      adminClient,
      rawEvent.organization_id,
      (rawEvent as any).organizations
    );
    if (!clubUpi?.upi_id) {
      return {
        success: false,
        message: 'Club has not configured a receiving UPI ID yet.',
      };
    }

    const existingRegFromList = allEventRegs.find((r) => r.user_id === user.id);
    const existingReg =
      existingRegFromList ||
      (
        await adminClient
          .from('registrations')
          .select('*')
          .eq('event_id', eventId)
          .eq('user_id', user.id)
          .maybeSingle()
      ).data;

    if (existingReg) {
      const eff = getEffectiveRegistrationStatus(existingReg);
      const pDetails = getRegistrationPaymentDetails(existingReg, rawEvent);
      if (eff === 'registered' && pDetails.payment_status === 'paid') {
        return {
          success: false,
          message: 'Your registration for this event is already confirmed.',
        };
      }
    }

    // Check duplicate UTR across registrations for this event
    const duplicateSameEvent = allEventRegs.find((r) => {
      if (r.user_id === user.id) return false;
      const d = getRegistrationPaymentDetails(r, rawEvent);
      return (
        d.payment_id?.toUpperCase() === cleanUtr ||
        d.utr_number?.toUpperCase() === cleanUtr
      );
    });
    if (duplicateSameEvent) {
      return {
        success: false,
        message: 'This UTR / Transaction Reference ID has already been submitted by another attendee.',
      };
    }

    const confirmedCount = allEventRegs.filter(
      (r) => getEffectiveRegistrationStatus(r) === 'registered'
    ).length;
    if (confirmedCount >= rawEvent.capacity) {
      return { success: false, message: 'Event capacity is full.' };
    }

    const nowIso = new Date().toISOString();
    const pendingOrderId = `upi_${Date.now()}_${user.id.substring(0, 6)}`;
    const nonce = Math.random().toString(36).substring(2, 6);
    const tokenSeed = `upi_${eventId.substring(0, 6)}_${user.id.substring(0, 6)}_${nonce}`;
    const pendingTokenHash = createPendingUpiPaymentTokenHash(tokenSeed, {
      amount: eventOps.price,
      utrNumber: cleanUtr,
      participantUpi: cleanSenderUpi,
      submittedAt: nowIso,
    });

    const customWithPayment = {
      ...customResponses,
      _payment: {
        payment_status: 'pending_verification',
        payment_method: 'upi_direct',
        amount_paid: eventOps.price,
        currency: 'INR',
        order_id: pendingOrderId,
        payment_id: cleanUtr,
        upi_ref: cleanUtr,
        participant_upi: cleanSenderUpi,
        club_upi_id: clubUpi.upi_id,
        submitted_at: nowIso,
      },
    };

    const minimalBase = {
      status: 'cancelled', // Pending club verification of UTR
      ticket_token_hash: pendingTokenHash,
      registered_at: nowIso,
    };
    const withCustomBase = caps.hasCustomResponses
      ? { ...minimalBase, custom_responses: customWithPayment }
      : minimalBase;
    const withPaymentCols = {
      ...withCustomBase,
      payment_status: 'pending_verification',
      amount_paid: eventOps.price,
      currency: 'INR',
      order_id: pendingOrderId,
      payment_id: cleanUtr,
    };

    const updateExistingRegistration = async (targetId: string) => {
      const attempts = [
        { ...withPaymentCols, cancelled_at: null },
        { ...withCustomBase, cancelled_at: null },
        { ...minimalBase, cancelled_at: null },
      ];
      let errOut: any = null;
      for (const payload of attempts) {
        const { data, error } = await adminClient
          .from('registrations')
          .update(payload as any)
          .eq('id', targetId)
          .select('id')
          .single();
        if (!error && data?.id) {
          return { id: data.id, error: null };
        }
        errOut = error;
      }
      return { id: '', error: errOut };
    };

    let registrationId = '';
    let lastDbError: any = null;

    if (existingReg) {
      const updRes = await updateExistingRegistration(existingReg.id);
      registrationId = updRes.id;
      lastDbError = updRes.error;
    } else {
      const insertAttempts = [
        { event_id: eventId, user_id: user.id, ...withPaymentCols },
        { event_id: eventId, user_id: user.id, ...withCustomBase },
        { event_id: eventId, user_id: user.id, ...minimalBase },
      ];

      for (const payload of insertAttempts) {
        const { data, error } = await adminClient
          .from('registrations')
          .insert(payload as any)
          .select('id')
          .single();

        if (!error && data?.id) {
          registrationId = data.id;
          lastDbError = null;
          break;
        }

        lastDbError = error;

        // If row already existed due to race or partial select, update that existing row cleanly
        if (error?.code === '23505') {
          const { data: raceRow } = await adminClient
            .from('registrations')
            .select('id')
            .eq('event_id', eventId)
            .eq('user_id', user.id)
            .maybeSingle();
          if (raceRow?.id) {
            const updRes = await updateExistingRegistration(raceRow.id);
            registrationId = updRes.id;
            lastDbError = updRes.error;
            if (registrationId) break;
          }
        }
      }
    }

    if (!registrationId) {
      console.error('submitDirectUpiPaymentAction DB failure:', lastDbError);
      return {
        success: false,
        message: lastDbError?.message
          ? `Failed to save your UPI submission: ${lastDbError.message}`
          : 'Failed to save your UPI submission. Please try again.',
      };
    }

    revalidateAllEventPaths(eventId);

    return {
      success: true,
      registrationId,
      message: 'UPI transaction reference submitted! Your QR pass will activate once the club verifies receipt.',
    };
  } catch (err: any) {
    console.error('Error in submitDirectUpiPaymentAction:', err);
    return {
      success: false,
      message: err?.message || 'Failed to submit UPI payment reference.',
    };
  }
}

/**
 * Club Operator verifies a pending Direct-to-Club UPI payment and issues the confirmed QR pass.
 * Administrators are strictly blocked from accessing or verifying club payments.
 */
export async function verifyDirectUpiPaymentAction({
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
    const [{ data: profile }, { data: reg, error: regErr }, caps] = await Promise.all([
      adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      adminClient
        .from('registrations')
        .select('*, events(*, organizations(name))')
        .eq('id', registrationId)
        .single(),
      getSchemaCapabilities(adminClient),
    ]);

    if (profile?.role === 'admin') {
      return {
        success: false,
        message: 'Access Denied: Administrators cannot verify club payments.',
      };
    }

    if (regErr || !reg || !reg.events) {
      return { success: false, message: 'Registration record not found.' };
    }

    const event = reg.events as any;
    const { data: membership } = await adminClient
      .from('organization_members')
      .select('role, status')
      .eq('organization_id', event.organization_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if ((!membership || membership.status === 'suspended') && event.created_by !== user.id) {
      return { success: false, message: 'Unauthorized: Only designated club organizers can verify payments.' };
    }

    const { data: allRegs } = await adminClient
      .from('registrations')
      .select('id, status, ticket_token_hash')
      .eq('event_id', event.id);

    const confirmedCount = (allRegs || []).filter(
      (r) => r.id !== reg.id && getEffectiveRegistrationStatus(r) === 'registered'
    ).length;

    if (confirmedCount >= event.capacity) {
      return {
        success: false,
        message: 'Cannot approve payment: event capacity is already full.',
      };
    }

    const pDetails = getRegistrationPaymentDetails(reg, event);
    const eventOps = parseEventOperations(event);
    const amountPaid = pDetails.amount_paid > 0 ? pDetails.amount_paid : eventOps.price || 0;
    const utr = pDetails.utr_number || pDetails.payment_id || `UPI_${reg.id.substring(0, 8)}`;
    const nowIso = new Date().toISOString();

    const rawToken = generateTicketToken();
    const tokenHashSeed = hashTicketToken(rawToken);
    const verifiedHash = createVerifiedUpiPaymentTokenHash(tokenHashSeed, {
      amount: amountPaid,
      utrNumber: utr,
      proofUrl: pDetails.proof_url || null,
      verifiedAt: nowIso,
      verifiedBy: user.id,
    });

    const existingCustom =
      reg.custom_responses && typeof reg.custom_responses === 'object' && !Array.isArray(reg.custom_responses)
        ? (reg.custom_responses as Record<string, any>)
        : {};

    const updatedCustom = {
      ...existingCustom,
      _payment: {
        ...(existingCustom._payment || {}),
        payment_status: 'paid',
        payment_method: 'upi_direct',
        amount_paid: amountPaid,
        currency: 'INR',
        payment_id: utr,
        upi_ref: utr,
        paid_at: nowIso,
        verified_at: nowIso,
        verified_by: user.id,
      },
    };

    const minimalUpdate = {
      status: 'registered',
      ticket_token_hash: verifiedHash,
      registered_at: nowIso,
      cancelled_at: null,
    };
    const baseUpdate: Record<string, any> = caps.hasCustomResponses
      ? { ...minimalUpdate, custom_responses: updatedCustom }
      : minimalUpdate;

    const { error: fullUpdErr } = await adminClient
      .from('registrations')
      .update({
        ...baseUpdate,
        payment_status: 'paid',
        amount_paid: amountPaid,
        currency: 'INR',
        payment_id: utr,
        paid_at: nowIso,
      } as any)
      .eq('id', reg.id);

    if (fullUpdErr) {
      const { error: fbErr } = await adminClient
        .from('registrations')
        .update(baseUpdate as any)
        .eq('id', reg.id);
      if (fbErr) {
        const { error: minErr } = await adminClient
          .from('registrations')
          .update(minimalUpdate as any)
          .eq('id', reg.id);
        if (minErr) {
          return { success: false, message: minErr.message || 'Failed to verify payment.' };
        }
      }
    }

    // Dispatch ticket confirmation email
    try {
      const [{ data: studentProfile }, authUserRes] = await Promise.all([
        adminClient.from('profiles').select('full_name').eq('id', reg.user_id).maybeSingle(),
        adminClient.auth.admin.getUserById(reg.user_id),
      ]);
      const studentEmail = authUserRes.data?.user?.email;
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      if (studentEmail) {
        await sendRegistrationConfirmationEmail({
          to: studentEmail,
          studentName: studentProfile?.full_name || 'Participant',
          eventTitle: event.title,
          organizationName: event.organizations?.name || 'Campus Club',
          startsAt: formatDate(event.starts_at),
          venue: event.venue,
          ticketUrl: `${siteUrl}/tickets/${reg.id}`,
          isWaitlisted: false,
        });
      }
    } catch (e) {
      console.warn('Could not send confirmation email after UPI verification:', e);
    }

    revalidateAllEventPaths(event.id);
    revalidatePath(`/tickets/${reg.id}`);

    return {
      success: true,
      message: `UPI payment (UTR: ${utr}) verified! Attendee QR pass is now active.`,
    };
  } catch (err: any) {
    console.error('Error in verifyDirectUpiPaymentAction:', err);
    return { success: false, message: err?.message || 'Failed to verify UPI payment.' };
  }
}

/**
 * Club Operator rejects an invalid/unmatched Direct-to-Club UPI submission.
 */
export async function rejectDirectUpiPaymentAction({
  registrationId,
  reason = 'Payment not found in club UPI bank statement.',
}: {
  registrationId: string;
  reason?: string;
}): Promise<{ success: boolean; message: string }> {
  try {
    const user = await getFastServerUser();
    if (!user) {
      return { success: false, message: 'Authentication required.' };
    }

    const adminClient = createAdminClient();
    const [{ data: profile }, { data: reg, error: regErr }, caps] = await Promise.all([
      adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      adminClient
        .from('registrations')
        .select('*, events(*)')
        .eq('id', registrationId)
        .single(),
      getSchemaCapabilities(adminClient),
    ]);

    if (profile?.role === 'admin') {
      return {
        success: false,
        message: 'Access Denied: Administrators cannot manage club payments.',
      };
    }

    if (regErr || !reg || !reg.events) {
      return { success: false, message: 'Registration record not found.' };
    }

    const event = reg.events as any;
    const { data: membership } = await adminClient
      .from('organization_members')
      .select('role, status')
      .eq('organization_id', event.organization_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if ((!membership || membership.status === 'suspended') && event.created_by !== user.id) {
      return { success: false, message: 'Unauthorized: Only designated club organizers can reject payments.' };
    }

    const pDetails = getRegistrationPaymentDetails(reg, event);
    const eventOps = parseEventOperations(event);
    const amountPaid = pDetails.amount_paid > 0 ? pDetails.amount_paid : eventOps.price || 0;
    const utr = pDetails.utr_number || pDetails.payment_id || null;
    const nowIso = new Date().toISOString();

    const rejectedHash = createRejectedUpiPaymentTokenHash(`rej_${reg.id}`, {
      amount: amountPaid,
      utrNumber: utr,
      reason,
      rejectedAt: nowIso,
    });

    const existingCustom =
      reg.custom_responses && typeof reg.custom_responses === 'object' && !Array.isArray(reg.custom_responses)
        ? (reg.custom_responses as Record<string, any>)
        : {};

    const updatedCustom = {
      ...existingCustom,
      _payment: {
        ...(existingCustom._payment || {}),
        payment_status: 'rejected',
        payment_method: 'upi_direct',
        rejection_reason: reason,
      },
    };

    const minimalUpdate = {
      status: 'cancelled',
      ticket_token_hash: rejectedHash,
      cancelled_at: nowIso,
    };
    const baseUpdate: Record<string, any> = caps.hasCustomResponses
      ? { ...minimalUpdate, custom_responses: updatedCustom }
      : minimalUpdate;

    const { error: fullUpdErr } = await adminClient
      .from('registrations')
      .update({
        ...baseUpdate,
        payment_status: 'rejected',
      } as any)
      .eq('id', reg.id);

    if (fullUpdErr) {
      const { error: fbErr } = await adminClient
        .from('registrations')
        .update(baseUpdate as any)
        .eq('id', reg.id);
      if (fbErr) {
        const { error: minErr } = await adminClient
          .from('registrations')
          .update(minimalUpdate as any)
          .eq('id', reg.id);
        if (minErr) {
          return { success: false, message: minErr.message || 'Failed to reject payment.' };
        }
      }
    }

    revalidateAllEventPaths(event.id);
    revalidatePath(`/tickets/${reg.id}`);

    return {
      success: true,
      message: 'UPI submission marked as rejected. Attendee can re-submit a valid transaction reference.',
    };
  } catch (err: any) {
    console.error('Error in rejectDirectUpiPaymentAction:', err);
    return { success: false, message: err?.message || 'Failed to reject UPI submission.' };
  }
}
