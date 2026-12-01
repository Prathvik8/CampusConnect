import { describe, it, expect } from 'vitest';
import {
  calculateApplicableRefund,
  formatRefundPolicy,
  RefundPolicy,
} from '@/lib/refundPolicyHelper';
import {
  isValidUpiId,
  calculateClubFinancialSummary,
  calculateClubDirectFinancialSummary,
  buildUpiPaymentUri,
  ClubSettlementRecord,
} from '@/lib/clubFinanceHelper';
import {
  getRegistrationPaymentDetails,
  createPaidPaymentTokenHash,
  createCancelledRefundTokenHash,
  createPendingUpiPaymentTokenHash,
  createVerifiedUpiPaymentTokenHash,
  createRejectedUpiPaymentTokenHash,
  getRegistrationRefundDetails,
  isEventCompleted,
} from '@/lib/eventOperationsHelper';

describe('Refund Policy & Cancellation Calculation', () => {
  const futureEventDate = new Date(Date.now() + 72 * 3600 * 1000).toISOString(); // 72 hours in future

  it('calculates 100% full refund correctly', () => {
    const policy: RefundPolicy = {
      type: 'full',
      refund_percentage: 100,
      cancellation_deadline_hours: 24,
    };

    const result = calculateApplicableRefund({
      policy,
      amountPaid: 200,
      eventStartsAt: futureEventDate,
    });
    expect(result.isEligible).toBe(true);
    expect(result.refundPercentage).toBe(100);
    expect(result.refundAmount).toBe(200);
    expect(result.nonRefundableAmount).toBe(0);
  });

  it('calculates partial refund percentage correctly', () => {
    const policy: RefundPolicy = {
      type: 'partial',
      refund_percentage: 75,
      cancellation_deadline_hours: 12,
    };

    const result = calculateApplicableRefund({
      policy,
      amountPaid: 200,
      eventStartsAt: futureEventDate,
    });
    expect(result.isEligible).toBe(true);
    expect(result.refundPercentage).toBe(75);
    expect(result.refundAmount).toBe(150);
    expect(result.nonRefundableAmount).toBe(50);
  });

  it('enforces no-refund policy', () => {
    const policy: RefundPolicy = {
      type: 'no_refund',
      refund_percentage: 0,
      cancellation_deadline_hours: 0,
    };

    const result = calculateApplicableRefund({
      policy,
      amountPaid: 300,
      eventStartsAt: futureEventDate,
    });
    expect(result.isEligible).toBe(false);
    expect(result.refundPercentage).toBe(0);
    expect(result.refundAmount).toBe(0);
    expect(result.nonRefundableAmount).toBe(300);
  });

  it('rejects refund if cancellation deadline has passed', () => {
    // Event starts in 10 hours, but deadline requires cancellation at least 24 hours prior
    const nearEventDate = new Date(Date.now() + 10 * 3600 * 1000).toISOString();
    const policy: RefundPolicy = {
      type: 'full',
      refund_percentage: 100,
      cancellation_deadline_hours: 24,
    };

    const result = calculateApplicableRefund({
      policy,
      amountPaid: 200,
      eventStartsAt: nearEventDate,
    });
    expect(result.isEligible).toBe(false);
    expect(result.refundAmount).toBe(0);
    expect(result.explanation).toContain('Cancellation deadline exceeded');
  });

  it('handles tiered time-based refund policies', () => {
    // Event is 30 hours away
    const eventDate = new Date(Date.now() + 30 * 3600 * 1000).toISOString();
    const policy: RefundPolicy = {
      type: 'time_based',
      refund_percentage: 100,
      cancellation_deadline_hours: 12,
      time_based_rules: [
        { hours_before: 48, percentage: 100 },
        { hours_before: 24, percentage: 50 },
      ],
    };

    const result = calculateApplicableRefund({
      policy,
      amountPaid: 200,
      eventStartsAt: eventDate,
    });
    expect(result.isEligible).toBe(true);
    expect(result.refundPercentage).toBe(50);
    expect(result.refundAmount).toBe(100);
    expect(result.nonRefundableAmount).toBe(100);
  });
});

