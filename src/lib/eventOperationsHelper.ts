import type { CustomQuestion } from '@/types/database';
import { RefundPolicy, DEFAULT_REFUND_POLICY } from '@/lib/refundPolicyHelper';

export interface ParsedEventOperations {
  custom_questions: CustomQuestion[];
  waitlist_enabled: boolean;
  is_paid: boolean;
  price: number;
  refund_policy: RefundPolicy;
  clean_description: string;
}

/**
 * Extracts event custom questions, waitlist settings, pricing, and refund policy.
 * Checks native table columns first; if not yet present (before migrations run),
 * extracts metadata embedded in event description for instant, reliable persistence.
 */
export function parseEventOperations(event: any): ParsedEventOperations {
  if (!event) {
    return {
      custom_questions: [],
      waitlist_enabled: true,
      is_paid: false,
      price: 0,
      refund_policy: DEFAULT_REFUND_POLICY,
      clean_description: '',
    };
  }

  let questions: CustomQuestion[] = [];
  let waitlistEnabled = event.waitlist_enabled !== undefined ? Boolean(event.waitlist_enabled) : true;
  let isPaid = Boolean(event.is_paid);
  let price = Number(event.price) || 0;
  let refundPolicy: RefundPolicy = event.refund_policy_type
    ? {
        type: event.refund_policy_type,
        refund_percentage: Number(event.refund_percentage) ?? 100,
        cancellation_deadline_hours: Number(event.cancellation_deadline_hours) ?? 24,
        time_based_rules: event.refund_policy_rules || DEFAULT_REFUND_POLICY.time_based_rules,
        description: event.refund_policy_description || '',
      }
    : DEFAULT_REFUND_POLICY;

  if (Array.isArray(event.custom_questions) && event.custom_questions.length > 0) {
    questions = event.custom_questions;
  }

  const rawDesc = event.description || '';
  let cleanDesc = rawDesc;

  if (rawDesc.includes('<!--cc_event_meta:')) {
    try {
      const match = rawDesc.match(/<!--cc_event_meta:([\s\S]*?)-->/);
      if (match && match[1]) {
        const meta = JSON.parse(match[1]);
        if (questions.length === 0 && Array.isArray(meta.custom_questions)) {
          questions = meta.custom_questions;
        }
        if (meta.waitlist_enabled !== undefined) {
          waitlistEnabled = Boolean(meta.waitlist_enabled);
        }
        if (meta.is_paid !== undefined) {
          isPaid = Boolean(event.is_paid || meta.is_paid);
        }
        if (meta.price !== undefined) {
          price = Number(event.price) || Number(meta.price) || 0;
        }
        if (meta.refund_policy) {
          refundPolicy = meta.refund_policy;
        }
      }
      cleanDesc = rawDesc.replace(/<!--cc_event_meta:[\s\S]*?-->\s*/, '').trim();
    } catch {
      cleanDesc = rawDesc;
    }
  }

  return {
    custom_questions: questions,
    waitlist_enabled: waitlistEnabled,
    is_paid: isPaid,
    price: price,
    refund_policy: refundPolicy,
    clean_description: cleanDesc,
  };
}

/**
 * Serializes fallback event questions, waitlist, pricing, and refund policy metadata into event description
 * to ensure custom questions, pricing, and refund policies persist even if columns are not yet migrated in database.
 */
export function serializeEventDescription(
  visibleText: string,
  meta: {
    custom_questions?: CustomQuestion[];
    waitlist_enabled?: boolean;
    is_paid?: boolean;
    price?: number;
    refund_policy?: RefundPolicy;
  }
): string {
  const metaString = JSON.stringify({
    custom_questions: meta.custom_questions || [],
    waitlist_enabled: meta.waitlist_enabled !== undefined ? meta.waitlist_enabled : true,
    is_paid: meta.is_paid !== undefined ? Boolean(meta.is_paid) : false,
    price: meta.price !== undefined ? Number(meta.price) || 0 : 0,
    refund_policy: meta.refund_policy || DEFAULT_REFUND_POLICY,
  });

  const baseText = visibleText.replace(/<!--cc_event_meta:[\s\S]*?-->\s*/, '').trim();
  return `<!--cc_event_meta:${metaString}-->\n${baseText}`;
}

