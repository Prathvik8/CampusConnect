import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { generateTicketToken, hashTicketToken } from '@/lib/tickets';
import {
  parseEventOperations,
  getEffectiveRegistrationStatus,
  getRegistrationPaymentDetails,
  createPaidPaymentTokenHash,
  createCancelledRefundTokenHash,
} from '@/lib/eventOperationsHelper';
import { DEFAULT_REFUND_POLICY } from '@/lib/refundPolicyHelper';
import { sendRegistrationConfirmationEmail } from '@/lib/email';
import { formatDate } from '@/lib/utils';
import { extractOriginFromRequest, resolveSiteUrl } from '@/lib/serverUrl';
import { revalidatePath, revalidateTag } from 'next/cache';

/**
 * Automated Razorpay Webhook Handler
 * Processes asynchronous `payment.captured`, `order.paid`, `payment.failed`,
 * `refund.processed`, and `refund.failed` events idempotently.
 */
export async function POST(req: NextRequest) {
  const signature = req.headers.get('x-razorpay-signature') || '';
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';

  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'Razorpay webhook secret is not configured.' },
      { status: 503 }
    );
  }

  const rawBody = await req.text();
  const isValid = verifyRazorpayWebhookSignature({
    rawBody,
    signature,
    secret: webhookSecret,
  });

  if (!isValid) {
    return NextResponse.json({ error: 'Invalid Razorpay webhook signature.' }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Malformed JSON webhook payload.' }, { status: 400 });
  }

  const eventType: string = payload?.event || '';
  const adminClient = createAdminClient();

  try {
    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentEntity = payload?.payload?.payment?.entity;
      const orderEntity = payload?.payload?.order?.entity;
      const orderId: string | undefined = paymentEntity?.order_id || orderEntity?.id;
      const paymentId: string | undefined = paymentEntity?.id;
      const amountPaise = Number(paymentEntity?.amount ?? orderEntity?.amount ?? 0);
      const currency: string = paymentEntity?.currency || orderEntity?.currency || 'INR';

      if (!orderId || !paymentId) {
        return NextResponse.json({ received: true, skipped: 'Missing order_id or payment_id' });
      }

      const { data: paymentRow } = await adminClient
        .from('payments')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();

      let regRow: any = null;
      if (paymentRow?.registration_id) {
        const { data } = await adminClient
          .from('registrations')
          .select('*')
          .eq('id', paymentRow.registration_id)
          .maybeSingle();
        regRow = data;
      }

      if (!regRow) {
        const { data } = await adminClient
          .from('registrations')
          .select('*')
          .eq('order_id', orderId)
          .maybeSingle();
        regRow = data;
      }

      const targetEventId = paymentRow?.event_id || regRow?.event_id;
      const targetUserId = paymentRow?.user_id || regRow?.user_id;

      if (!targetEventId || !targetUserId) {
        return NextResponse.json({ received: true, skipped: 'No matching order record found' });
      }

      const { data: event } = await adminClient
        .from('events')
        .select('*, organizations(name)')
        .eq('id', targetEventId)
        .maybeSingle();

      if (!event) {
        return NextResponse.json({ received: true, skipped: 'Event not found' });
      }

      const eventOps = parseEventOperations(event);
      const expectedPaise = Math.round((eventOps.price || 0) * 100);
      if (currency !== 'INR' || amountPaise !== expectedPaise) {
        return NextResponse.json(
          { received: true, skipped: 'Amount or currency mismatch' },
          { status: 400 }
        );
      }

      // Idempotency guard: already confirmed & paid
      if (regRow) {
        const effStatus = getEffectiveRegistrationStatus(regRow);
        const existingPay = getRegistrationPaymentDetails(regRow, event);
        if (effStatus === 'registered' && existingPay.payment_status === 'paid') {
          return NextResponse.json({ received: true, idempotent: true });
        }
      }

      const paidAt = new Date().toISOString();
      const rawToken = generateTicketToken();
      const tokenHash = hashTicketToken(rawToken);
      const paidTokenHash = createPaidPaymentTokenHash(tokenHash, {
        amount: eventOps.price,
        orderId,
        paymentId,
        paidAt,
      });

      const policySnapshot = eventOps.refund_policy || DEFAULT_REFUND_POLICY;
      let confirmedId = regRow?.id;

      if (confirmedId) {
        await (adminClient as any)
          .from('registrations')
          .update({
            status: 'registered',
            payment_status: 'paid',
            amount_paid: eventOps.price,
            currency: 'INR',
            order_id: orderId,
            payment_id: paymentId,
            paid_at: paidAt,
            ticket_token_hash: paidTokenHash,
            registered_at: paidAt,
            cancelled_at: null,
            refund_policy_snapshot: policySnapshot,
          })
          .eq('id', confirmedId);
      } else {
        const { data: ins } = await (adminClient as any)
          .from('registrations')
          .insert({
            event_id: targetEventId,
            user_id: targetUserId,
            status: 'registered',
            payment_status: 'paid',
            amount_paid: eventOps.price,
            currency: 'INR',
            order_id: orderId,
            payment_id: paymentId,
            paid_at: paidAt,
            ticket_token_hash: paidTokenHash,
            registered_at: paidAt,
          })
          .select('id')
          .single();
        confirmedId = ins?.id;
      }

      try {
        await adminClient
          .from('payments')
          .update({
            registration_id: confirmedId || null,
            payment_id: paymentId,
            status: 'captured',
            updated_at: paidAt,
          })
          .eq('order_id', orderId);
      } catch {}

      try {
        const [{ data: profile }, authUserRes] = await Promise.all([
          adminClient.from('profiles').select('full_name').eq('id', targetUserId).maybeSingle(),
          adminClient.auth.admin.getUserById(targetUserId),
        ]);
        const studentEmail = authUserRes.data?.user?.email;
        const siteUrl = await resolveSiteUrl(extractOriginFromRequest(req));
        if (studentEmail && confirmedId) {
          await sendRegistrationConfirmationEmail({
            to: studentEmail,
            studentName: profile?.full_name || 'Participant',
            eventTitle: event.title,
            organizationName: (event as any).organizations?.name || 'Campus Club',
            startsAt: formatDate(event.starts_at),
            venue: event.venue,
            ticketUrl: `${siteUrl}/tickets/${confirmedId}`,
            isWaitlisted: false,
          });
        }
      } catch {}

      revalidateTag('events', { expire: 0 });
      revalidatePath('/');
      revalidatePath('/events');
      revalidatePath(`/events/${event.slug || targetEventId}`);
      revalidatePath('/club/payments');
      revalidatePath('/participant/dashboard');

      return NextResponse.json({ received: true, processed: 'payment.captured' });
    }

    if (eventType === 'payment.failed') {
      const paymentEntity = payload?.payload?.payment?.entity;
      const orderId: string | undefined = paymentEntity?.order_id;
      if (orderId) {
        await adminClient
          .from('payments')
          .update({
            payment_id: paymentEntity?.id || null,
            status: 'failed',
            error_code: paymentEntity?.error_code || 'PAYMENT_FAILED',
            error_description: paymentEntity?.error_description || 'Razorpay payment failed.',
            updated_at: new Date().toISOString(),
          })
          .eq('order_id', orderId);

        const { data: regRow } = await adminClient
          .from('registrations')
          .select('id, status, payment_status')
          .eq('order_id', orderId)
          .maybeSingle();

        if (regRow && regRow.status !== 'registered' && regRow.payment_status !== 'paid') {
          await (adminClient as any)
            .from('registrations')
            .update({ payment_status: 'failed' })
            .eq('id', regRow.id);
        }
      }
      return NextResponse.json({ received: true, processed: 'payment.failed' });
    }

    if (eventType === 'refund.processed' || eventType === 'refund.failed') {
      const refundEntity = payload?.payload?.refund?.entity;
      const rzpRefundId: string | undefined = refundEntity?.id;
      const rzpPaymentId: string | undefined = refundEntity?.payment_id;
      const mappedStatus: 'successful' | 'failed' =
        eventType === 'refund.processed' ? 'successful' : 'failed';
      const nowIso = new Date().toISOString();

      if (rzpRefundId) {
        try {
          await (adminClient as any)
            .from('refunds')
            .update({
              status: mappedStatus,
              refunded_at: mappedStatus === 'successful' ? nowIso : null,
            })
            .eq('refund_id', rzpRefundId);
        } catch {}

        const { data: regByRefund } = await (adminClient as any)
          .from('registrations')
          .select('*')
          .or(
            rzpPaymentId
              ? `refund_id.eq.${rzpRefundId},payment_id.eq.${rzpPaymentId}`
              : `refund_id.eq.${rzpRefundId}`
          )
          .maybeSingle();

        if (regByRefund) {
          const cleanHash = createCancelledRefundTokenHash(
            regByRefund.ticket_token_hash || `hash_${regByRefund.id}`,
            {
              refundStatus: mappedStatus,
              refundAmount: Number(regByRefund.refund_amount) || Number(refundEntity?.amount || 0) / 100,
              refundId: rzpRefundId,
              cancelledAt: regByRefund.cancelled_at || nowIso,
            }
          );

          await (adminClient as any)
            .from('registrations')
            .update({
              refund_status: mappedStatus,
              refunded_at: mappedStatus === 'successful' ? nowIso : regByRefund.refunded_at,
              ticket_token_hash: cleanHash,
            })
            .eq('id', regByRefund.id);

          revalidatePath('/club/refunds');
          revalidatePath('/participant/dashboard');
        }
      }

      return NextResponse.json({ received: true, processed: eventType });
    }

    return NextResponse.json({ received: true, ignored: eventType });
  } catch (err: any) {
    console.error('Razorpay webhook error:', err);
    return NextResponse.json(
      { error: err?.message || 'Webhook processing error' },
      { status: 500 }
    );
  }
}