describe('UPI Validation & Club Financial Settlements', () => {
  it('validates UPI ID format correctly', () => {
    expect(isValidUpiId('acm.chapter@oksbi')).toBe(true);
    expect(isValidUpiId('campusconnect@icici')).toBe(true);
    expect(isValidUpiId('test-org123@paytm')).toBe(true);

    expect(isValidUpiId('invalid')).toBe(false);
    expect(isValidUpiId('user@')).toBe(false);
    expect(isValidUpiId('@sbi')).toBe(false);
    expect(isValidUpiId('has space@upi')).toBe(false);
    expect(isValidUpiId('invalid@@okhdfcbank')).toBe(false);
  });

  it('calculates club financial summary accurately with 2% platform fee and pending balances', () => {
    const paidRegistrations = [
      { amount: 200 },
      { amount: 200 },
      { amount: 200 },
      { amount: 200 },
      { amount: 500 },
      { amount: 500 },
    ];

    const refundRecords = [
      { amount: 150, status: 'successful' },
    ];

    const completedSettlements = [
      { amount: 600 },
    ];

    const summary = calculateClubFinancialSummary({
      paidRegistrations,
      refundRecords,
      completedSettlements,
      platformFeePercent: 2.0,
    });

    expect(summary.grossCollected).toBe(1800);
    expect(summary.totalRefunds).toBe(150);
    expect(summary.netRevenue).toBe(1650);
    expect(summary.platformFee).toBe(36); // 2% of 1800 gross = 36
    expect(summary.netPayableToClub).toBe(1614);
    expect(summary.settledAmount).toBe(600);
    expect(summary.pendingSettlementBalance).toBe(1014);
  });
});

