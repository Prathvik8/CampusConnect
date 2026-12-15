import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

// --- Shared mock state & helpers ---
const mockState: {
  user: { id: string; email?: string; user_metadata?: Record<string, any> } | null;
  tables: Record<string, any[]>;
  rpcHandler: ((fn: string, args: any) => Promise<{ data: any; error: any }>) | null;
} = {
  user: null,
  tables: {},
  rpcHandler: null,
};

function makeQueryBuilder(tableName: string) {
  const filters: Array<(row: any) => boolean> = [];
  let pendingOp: 'select' | 'insert' | 'update' | 'upsert' = 'select';
  let payload: any = null;
  let orFilter: ((row: any) => boolean) | null = null;
  let limitCount: number | null = null;

  const exec = () => {
    const rows = mockState.tables[tableName] || (mockState.tables[tableName] = []);
    const matched = rows.filter((r) => filters.every((f) => f(r)) && (!orFilter || orFilter(r)));

    if (pendingOp === 'insert') {
      const toInsert = Array.isArray(payload) ? payload : [payload];
      const inserted = toInsert.map((item, idx) => ({
        id: item.id || `${tableName}_${Date.now()}_${idx}`,
        created_at: item.created_at || new Date().toISOString(),
        ...item,
      }));
      rows.push(...inserted);
      return inserted;
    }

    if (pendingOp === 'update') {
      matched.forEach((r) => Object.assign(r, payload));
      return matched;
    }

    if (pendingOp === 'upsert') {
      const item = Array.isArray(payload) ? payload[0] : payload;
      const existing = rows.find((r) => r.id && item.id && r.id === item.id);
      if (existing) {
        Object.assign(existing, item);
        return [existing];
      }
      const created = { id: item.id || `${tableName}_${Date.now()}`, ...item };
      rows.push(created);
      return [created];
    }

    return limitCount !== null ? matched.slice(0, limitCount) : matched;
  };

  const api: any = {
    select: () => api,
    insert: (p: any) => {
      pendingOp = 'insert';
      payload = p;
      return api;
    },
    update: (p: any) => {
      pendingOp = 'update';
      payload = p;
      return api;
    },
    upsert: (p: any) => {
      pendingOp = 'upsert';
      payload = p;
      return api;
    },
    eq: (col: string, val: any) => {
      filters.push((r) => r[col] === val);
      return api;
    },
    neq: (col: string, val: any) => {
      filters.push((r) => r[col] !== val);
      return api;
    },
    in: (col: string, vals: any[]) => {
      filters.push((r) => vals.includes(r[col]));
      return api;
    },
    or: (expr: string) => {
      const parts = expr.split(',').map((s) => {
        const [col, op, val] = s.split('.');
        return { col, op, val };
      });
      orFilter = (r) => parts.some((p) => p.op === 'eq' && r[p.col] === p.val);
      return api;
    },
    order: () => api,
    limit: (n: number) => {
      limitCount = n;
      return api;
    },
    single: async () => {
      const res = exec();
      if (!res || res.length === 0) {
        return { data: null, error: { message: 'Not found', code: 'PGRST116' } };
      }
      return { data: res[0], error: null };
    },
    maybeSingle: async () => {
      const res = exec();
      return { data: res[0] || null, error: null };
    },
    then: (resolve: any) => {
      const res = exec();
      return Promise.resolve({ data: res, count: res.length, error: null }).then(resolve);
    },
  };

  return api;
}

const adminClientMock = {
  from: (table: string) => makeQueryBuilder(table),
  rpc: async (fn: string, args: any) => {
    if (mockState.rpcHandler) return mockState.rpcHandler(fn, args);
    return { data: null, error: { message: 'rpc not available in unit test' } };
  },
  auth: {
    admin: {
      getUserById: async (id: string) => ({
        data: { user: { id, email: `${id}@university.edu` } },
        error: null,
      }),
      listUsers: async () => ({ data: { users: [] }, error: null }),
    },
  },
};

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  unstable_cache: (fn: any) => fn,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: mockState.user }, error: null }),
    },
    from: (table: string) => makeQueryBuilder(table),
  }),
}));