/**
 * Extracts custom responses from registration row, checking native column or fallback.
 */
export function parseCustomResponses(reg: any): Record<string, any> {
  if (!reg) return {};
  if (reg.custom_responses && typeof reg.custom_responses === 'object') {
    return reg.custom_responses;
  }
  return {};
}

/**
 * Computes queue position (1-indexed) for a waitlisted user within an event's registrations.
 */
export function getWaitlistQueuePosition(registrations: any[], registrationId: string): number {
  if (!registrations || registrations.length === 0) return 1;

  const waitlisted = registrations
    .filter((r) => getEffectiveRegistrationStatus(r) === 'waitlisted')
    .sort((a, b) => {
      const timeA = new Date(a.registered_at || a.created_at || 0).getTime();
      const timeB = new Date(b.registered_at || b.created_at || 0).getTime();
      return timeA - timeB;
    });

  const index = waitlisted.findIndex((r) => r.id === registrationId);
  return index !== -1 ? index + 1 : 1;
}

/**
 * Determines whether an event has concluded / completed.
 * An event is completed if its status is 'completed' or if its end time (ends_at) has passed.
 */
export function isEventCompleted(event: any): boolean {
  if (!event) return false;
  if (event.status === 'completed') return true;
  if (event.ends_at) {
    const endTime = new Date(event.ends_at).getTime();
    if (!isNaN(endTime) && endTime < Date.now()) {
      return true;
    }
  }
  if (!event.ends_at && event.starts_at) {
    const startTime = new Date(event.starts_at).getTime();
    if (!isNaN(startTime) && startTime < Date.now()) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves effective status ('registered', 'waitlisted', 'cancelled').
 * Supports native 'waitlisted' status as well as fallback waitlist token hash markers.
 */
export function getEffectiveRegistrationStatus(reg: any): 'registered' | 'waitlisted' | 'cancelled' {
  if (!reg) return 'cancelled';
  if (reg.status === 'waitlisted') return 'waitlisted';
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    reg.ticket_token_hash.startsWith('cc_wl_')
  ) {
    return 'waitlisted';
  }
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    (reg.ticket_token_hash.startsWith('cc_paid_') || reg.ticket_token_hash.startsWith('cc_upi_paid_'))
  ) {
    return 'registered';
  }
  if (reg.status === 'registered') return 'registered';
  return 'cancelled';
}

/**
 * Extracts custom responses, checking native custom_responses column first,
 * then decoding fallback metadata encoded in token hash if column is not yet present.
 */
export function parseFullRegistrationResponses(reg: any): Record<string, any> {
  if (!reg) return {};
  if (reg.custom_responses && typeof reg.custom_responses === 'object' && Object.keys(reg.custom_responses).length > 0) {
    return reg.custom_responses;
  }
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    (reg.ticket_token_hash.startsWith('cc_wl_') || reg.ticket_token_hash.startsWith('cc_paid_'))
  ) {
    try {
      const parts = reg.ticket_token_hash.split('_');
      if (parts.length >= 4) {
        const b64 = parts[parts.length - 1];
        const json = Buffer.from(b64, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        if (parsed.r && typeof parsed.r === 'object') return parsed.r;
      }
    } catch {}
  }
  return {};
}

/**
 * Creates fallback waitlist token hash encoding custom form responses
 */
export function createWaitlistTokenHash(tokenHash: string, customResponses?: Record<string, any>): string {
  const meta = JSON.stringify({ r: customResponses || {} });
  const b64 = Buffer.from(meta).toString('base64');
  return `cc_wl_${tokenHash.substring(0, 32)}_${b64}`;
}

/**
 * Creates fallback paid payment token hash encoding payment details
 * for resilient persistence even when migration 005 columns are not yet active in Postgres.
 */