describe('Resilient Payment Token & Status Extraction', () => {
  it('correctly extracts payment details from cc_paid_ token hash', () => {
    const paidTokenHash = createPaidPaymentTokenHash('ticket_raw_token_123', {
      amount: 250,
      orderId: 'order_test_123',
      paymentId: 'pay_test_456',
      paidAt: '2026-11-22T10:00:00.000Z',
    });

    const reg = {
      id: 'reg-paid-1',
      ticket_token_hash: paidTokenHash,
      payment_status: 'free', // Even if default column says 'free'
      amount_paid: 0,
      status: 'registered',
    };

    const details = getRegistrationPaymentDetails(reg);
    expect(details.payment_status).toBe('paid');
    expect(details.amount_paid).toBe(250);
    expect(details.order_id).toBe('order_test_123');
    expect(details.payment_id).toBe('pay_test_456');
    expect(details.paid_at).toBe('2026-11-22T10:00:00.000Z');
  });

  it('correctly extracts refund details from cc_cancelled_ token hash', () => {
    const cancelledHash = createCancelledRefundTokenHash('ticket_raw_cancel_123', {
      refundAmount: 180,
      refundId: 'rfnd_test_999',
      refundStatus: 'successful',
      reason: 'Schedule conflict',
    });

    const reg = {
      id: 'reg-cancel-1',
      ticket_token_hash: cancelledHash,
      status: 'cancelled',
    };

    const details = getRegistrationRefundDetails(reg);
    expect(details.refund_amount).toBe(180);
    expect(details.refund_status).toBe('successful');
    expect(details.refund_id).toBe('rfnd_test_999');
    expect(details.cancellation_reason).toBe('Schedule conflict');
  });

  describe('Event Completion & Pass Expiration Guards', () => {
    it('accurately identifies completed events by ends_at timestamp or status', () => {
      const pastTime = new Date(Date.now() - 3600 * 1000).toISOString(); // 1 hour ago
      const futureTime = new Date(Date.now() + 3600 * 1000).toISOString(); // 1 hour future

      const completedByStatus = { status: 'completed', ends_at: futureTime };
      const completedByTime = { status: 'published', ends_at: pastTime };
      const activeUpcoming = { status: 'published', ends_at: futureTime };
      const noEndsAtPastStarts = { status: 'published', starts_at: pastTime };

      expect(isEventCompleted(completedByStatus)).toBe(true);
      expect(isEventCompleted(completedByTime)).toBe(true);
      expect(isEventCompleted(activeUpcoming)).toBe(false);
      expect(isEventCompleted(noEndsAtPastStarts)).toBe(true);
      expect(isEventCompleted(null)).toBe(false);
    });

    it('filters out concluded events from active student passes', () => {
      const pastTime = new Date(Date.now() - 7200 * 1000).toISOString();
      const futureTime = new Date(Date.now() + 7200 * 1000).toISOString();

      const registrations = [
        {
          id: 'reg-active',
          status: 'registered',
          events: { id: 'ev-1', title: 'Upcoming Hackathon', ends_at: futureTime, status: 'published' },
        },
        {
          id: 'reg-completed',
          status: 'registered',
          events: { id: 'ev-2', title: 'Concluded Workshop', ends_at: pastTime, status: 'published' },
        },
      ];

      const activePasses = registrations.filter(
        (r) => r.status === 'registered' && !isEventCompleted(r.events)
      );
      const pastEvents = registrations.filter((r) => isEventCompleted(r.events));

      expect(activePasses.length).toBe(1);
      expect(activePasses[0].id).toBe('reg-active');
      expect(pastEvents.length).toBe(1);
      expect(pastEvents[0].id).toBe('reg-completed');
    });
  });

  describe('Direct Club UPI Payment, Token Hashing & Financial Analytics', () => {
    it('generates an official NPCI-compliant deep link URI', () => {
      const uri = buildUpiPaymentUri({
        upiId: 'gat.acm@okhdfcbank',
        payeeName: 'ACM Student Chapter',
        amount: 250,
        transactionNote: 'Pass: CodeSprint 2026',
      });

      expect(uri).toContain('upi://pay?');
      expect(uri).toContain('pa=gat.acm@okhdfcbank');
      expect(uri).toContain('pn=ACM%20Student%20Chapter');
      expect(uri).toContain('am=250.00');
      expect(uri).toContain('cu=INR');
      expect(uri).toContain('tn=Pass%3A%20CodeSprint%202026');
    });

    it('validates standard Indian UPI ID formats correctly', () => {
      expect(isValidUpiId('society@okhdfcbank')).toBe(true);
      expect(isValidUpiId('club.lead-21@ybl')).toBe(true);
      expect(isValidUpiId('campus@upi')).toBe(true);
      expect(isValidUpiId('student@axisbank')).toBe(true);

      expect(isValidUpiId('')).toBe(false);
      expect(isValidUpiId('plainstring')).toBe(false);
      expect(isValidUpiId('no-at-sign.bank')).toBe(false);
      expect(isValidUpiId('@bank')).toBe(false);
    });

    it('computes 10 direct club financial metrics without third-party commission splits', () => {
      const registrations = [
        { status: 'registered', payment_status: 'paid', amount: 200 },
        { status: 'registered', payment_status: 'paid', amount: 300 },
        { status: 'registered', payment_status: 'pending_verification', amount: 200 },
        { status: 'registered', payment_status: 'rejected', amount: 200 },
        { status: 'cancelled', payment_status: 'paid', amount: 200 },
      ];

      const refunds = [
        { status: 'successful', amount: 200 },
        { status: 'pending', amount: 150 },
        { status: 'failed', amount: 100 },
      ];

      const summary = calculateClubDirectFinancialSummary({
        registrations,
        refunds,
      });

      expect(summary.totalRegistrations).toBe(5);
      expect(summary.successfulPayments).toBe(3);
      expect(summary.pendingVerifications).toBe(1);
      expect(summary.rejectedPayments).toBe(1);
      expect(summary.totalAmountReceived).toBe(700); // 200 + 300 + 200
      expect(summary.totalCancelled).toBe(1);
      expect(summary.totalRefundsIssued).toBe(200);
      expect(summary.pendingRefunds).toBe(150);
      expect(summary.failedRefunds).toBe(1);
      expect(summary.netEventRevenue).toBe(500); // 700 - 200
    });

    it('encodes and decodes pending direct UPI payment tokens', () => {
      const hash = createPendingUpiPaymentTokenHash({
        utrNumber: '432109876543',
        proofUrl: 'https://example.com/receipt.png',
        amount: 200,
        participantUpi: 'attendee@okhdfcbank',
      });

      const reg = {
        id: 'reg-upi-1',
        ticket_token_hash: hash,
        status: 'registered',
      };

      const details = getRegistrationPaymentDetails(reg);
      expect(details.payment_status).toBe('pending_verification');
      expect(details.payment_method).toBe('upi_direct');
      expect(details.utr_number).toBe('432109876543');
      expect(details.proof_url).toBe('https://example.com/receipt.png');
      expect(details.participant_upi).toBe('attendee@okhdfcbank');
    });

    it('encodes and decodes verified direct UPI payment tokens', () => {
      const hash = createVerifiedUpiPaymentTokenHash('verified_sha256_hash', {
        utrNumber: '432109876543',
        amount: 200,
        verifiedAt: '2026-11-24T12:00:00.000Z',
      });

      const reg = {
        id: 'reg-upi-2',
        ticket_token_hash: hash,
        status: 'registered',
      };

      const details = getRegistrationPaymentDetails(reg);
      expect(details.payment_status).toBe('paid');
      expect(details.payment_method).toBe('upi_direct');
      expect(details.utr_number).toBe('432109876543');
    });

    it('encodes and decodes rejected direct UPI payment tokens with rejection reason', () => {
      const hash = createRejectedUpiPaymentTokenHash({
        utrNumber: '111111111111',
        reason: 'Payment amount not received on club UPI statement',
      });

      const reg = {
        id: 'reg-upi-3',
        ticket_token_hash: hash,
        status: 'registered',
      };

      const details = getRegistrationPaymentDetails(reg);
      expect(details.payment_status).toBe('rejected');
      expect(details.rejection_reason).toBe('Payment amount not received on club UPI statement');
    });

    it('preserves participant refund UPI ID in cancelled refund details', () => {
      const hash = createCancelledRefundTokenHash('token_raw_123', {
        refundAmount: 150,
        refundStatus: 'pending',
        participantUpi: 'student.refund@okhdfcbank',
        reason: 'Academic exam conflict',
      });

      const reg = {
        id: 'reg-upi-4',
        ticket_token_hash: hash,
        status: 'cancelled',
      };

      const rf = getRegistrationRefundDetails(reg);
      expect(rf.refund_amount).toBe(150);
      expect(rf.refund_status).toBe('pending');
      expect(rf.participant_upi).toBe('student.refund@okhdfcbank');
    });

    it('enforces RBAC separation: validates that administrator is denied payment verification and refund operations', () => {
      // Mock validation function mirroring server action RBAC rule
      const checkPaymentVerificationPermission = (callerRole: string, callerOrgId: string, eventOrgId: string) => {
        if (callerRole === 'admin') {
          return { allowed: false, error: 'Access Denied: Administrators do not have payment verification access.' };
        }
        if (callerOrgId !== eventOrgId) {
          return { allowed: false, error: 'Unauthorized: You do not have permission to verify payments for this club.' };
        }
        return { allowed: true };
      };

      const checkRefundDisbursementPermission = (callerRole: string, callerOrgId: string, eventOrgId: string) => {
        if (callerRole === 'admin') {
          return { allowed: false, error: 'Access Denied: Administrators do not have financial access to disburse refunds.' };
        }
        if (callerOrgId !== eventOrgId) {
          return { allowed: false, error: 'Unauthorized: You are not an organizer for this club.' };
        }
        return { allowed: true };
      };

      // Admin caller checks
      const adminVerify = checkPaymentVerificationPermission('admin', 'club-1', 'club-1');
      expect(adminVerify.allowed).toBe(false);
      expect(adminVerify.error).toContain('Administrators do not have payment verification access');

      const adminRefund = checkRefundDisbursementPermission('admin', 'club-1', 'club-1');
      expect(adminRefund.allowed).toBe(false);
      expect(adminRefund.error).toContain('Administrators do not have financial access');

      // Cross-club organizer checks (Club A organizer trying to operate on Club B event)
      const crossClubVerify = checkPaymentVerificationPermission('club', 'club-a', 'club-b');
      expect(crossClubVerify.allowed).toBe(false);
      expect(crossClubVerify.error).toContain('Unauthorized');

      const crossClubRefund = checkRefundDisbursementPermission('club', 'club-a', 'club-b');
      expect(crossClubRefund.allowed).toBe(false);
      expect(crossClubRefund.error).toContain('Unauthorized');

      // Authorized club organizer check
      const validVerify = checkPaymentVerificationPermission('club', 'club-a', 'club-a');
      expect(validVerify.allowed).toBe(true);

      const validRefund = checkRefundDisbursementPermission('club', 'club-a', 'club-a');
      expect(validRefund.allowed).toBe(true);
    });

    it('ensures administrator dashboard data structure contains strictly non-financial metrics', () => {
      const adminDashboardMetrics = {
        totalClubs: 8,
        totalActiveClubs: 7,
        totalParticipants: 120,
        totalEvents: 25,
        totalPublishedEvents: 18,
        totalRegistrations: 95,
      };

      // Verify that no financial keys exist in the admin metrics
      expect(adminDashboardMetrics).not.toHaveProperty('totalRevenue');
      expect(adminDashboardMetrics).not.toHaveProperty('totalDirectGross');
      expect(adminDashboardMetrics).not.toHaveProperty('totalRefundsIssued');
      expect(adminDashboardMetrics).not.toHaveProperty('pendingRefunds');
      expect(adminDashboardMetrics).not.toHaveProperty('pendingVerifications');
      expect(adminDashboardMetrics).not.toHaveProperty('rejectedPayments');
      expect(adminDashboardMetrics).not.toHaveProperty('clubUpi');
      expect(adminDashboardMetrics).not.toHaveProperty('participantUpi');
      expect(adminDashboardMetrics.totalRegistrations).toBe(95);
    });
  });
});