vi.mock('@/lib/supabase/auth-fast', () => ({
  getFastServerUser: async () => mockState.user,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => adminClientMock,
}));

vi.mock('@/lib/supabase/schemaCache', () => ({
  getSchemaCapabilities: async () => ({
    hasCustomResponses: true,
    hasCustomQuestions: true,
    hasClubUpiTable: false,
    checkedAt: Date.now(),
  }),
}));

vi.mock('@/lib/supabase/emailCache', () => ({
  getAuthEmailMap: async () => ({}),
}));

vi.mock('@/lib/email', () => ({
  sendRegistrationConfirmationEmail: vi.fn(async () => ({ success: true })),
  sendWaitlistPromotionEmail: vi.fn(async () => ({ success: true })),
}));

vi.mock('@/lib/certificates', () => ({
  getVerifiedCertificate: vi.fn(async (regId: string) => {
    const reg = (mockState.tables.registrations || []).find((r) => r.id === regId);
    if (!reg) return { success: false, message: 'Not found' };
    return {
      success: true,
      registration: reg,
      data: { certificateCode: 'CC-CERT-2026-TEST-12345678' },
      pdfBuffer: new Uint8Array([37, 80, 68, 70]),
    };
  }),
}));

// Import modules under test AFTER mocks are registered
import { verifyRazorpaySignature, verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { POST as razorpayWebhookPost } from '@/app/api/webhooks/razorpay/route';
import { createEventAction, updateEventDetailsAction, updateEventStatusAction } from '@/lib/actions/events';
import { registerForEventAction, cancelRegistrationAction } from '@/lib/actions/registration';
import { processTicketCheckinAction } from '@/lib/actions/checkin';
import {
  getPreCancellationSummaryAction,
  cancelEventWithFullRefundsAction,
  retryRazorpayRefundAction,
} from '@/lib/actions/refunds';
import { GET as exportEventCsvGet } from '@/app/api/events/[eventId]/export/route';
import { GET as downloadCertificateGet } from '@/app/api/certificates/[registrationId]/route';
import { hashTicketToken } from '@/lib/tickets';
import { resolveSiteUrl, extractOriginFromRequest } from '@/lib/serverUrl';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const EVENT_PAID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EVENT_FREE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('QA Security, Payments, Webhooks, Refunds & Check-in Audit Suite', () => {
  beforeEach(() => {
    mockState.user = null;
    mockState.rpcHandler = null;
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_audit_secret';

    mockState.tables = {
      profiles: [
        { id: 'student-1', full_name: '=CMD|calc', role: 'participant' },
        { id: 'student-2', full_name: 'Riya Nair', role: 'participant' },
        { id: 'club-a-lead', full_name: 'Club A Lead', role: 'club' },
        { id: 'club-b-lead', full_name: 'Club B Lead', role: 'club' },
        { id: 'admin-1', full_name: 'Central Admin', role: 'admin' },
      ],
      organizations: [
        { id: ORG_A, name: 'ACM Club', slug: 'acm-club', status: 'active', created_by: 'club-a-lead' },
        { id: ORG_B, name: 'Robotics Club', slug: 'robotics-club', status: 'active', created_by: 'club-b-lead' },
      ],
      organization_members: [
        { organization_id: ORG_A, user_id: 'club-a-lead', role: 'owner', status: 'active' },
        { organization_id: ORG_B, user_id: 'club-b-lead', role: 'owner', status: 'active' },
      ],
      events: [
        {
          id: EVENT_PAID_A,
          organization_id: ORG_A,
          created_by: 'club-a-lead',
          title: 'Paid AI Summit',
          slug: 'paid-ai-summit',
          category: 'Keynote',
          venue: 'Main Auditorium',
          starts_at: '2027-03-15T10:00:00.000Z',
          ends_at: '2027-03-15T16:00:00.000Z',
          capacity: 50,
          status: 'published',
          is_paid: true,
          price: 250,
          description: 'Paid tech event',
          organizations: { id: ORG_A, name: 'ACM Club' },
        },
        {
          id: EVENT_FREE_B,
          organization_id: ORG_B,
          created_by: 'club-b-lead',
          title: 'Free Robotics Jam',
          slug: 'free-robotics-jam',
          category: 'Workshop',
          venue: 'Robotics Lab',
          starts_at: '2027-04-01T10:00:00.000Z',
          ends_at: '2027-04-01T14:00:00.000Z',
          capacity: 30,
          status: 'published',
          is_paid: false,
          price: 0,
          description: 'Free hands-on session',
          organizations: { id: ORG_B, name: 'Robotics Club' },
        },
      ],
      registrations: [],
      payments: [],
      refunds: [],
      event_checkins: [],
      admin_audit_logs: [],
    };
  });

  describe('1. Authorization & Cross-Club Isolation', () => {
    it('blocks student and cross-club operators from creating events under Club A without auto-granting ownership', async () => {
      const formData = new FormData();
      formData.append('title', 'Hijacked Hackathon');
      formData.append('description', 'Attempt to hijack another club organization.');
      formData.append('category', 'Hackathon');
      formData.append('venue', 'Auditorium');
      formData.append('starts_at', '2027-05-10T10:00');
      formData.append('ends_at', '2027-05-10T18:00');
      formData.append('capacity', '100');
      formData.append('organization_id', ORG_A);
      formData.append('status', 'published');

      mockState.user = { id: 'student-1' };
      const studentRes = await createEventAction(formData);
      expect(studentRes.success).toBe(false);
      expect(studentRes.message?.toLowerCase()).toContain('forbidden');

      mockState.user = { id: 'club-b-lead' };
      const crossClubRes = await createEventAction(formData);
      expect(crossClubRes.success).toBe(false);
      expect(
        mockState.tables.organization_members.find(
          (m) => m.organization_id === ORG_A && m.user_id === 'club-b-lead'
        )
      ).toBeUndefined();
    });

    it('blocks students and Club B organizers from editing or cancelling Club A events', async () => {
      const formData = new FormData();
      formData.append('title', 'Tampered Title');
      formData.append('description', 'Updated event description by unauthorized user.');
      formData.append('category', 'Keynote');
      formData.append('venue', 'Main Auditorium');
      formData.append('starts_at', '2027-03-15T10:00');
      formData.append('ends_at', '2027-03-15T16:00');
      formData.append('capacity', '50');

      mockState.user = { id: 'club-b-lead' };
      const editRes = await updateEventDetailsAction(EVENT_PAID_A, formData);
      expect(editRes.success).toBe(false);
      expect(editRes.message?.toLowerCase()).toContain('forbidden');

      mockState.user = { id: 'student-1' };
      const statusRes = await updateEventStatusAction(EVENT_PAID_A, 'cancelled');
      expect(statusRes.success).toBe(false);
    });

    it('prevents free-registration ₹0 payment bypass on paid events', async () => {
      mockState.user = { id: 'student-1', email: 's1@gat.ac.in' };
      const formData = new FormData();
      formData.append('eventId', EVENT_PAID_A);

      const res = await registerForEventAction(formData);
      expect(res.success).toBe(false);
      expect(res.message.toLowerCase()).toContain('razorpay');
    });

    it('blocks Club B organizer from cancelling Club A registration', async () => {
      mockState.tables.registrations.push({
        id: 'reg-club-a',
        event_id: EVENT_PAID_A,
        user_id: 'student-1',
        status: 'registered',
        ticket_token_hash: hashTicketToken('secret-token-1'),
        events: { organization_id: ORG_A, created_by: 'club-a-lead' },
      });

      mockState.user = { id: 'club-b-lead' };
      const res = await cancelRegistrationAction('reg-club-a');
      expect(res.success).toBe(false);
      expect(res.message.toLowerCase()).toContain('unauthorized');
    });
  });

  describe('2. Razorpay Signature Verification & Automated Webhook Idempotency', () => {
    it('validates HMAC SHA-256 signature and rejects tampered order/payment/webhook payloads', () => {
      const secret = process.env.RAZORPAY_KEY_SECRET || 'campusconnect_test_secret';
      const orderId = 'order_123';
      const paymentId = 'pay_456';
      const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

      expect(verifyRazorpaySignature({ orderId, paymentId, signature: validSig })).toBe(true);
      expect(verifyRazorpaySignature({ orderId, paymentId: 'pay_tampered', signature: validSig })).toBe(false);

      const webhookBody = JSON.stringify({ event: 'payment.captured', payload: {} });
      const whSig = crypto
        .createHmac('sha256', 'whsec_test_audit_secret')
        .update(webhookBody)
        .digest('hex');

      expect(verifyRazorpayWebhookSignature({ rawBody: webhookBody, signature: whSig })).toBe(true);
      expect(
        verifyRazorpayWebhookSignature({ rawBody: webhookBody + ' ', signature: whSig })
      ).toBe(false);
    });

    it('processes Razorpay payment.captured webhook idempotently and rejects invalid signature / wrong amount', async () => {
      mockState.tables.payments.push({
        id: 'payrow-1',
        registration_id: 'reg-pending-1',
        event_id: EVENT_PAID_A,
        user_id: 'student-1',
        order_id: 'order_wh_1',
        amount: 250,
        currency: 'INR',
        status: 'created',
      });
      mockState.tables.registrations.push({
        id: 'reg-pending-1',
        event_id: EVENT_PAID_A,
        user_id: 'student-1',
        status: 'cancelled',
        payment_status: 'pending',
        order_id: 'order_wh_1',
        ticket_token_hash: 'pending_pay_order_wh_1',
      });

      const badReq = new Request('http://localhost:3000/api/webhooks/razorpay', {
        method: 'POST',
        headers: { 'x-razorpay-signature': 'invalid_sig' },
        body: JSON.stringify({ event: 'payment.captured' }),
      });
      const badRes = await razorpayWebhookPost(badReq as any);
      expect(badRes.status).toBe(401);

      // Wrong amount check
      const wrongAmtBody = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: { entity: { id: 'pay_wh_1', order_id: 'order_wh_1', amount: 100, currency: 'INR' } },
        },
      });
      const wrongAmtSig = crypto
        .createHmac('sha256', 'whsec_test_audit_secret')
        .update(wrongAmtBody)
        .digest('hex');
      const wrongAmtRes = await razorpayWebhookPost(
        new Request('http://localhost:3000/api/webhooks/razorpay', {
          method: 'POST',
          headers: { 'x-razorpay-signature': wrongAmtSig },
          body: wrongAmtBody,
        }) as any
      );
      expect(wrongAmtRes.status).toBe(400);

      // Valid payment.captured webhook -> confirms registration & payment
      const validBody = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: { entity: { id: 'pay_wh_1', order_id: 'order_wh_1', amount: 25000, currency: 'INR' } },
        },
      });
      const validSig = crypto
        .createHmac('sha256', 'whsec_test_audit_secret')
        .update(validBody)
        .digest('hex');
      const okRes = await razorpayWebhookPost(
        new Request('http://localhost:3000/api/webhooks/razorpay', {
          method: 'POST',
          headers: { 'x-razorpay-signature': validSig },
          body: validBody,
        }) as any
      );
      expect(okRes.status).toBe(200);
      expect(mockState.tables.registrations[0].status).toBe('registered');
      expect(mockState.tables.registrations[0].payment_status).toBe('paid');

      // Duplicate delivery -> idempotent: true
      const dupRes = await razorpayWebhookPost(
        new Request('http://localhost:3000/api/webhooks/razorpay', {
          method: 'POST',
          headers: { 'x-razorpay-signature': validSig },
          body: validBody,
        }) as any
      );
      const dupJson = await dupRes.json();
      expect(dupJson.idempotent).toBe(true);
    });
  });

  describe('3. Refund Integrity & IDOR Prevention', () => {
    it('blocks IDOR on pre-cancellation summary and blocks duplicate refund retries', async () => {
      mockState.tables.registrations.push({
        id: 'reg-paid-1',
        event_id: EVENT_PAID_A,
        user_id: 'student-1',
        status: 'cancelled',
        payment_status: 'paid',
        amount_paid: 250,
        refund_status: 'successful',
        refund_amount: 250,
        refund_id: 'rfnd_done_1',
        ticket_token_hash: 'cc_cancelled_123',
        events: mockState.tables.events[0],
      });

      mockState.user = { id: 'student-2' };
      const idorSummary = await getPreCancellationSummaryAction('reg-paid-1');
      expect(idorSummary.success).toBe(false);

      mockState.user = { id: 'club-a-lead' };
      const dupRetry = await retryRazorpayRefundAction({ registrationId: 'reg-paid-1' });
      expect(dupRetry.success).toBe(false);
      expect(dupRetry.message.toLowerCase()).toContain('duplicate');
    });

    it('marks failed gateway refunds as failed rather than successful during bulk event cancellation', async () => {
      mockState.tables.registrations.push({
        id: 'reg-active-paid',
        event_id: EVENT_PAID_A,
        user_id: 'student-1',
        status: 'registered',
        payment_status: 'paid',
        amount_paid: 250,
        payment_id: '', // Missing payment_id with live keys configured triggers failure
        ticket_token_hash: 'cc_paid_abc_meta',
      });

      process.env.RAZORPAY_KEY_ID = 'rzp_test_realkey';
      process.env.RAZORPAY_KEY_SECRET = 'realsecret';
      mockState.user = { id: 'club-a-lead' };

      const res = await cancelEventWithFullRefundsAction({
        eventId: EVENT_PAID_A,
        cancellationReason: 'Venue maintenance',
      });
      expect(res.success).toBe(true);
      expect(res.refundedCount).toBe(0);
      expect(mockState.tables.registrations[0].refund_status).toBe('failed');
    });
  });

  describe('4. QR Ticket Check-In Security, Wrong-Event & Unpaid/Duplicate Prevention', () => {
    it('rejects unauthorized scanners, unpaid/cancelled/wrong-event tickets, admits valid once, and blocks duplicates', async () => {
      const validRawToken = 'cc_tk_valid_token_abc1234567890';
      const validHash = hashTicketToken(validRawToken);

      mockState.tables.registrations.push(
        {
          id: 'reg-valid-b',
          event_id: EVENT_FREE_B,
          user_id: 'student-2',
          status: 'registered',
          ticket_token_hash: validHash,
          profiles: { full_name: 'Riya Nair' },
        },
        {
          id: 'reg-unpaid-a',
          event_id: EVENT_PAID_A,
          user_id: 'student-1',
          status: 'registered',
          payment_status: 'pending',
          ticket_token_hash: hashTicketToken('unpaid_tok'),
          profiles: { full_name: 'Student One' },
        },
        {
          id: 'reg-cancelled-b',
          event_id: EVENT_FREE_B,
          user_id: 'student-1',
          status: 'cancelled',
          ticket_token_hash: 'cc_cancelled_old',
          profiles: { full_name: 'Student One' },
        }
      );

      // Student cannot scan tickets
      mockState.user = { id: 'student-1' };
      const studentScan = await processTicketCheckinAction(EVENT_FREE_B, validRawToken);
      expect(studentScan.success).toBe(false);
      expect(studentScan.code).toBe('forbidden');

      // Club A cannot scan Club B ticket
      mockState.user = { id: 'club-a-lead' };
      const wrongEventScan = await processTicketCheckinAction(EVENT_PAID_A, validRawToken);
      expect(wrongEventScan.success).toBe(false);
      expect(wrongEventScan.code).toBe('wrong_event');

      // Club A rejects unpaid registration
      const unpaidScan = await processTicketCheckinAction(EVENT_PAID_A, 'reg-unpaid-a');
      expect(unpaidScan.success).toBe(false);
      expect(unpaidScan.code).toBe('payment_pending');

      // Club B rejects cancelled registration
      mockState.user = { id: 'club-b-lead' };
      const cancelledScan = await processTicketCheckinAction(EVENT_FREE_B, 'reg-cancelled-b');
      expect(cancelledScan.success).toBe(false);
      expect(cancelledScan.code).toBe('ticket_cancelled');

      // Club B admits valid registration once, blocks duplicate scan
      const firstScan = await processTicketCheckinAction(EVENT_FREE_B, validRawToken);
      expect(firstScan.success).toBe(true);
      expect(firstScan.code).toBe('checked_in');

      const secondScan = await processTicketCheckinAction(EVENT_FREE_B, validRawToken);
      expect(secondScan.success).toBe(false);
      expect(secondScan.code).toBe('already_checked_in');
    });
  });

  describe('5. API Route Auth & CSV Injection Protection', () => {
    it('blocks unauthorized certificate downloads and neutralizes CSV formula injection in exports', async () => {
      mockState.tables.registrations.push({
        id: 'reg-cert-1',
        event_id: EVENT_FREE_B,
        user_id: 'student-1',
        status: 'registered',
        registered_at: '2027-04-01T09:00:00Z',
        ticket_token_hash: 'tok',
        profiles: { full_name: '=CMD|calc' },
      });

      // Unauthenticated -> 401
      mockState.user = null;
      const unauthCert = await downloadCertificateGet(
        new Request('http://localhost:3000/api/certificates/reg-cert-1') as any,
        { params: Promise.resolve({ registrationId: 'reg-cert-1' }) }
      );
      expect(unauthCert.status).toBe(401);

      // Different student -> 403
      mockState.user = { id: 'student-2' };
      const otherStudentCert = await downloadCertificateGet(
        new Request('http://localhost:3000/api/certificates/reg-cert-1') as any,
        { params: Promise.resolve({ registrationId: 'reg-cert-1' }) }
      );
      expect(otherStudentCert.status).toBe(403);

      // CSV export by Club B lead neutralizes `=CMD|calc` -> `'=CMD|calc`
      mockState.user = { id: 'club-b-lead' };
      const csvRes = await exportEventCsvGet(
        new Request(`http://localhost:3000/api/events/${EVENT_FREE_B}/export`) as any,
        { params: Promise.resolve({ eventId: EVENT_FREE_B }) }
      );
      expect(csvRes.status).toBe(200);
      const csvText = await csvRes.text();
      expect(csvText).toContain(`"'=CMD|calc"`);
    });

    it('prefers deployed Vercel origin over stale localhost NEXT_PUBLIC_SITE_URL', async () => {
      const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
      const prevVercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL;
      const prevVercel = process.env.VERCEL;
      try {
        process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
        process.env.VERCEL_PROJECT_PRODUCTION_URL = 'campus-connect-gat.vercel.app';

        expect(await resolveSiteUrl('https://campus-connect-custom.vercel.app/')).toBe(
          'https://campus-connect-custom.vercel.app'
        );
        expect(await resolveSiteUrl()).toBe('https://campus-connect-gat.vercel.app');

        delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
        process.env.VERCEL = '1';
        expect(await resolveSiteUrl()).toBe('https://campus-connect-nine-sable.vercel.app');

        const req = new Request('http://localhost:3000/api/certificates/123', {
          headers: {
            'x-forwarded-host': 'campusconnect-prod.vercel.app',
            'x-forwarded-proto': 'https',
          },
        });
        expect(extractOriginFromRequest(req)).toBe('https://campusconnect-prod.vercel.app');
      } finally {
        if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
        else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
        if (prevVercelProd === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
        else process.env.VERCEL_PROJECT_PRODUCTION_URL = prevVercelProd;
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
      }
    });
  });
});
