import crypto from 'crypto';

export interface RazorpayOrderOptions {
  amount: number; // in INR
  currency?: string;
  receipt?: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrder {
  id: string;
  entity: string;
  amount: number; // in paise
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string | null;
  status: 'created' | 'attempted' | 'paid';
  attempts: number;
  notes: Record<string, any>;
  created_at: number;
}

export interface RazorpayPaymentDetails {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  order_id: string;
  method?: string;
  email?: string;
  contact?: string;
  error_code?: string | null;
  error_description?: string | null;
  created_at: number;
}

/**
 * Returns Razorpay credentials from environment variables.
 * Falls back to NEXT_PUBLIC_RAZORPAY_KEY_ID if RAZORPAY_KEY_ID is not directly provided.
 */
export function getRazorpayCredentials() {
  const keyId =
    process.env.RAZORPAY_KEY_ID ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    'rzp_test_campusconnect';

  const keySecret =
    process.env.RAZORPAY_KEY_SECRET ||
    'campusconnect_test_secret';

  return { keyId, keySecret };
}

/**
 * Checks if production/live or user-provided Razorpay credentials are set.
 */
export function isRazorpayConfigured(): boolean {
  const { keyId, keySecret } = getRazorpayCredentials();
  return Boolean(
    keyId &&
    keySecret &&
    keyId !== 'rzp_test_campusconnect' &&
    keySecret !== 'campusconnect_test_secret'
  );
}

/**
 * Creates an official Razorpay Order for online checkout.
 * Amount is converted from INR to paise (1 INR = 100 paise).
 */
export async function createRazorpayOrder({
  amount,
  currency = 'INR',
  receipt,
  notes = {},
}: RazorpayOrderOptions): Promise<RazorpayOrder> {
  const { keyId, keySecret } = getRazorpayCredentials();

  if (!keyId || !keySecret) {
    throw new Error('Razorpay credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured.');
  }

  // Amount in paise (integer)
  const amountInPaise = Math.round(amount * 100);
  if (amountInPaise <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }

  const generatedReceipt =
    receipt || `rcpt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  // If running in development without real Razorpay keys configured yet,
  // return a mock test order so organizers and students can test the full flow
  if (!isRazorpayConfigured()) {
    const mockOrderId = `order_test_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    return {
      id: mockOrderId,
      entity: 'order',
      amount: amountInPaise,
      amount_paid: 0,
      amount_due: amountInPaise,
      currency,
      receipt: generatedReceipt,
      status: 'created',
      attempts: 0,
      notes,
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountInPaise,
      currency,
      receipt: generatedReceipt,
      notes,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message =
      errorData?.error?.description ||
      `Razorpay order creation failed with HTTP status ${response.status}.`;
    throw new Error(message);
  }

  return response.json();
}

/**
 * Cryptographically verifies Razorpay payment signature using HMAC SHA-256.
 * Timing-safe comparison is used to defend against timing attacks.
 */
export function verifyRazorpaySignature({
  orderId,
  paymentId,
  signature,
}: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  if (!orderId || !paymentId || !signature) {
    return false;
  }

  const { keySecret } = getRazorpayCredentials();

  // Test mode mock validation when developer keys are not configured yet
  if (!isRazorpayConfigured() && orderId.startsWith('order_test_')) {
    return signature === `sig_test_${orderId}_${paymentId}` || signature.length >= 10;
  }

  try {
    const body = `${orderId}|${paymentId}`;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(body)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
    const providedBuffer = Buffer.from(signature, 'utf8');

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  } catch (err) {
    console.error('Error verifying Razorpay signature:', err);
    return false;
  }
}

/**
 * Fetches verified payment details directly from Razorpay Payments API.
 */
export async function fetchRazorpayPayment(
  paymentId: string
): Promise<RazorpayPaymentDetails | null> {
  const { keyId, keySecret } = getRazorpayCredentials();

  if (!isRazorpayConfigured()) {
    return {
      id: paymentId,
      entity: 'payment',
      amount: 10000,
      currency: 'INR',
      status: 'captured',
      order_id: 'order_test',
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  try {
    const response = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
      headers: {
        Authorization: authHeader,
      },
    });

    if (!response.ok) {
      return null;
    }

    return response.json();
  } catch (err) {
    console.error('Failed to fetch Razorpay payment:', err);
    return null;
  }
}

export interface RazorpayRefundOptions {
  paymentId: string;
  amount?: number; // in INR (optional; if omitted, full amount is refunded)
  notes?: Record<string, string>;
  receipt?: string;
}

export interface RazorpayRefundDetails {
  id: string;
  entity: string;
  amount: number; // in paise
  currency: string;
  payment_id: string;
  notes: Record<string, any>;
  receipt: string | null;
  status: 'pending' | 'processed' | 'failed';
  speed_processed?: string;
  created_at: number;
}

/**
 * Creates an official Razorpay refund for a captured payment.
 * Converts amount from INR to paise (1 INR = 100 paise).
 */
export async function createRazorpayRefund({
  paymentId,
  amount,
  notes = {},
  receipt,
}: RazorpayRefundOptions): Promise<RazorpayRefundDetails> {
  const { keyId, keySecret } = getRazorpayCredentials();

  if (!paymentId) {
    throw new Error('Payment ID is required to process refund.');
  }

  const generatedReceipt =
    receipt || `rfnd_rcpt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  // In test mode when running without credentials, return simulated verified refund
  if (!isRazorpayConfigured()) {
    const amountInPaise = amount ? Math.round(amount * 100) : 10000;
    return {
      id: `rfnd_test_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      entity: 'refund',
      amount: amountInPaise,
      currency: 'INR',
      payment_id: paymentId,
      notes,
      receipt: generatedReceipt,
      status: 'processed',
      speed_processed: 'normal',
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const payload: any = {
    notes,
    receipt: generatedReceipt,
  };

  if (amount && amount > 0) {
    payload.amount = Math.round(amount * 100);
  }

  const response = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}/refund`, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message =
      errorData?.error?.description ||
      `Razorpay refund failed with HTTP status ${response.status}.`;
    throw new Error(message);
  }

  return response.json();
}

/**
 * Fetches refund status from Razorpay by Payment ID and Refund ID.
 */
export async function fetchRazorpayRefund(
  paymentId: string,
  refundId: string
): Promise<RazorpayRefundDetails | null> {
  const { keyId, keySecret } = getRazorpayCredentials();

  if (!isRazorpayConfigured()) {
    return {
      id: refundId,
      entity: 'refund',
      amount: 10000,
      currency: 'INR',
      payment_id: paymentId,
      notes: {},
      receipt: null,
      status: 'processed',
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  try {
    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${paymentId}/refunds/${refundId}`,
      {
        headers: {
          Authorization: authHeader,
        },
      }
    );

    if (!response.ok) {
      return null;
    }

    return response.json();
  } catch (err) {
    console.error('Failed to fetch Razorpay refund:', err);
    return null;
  }
}

/**
 * Cryptographically verifies Razorpay webhook payload HMAC SHA-256 signature.
 */
export function verifyRazorpayWebhookSignature({
  rawBody,
  signature,
  secret = process.env.RAZORPAY_WEBHOOK_SECRET || '',
}: {
  rawBody: string;
  signature: string;
  secret?: string;
}): boolean {
  if (!rawBody || !signature || !secret) {
    return false;
  }

  try {
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
    const providedBuffer = Buffer.from(signature, 'utf8');

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  } catch (err) {
    console.error('Error verifying Razorpay webhook signature:', err);
    return false;
  }
}