export function createPaidPaymentTokenHash(
  tokenHash: string,
  details: {
    amount: number;
    orderId: string;
    paymentId: string;
    paidAt: string;
    customResponses?: Record<string, any>;
  }
): string {
  const meta = JSON.stringify({
    a: details.amount,
    o: details.orderId,
    p: details.paymentId,
    t: details.paidAt,
    ...(details.customResponses && Object.keys(details.customResponses).length > 0
      ? { r: details.customResponses }
      : {}),
  });
  const b64 = Buffer.from(meta).toString('base64');
  return `cc_paid_${tokenHash.substring(0, 24)}_${b64}`;
}

export function createPendingUpiPaymentTokenHash(
  tokenSeedOrDetails:
    | string
    | {
        amount?: number;
        utr?: string;
        utrNumber?: string;
        proofUrl?: string | null;
        participantUpi?: string | null;
        submittedAt?: string;
      },
  detailsOpt?: {
    amount?: number;
    utr?: string;
    utrNumber?: string;
    proofUrl?: string | null;
    participantUpi?: string | null;
    submittedAt?: string;
  }
): string {
  const tokenSeed = typeof tokenSeedOrDetails === 'string' ? tokenSeedOrDetails : 'token';
  const details = typeof tokenSeedOrDetails === 'object' ? tokenSeedOrDetails : (detailsOpt || {});
  const utr = details.utr || details.utrNumber || '';
  const meta = JSON.stringify({
    a: details.amount || 0,
    u: utr,
    pr: details.proofUrl || null,
    pu: details.participantUpi || null,
    t: details.submittedAt || new Date().toISOString(),
  });
  const b64 = Buffer.from(meta).toString('base64');
  return `cc_upi_pending_${tokenSeed.substring(0, 20)}_${b64}`;
}

export function createVerifiedUpiPaymentTokenHash(
  tokenSeedOrDetails:
    | string
    | {
        amount?: number;
        utr?: string;
        utrNumber?: string;
        proofUrl?: string | null;
        verifiedAt?: string;
        verifiedBy?: string | null;
      },
  detailsOpt?: {
    amount?: number;
    utr?: string;
    utrNumber?: string;
    proofUrl?: string | null;
    verifiedAt?: string;
    verifiedBy?: string | null;
  }
): string {
  const tokenSeed = typeof tokenSeedOrDetails === 'string' ? tokenSeedOrDetails : 'token';
  const details = typeof tokenSeedOrDetails === 'object' ? tokenSeedOrDetails : (detailsOpt || {});
  const utr = details.utr || details.utrNumber || '';
  const meta = JSON.stringify({
    a: details.amount || 0,
    u: utr,
    pr: details.proofUrl || null,
    t: details.verifiedAt || new Date().toISOString(),
    by: details.verifiedBy || null,
  });
  const b64 = Buffer.from(meta).toString('base64');
  return `cc_upi_paid_${tokenSeed.substring(0, 20)}_${b64}`;
}

export function createRejectedUpiPaymentTokenHash(
  tokenSeedOrDetails:
    | string
    | {
        amount?: number;
        utr?: string | null;
        utrNumber?: string | null;
        reason?: string | null;
        rejectedAt?: string;
      },
  detailsOpt?: {
    amount?: number;
    utr?: string | null;
    utrNumber?: string | null;
    reason?: string | null;
    rejectedAt?: string;
  }
): string {
  const tokenSeed = typeof tokenSeedOrDetails === 'string' ? tokenSeedOrDetails : 'token';
  const details = typeof tokenSeedOrDetails === 'object' ? tokenSeedOrDetails : (detailsOpt || {});
  const utr = details.utr || details.utrNumber || null;
  const meta = JSON.stringify({
    a: details.amount || 0,
    u: utr,
    r: details.reason || 'Verification rejected by organizer',
    t: details.rejectedAt || new Date().toISOString(),
  });
  const b64 = Buffer.from(meta).toString('base64');
  return `cc_upi_rejected_${tokenSeed.substring(0, 20)}_${b64}`;
}

export interface RegistrationPaymentDetails {
  payment_status: 'free' | 'pending' | 'pending_verification' | 'paid' | 'rejected' | 'failed' | 'refunded';
  amount_paid: number;
  currency: string;
  order_id: string | null;
  payment_id: string | null; // UTR or transaction ID
  paid_at: string | null;
  payment_method?: 'upi_direct' | 'razorpay' | 'free';
  upi_ref?: string | null;
  utr_number?: string | null;
  proof_url?: string | null;
  payment_proof_url?: string | null;
  participant_upi?: string | null;
  rejection_reason?: string | null;
  verification_notes?: string | null;
  submitted_at?: string | null;
  verified_at?: string | null;
}

/**
 * Extracts payment details from registration row, checking native columns first,
 * then custom_responses._payment metadata, then encoded ticket token hash fallback,
 * and finally defaulting to event pricing context for confirmed seats.
 */
export function getRegistrationPaymentDetails(reg: any, eventContext?: any): RegistrationPaymentDetails {
  if (!reg) {
    return {
      payment_status: 'free',
      amount_paid: 0,
      currency: 'INR',
      order_id: null,
      payment_id: null,
      paid_at: null,
    };
  }

  // 1. Direct UPI Pending Verification token hash
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    reg.ticket_token_hash.startsWith('cc_upi_pending_')
  ) {
    try {
      const parts = reg.ticket_token_hash.split('_');
      if (parts.length >= 4) {
        const b64 = parts[parts.length - 1];
        const json = Buffer.from(b64, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        return {
          payment_status: 'pending_verification',
          amount_paid: Number(parsed.a) || 0,
          currency: 'INR',
          order_id: null,
          payment_id: parsed.u || reg.payment_id || null,
          paid_at: null,
          payment_method: 'upi_direct',
          upi_ref: parsed.u || reg.payment_id || null,
          utr_number: parsed.u || reg.payment_id || null,
          proof_url: parsed.pr || null,
          payment_proof_url: parsed.pr || null,
          participant_upi: parsed.pu || null,
        };
      }
    } catch {}
  }

  // 2. Direct UPI Verified Paid token hash
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    reg.ticket_token_hash.startsWith('cc_upi_paid_')
  ) {
    try {
      const parts = reg.ticket_token_hash.split('_');
      if (parts.length >= 4) {
        const b64 = parts[parts.length - 1];
        const json = Buffer.from(b64, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        return {
          payment_status: 'paid',
          amount_paid: Number(parsed.a) || 0,
          currency: 'INR',
          order_id: null,
          payment_id: parsed.u || reg.payment_id || null,
          paid_at: parsed.t || reg.paid_at || null,
          payment_method: 'upi_direct',
          upi_ref: parsed.u || reg.payment_id || null,
          utr_number: parsed.u || reg.payment_id || null,
          proof_url: parsed.pr || null,
          payment_proof_url: parsed.pr || null,
        };
      }
    } catch {}
  }

  // 3. Direct UPI Rejected token hash
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    reg.ticket_token_hash.startsWith('cc_upi_rejected_')
  ) {
    try {
      const parts = reg.ticket_token_hash.split('_');
      if (parts.length >= 4) {
        const b64 = parts[parts.length - 1];
        const json = Buffer.from(b64, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        return {
          payment_status: 'rejected',
          amount_paid: Number(parsed.a) || 0,
          currency: 'INR',
          order_id: null,
          payment_id: parsed.u || reg.payment_id || null,
          paid_at: null,
          payment_method: 'upi_direct',
          upi_ref: parsed.u || reg.payment_id || null,
          utr_number: parsed.u || reg.payment_id || null,
          rejection_reason: parsed.r || 'Payment verification rejected',
        };
      }
    } catch {}
  }

  // 4. Standard cc_paid_ token hash
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    reg.ticket_token_hash.startsWith('cc_paid_')
  ) {
    try {
      const parts = reg.ticket_token_hash.split('_');
      if (parts.length >= 4) {
        const b64 = parts[parts.length - 1];
        const json = Buffer.from(b64, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        return {
          payment_status: 'paid',
          amount_paid: Number(parsed.a) || 0,
          currency: 'INR',
          order_id: parsed.o || reg.order_id || null,
          payment_id: parsed.p || reg.payment_id || null,
          paid_at: parsed.t || reg.paid_at || null,
          payment_method: 'razorpay',
        };
      }
    } catch {}
  }

  // 5. Check native columns (if explicitly marked paid, pending_verification, rejected, pending, failed, refunded)
  if (reg.payment_status && reg.payment_status !== 'free') {
    return {
      payment_status: reg.payment_status,
      amount_paid: Number(reg.amount_paid) || 0,
      currency: reg.currency || 'INR',
      order_id: reg.order_id || null,
      payment_id: reg.payment_id || null,
      paid_at: reg.paid_at || null,
      payment_method: reg.order_id?.startsWith('upi_') ? 'upi_direct' : 'razorpay',
      upi_ref: reg.payment_id || null,
    };
  }

  // 6. Check custom_responses._payment metadata
  const customResponses = parseCustomResponses(reg);
  if (customResponses._payment && typeof customResponses._payment === 'object') {
    const p = customResponses._payment;
    return {
      payment_status: p.payment_status || 'free',
      amount_paid: Number(p.amount_paid) || 0,
      currency: p.currency || 'INR',
      order_id: p.order_id || null,
      payment_id: p.payment_id || null,
      paid_at: p.paid_at || null,
      payment_method: p.payment_method || (p.upi_ref ? 'upi_direct' : 'free'),
      upi_ref: p.upi_ref || null,
      payment_proof_url: p.payment_proof_url || null,
      participant_upi: p.participant_upi || null,
      rejection_reason: p.rejection_reason || null,
    };
  }

  // 7. Default to event pricing context if registered for a paid event
  const targetEvent = eventContext || (reg as any).events;
  if (targetEvent) {
    const eventOps = parseEventOperations(targetEvent);
    const isEventPaid = Boolean(targetEvent.is_paid || eventOps.is_paid);
    if (isEventPaid && eventOps.price > 0 && reg.status === 'registered') {
      return {
        payment_status: 'paid',
        amount_paid: Number(reg.amount_paid) > 0 ? Number(reg.amount_paid) : eventOps.price,
        currency: reg.currency || 'INR',
        order_id: reg.order_id || null,
        payment_id: reg.payment_id || null,
        paid_at: reg.paid_at || reg.registered_at || null,
      };
    }
  }

  return {
    payment_status: (reg.payment_status as any) || 'free',
    amount_paid: Number(reg.amount_paid) || 0,
    currency: reg.currency || 'INR',
    order_id: reg.order_id || null,
    payment_id: reg.payment_id || null,
    paid_at: reg.paid_at || null,
  };
}

export interface RegistrationRefundDetails {
  refund_status: 'none' | 'pending' | 'processing' | 'successful' | 'failed' | 'not_eligible';
  refund_amount: number;
  refund_id: string | null;
  refunded_at: string | null;
  cancellation_reason: string | null;
  refund_percentage?: number;
  policy_snapshot?: RefundPolicy | null;
  participant_upi?: string | null;
  refund_proof_url?: string | null;
}

/**
 * Creates fallback cancelled refund token hash encoding refund status and amount
 * for resilient persistence even when migration 006 columns are not yet active in Postgres.
 */
export function createCancelledRefundTokenHash(
  tokenHash: string,
  details: {
    refundStatus: string;
    refundAmount: number;
    refundId?: string | null;
    reason?: string | null;
    cancelledAt?: string;
    participantUpi?: string | null;
    refundProofUrl?: string | null;
  }
): string {
  const meta = JSON.stringify({
    s: details.refundStatus,
    a: details.refundAmount,
    r: details.refundId || null,
    w: details.reason || null,
    c: details.cancelledAt || new Date().toISOString(),
    u: details.participantUpi || null,
    p: details.refundProofUrl || null,
  });
  const b64 = Buffer.from(meta).toString('base64');
  return `cc_rf_${tokenHash.substring(0, 20)}_${b64}`;
}

/**
 * Extracts refund details from registration row, checking native columns first,
 * then custom_responses._refund metadata, then encoded ticket token hash fallback.
 */
export function getRegistrationRefundDetails(reg: any, eventContext?: any): RegistrationRefundDetails {
  if (!reg) {
    return {
      refund_status: 'none',
      refund_amount: 0,
      refund_id: null,
      refunded_at: null,
      cancellation_reason: null,
      refund_percentage: 0,
      policy_snapshot: null,
    };
  }

  // 1. Check native columns
  if (reg.refund_status && reg.refund_status !== 'none') {
    const customResponses = parseCustomResponses(reg);
    const rfMeta = customResponses._refund || {};
    return {
      refund_status: reg.refund_status,
      refund_amount: Number(reg.refund_amount) || 0,
      refund_id: reg.refund_id || null,
      refunded_at: reg.refunded_at || reg.cancelled_at || null,
      cancellation_reason: reg.cancellation_reason || null,
      policy_snapshot: reg.refund_policy_snapshot || null,
      participant_upi: rfMeta.participant_upi || null,
      refund_proof_url: rfMeta.refund_proof_url || null,
    };
  }

  // 2. Check custom_responses._refund
  const customResponses = parseCustomResponses(reg);
  if (customResponses._refund && typeof customResponses._refund === 'object') {
    const rf = customResponses._refund;
    return {
      refund_status: rf.refund_status || 'none',
      refund_amount: Number(rf.refund_amount) || 0,
      refund_id: rf.refund_id || null,
      refunded_at: rf.refunded_at || null,
      cancellation_reason: rf.cancellation_reason || null,
      policy_snapshot: rf.policy_snapshot || null,
      participant_upi: rf.participant_upi || null,
      refund_proof_url: rf.refund_proof_url || null,
    };
  }

  // 3. Check fallback token hash (cc_rf_...)
  if (
    reg.ticket_token_hash &&
    typeof reg.ticket_token_hash === 'string' &&
    reg.ticket_token_hash.startsWith('cc_rf_')
  ) {
    try {
      const parts = reg.ticket_token_hash.split('_');
      if (parts.length >= 4) {
        const b64 = parts[parts.length - 1];
        const json = Buffer.from(b64, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        return {
          refund_status: parsed.s || 'successful',
          refund_amount: Number(parsed.a) || 0,
          refund_id: parsed.r || null,
          refunded_at: parsed.c || null,
          cancellation_reason: parsed.w || null,
          policy_snapshot: null,
          participant_upi: parsed.u || null,
          refund_proof_url: parsed.p || null,
        };
      }
    } catch {}
  }

  return {
    refund_status: 'none',
    refund_amount: 0,
    refund_id: null,
    refunded_at: null,
    cancellation_reason: null,
    refund_percentage: 0,
    policy_snapshot: null,
  };
}

export interface RegistrationWindowState {
  isClosed: boolean;
  isEventEnded: boolean;
  reason: string | null;
}

/**
 * Determines whether event registration is closed.
 * When a registration_deadline is configured, registration strictly closes at
 * registration_deadline (independent of event start/end time).
 * When no registration_deadline is set, it falls back to event starts_at.
 */
export function getRegistrationWindowState(
  event: {
    registration_deadline?: string | null;
    starts_at: string;
    ends_at?: string | null;
  },
  nowMs: number = Date.now()
): RegistrationWindowState {
  const isEventEnded = event.ends_at
    ? new Date(event.ends_at).getTime() < nowMs
    : false;

  if (event.registration_deadline) {
    const deadlinePassed = new Date(event.registration_deadline).getTime() < nowMs;
    return {
      isClosed: deadlinePassed,
      isEventEnded,
      reason: deadlinePassed ? 'Registration deadline has passed.' : null,
    };
  }

  const eventStarted = new Date(event.starts_at).getTime() < nowMs;
  return {
    isClosed: eventStarted,
    isEventEnded,
    reason: eventStarted ? 'Event has already started.' : null,
  };
}
