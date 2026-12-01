export interface ClubUpiDetails {
  upi_id: string;
  account_holder_name: string;
  bank_name?: string | null;
  status: 'pending_verification' | 'verified' | 'rejected';
  rejection_reason?: string | null;
  submitted_at?: string;
  verified_at?: string | null;
}

export interface ClubSettlementRecord {
  id: string;
  organization_id: string;
  event_id?: string | null;
  event_title?: string | null;
  total_collected: number;
  total_refunded: number;
  platform_fee: number; // e.g. 2%
  net_payable: number;
  upi_id: string;
  status: 'pending' | 'completed' | 'failed';
  utr_number?: string | null;
  notes?: string | null;
  settled_at?: string | null;
  created_at: string;
}

export interface ClubFinancialSummary {
  grossCollected: number;
  totalRefunds: number;
  netRevenue: number;
  platformFee: number;
  netPayableToClub: number;
  settledAmount: number;
  pendingSettlementBalance: number;
  paidRegistrationsCount: number;
  refundedRegistrationsCount: number;
}

const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

/**
 * Validates formal Indian Unified Payments Interface (UPI) Virtual Payment Address (VPA) structure.
 * e.g. clubname@okhdfcbank, gdsc@axisbank, society@upi
 */
export function isValidUpiId(upiId: string): boolean {
  if (!upiId || typeof upiId !== 'string') return false;
  return UPI_REGEX.test(upiId.trim());
}

/**
 * Generates an official NPCI-compliant UPI Deep-Link URI for QR codes and mobile app routing.
 * Format: upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...
 */
export function buildUpiPaymentUri({
  upiId,
  payeeName,
  amount,
  transactionNote,
  transactionRef,
}: {
  upiId: string;
  payeeName: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
}): string {
  const cleanUpi = upiId.trim();
  const cleanName = encodeURIComponent(payeeName.trim());
  const formattedAmount = Number(amount).toFixed(2);
  const note = encodeURIComponent((transactionNote || 'CampusConnect Registration').substring(0, 50));
  const tr = transactionRef ? `&tr=${encodeURIComponent(transactionRef)}` : '';

  return `upi://pay?pa=${cleanUpi}&pn=${cleanName}&am=${formattedAmount}&cu=INR&tn=${note}${tr}`;
}

export interface ClubDirectFinancialSummary {
  totalRegistrations: number;
  successfulPayments: number;
  pendingVerifications: number;
  rejectedPayments: number;
  totalAmountReceived: number; // Gross confirmed UPI receipts
  totalCancelled: number;
  totalRefundsIssued: number; // Gross confirmed UPI refunds
  pendingRefunds: number;
  failedRefunds: number;
  netEventRevenue: number; // totalAmountReceived - totalRefundsIssued
}

/**
 * Computes direct peer-to-peer club financial summary without third-party platform split deductions.
 */
export function calculateClubDirectFinancialSummary({
  registrations = [],
  refunds = [],
}: {
  registrations: Array<{ payment_status?: string; amount?: number; status?: string }>;
  refunds?: Array<{ status?: string; amount?: number }>;
}): ClubDirectFinancialSummary {
  const totalRegistrations = registrations.length;
  const successfulPayments = registrations.filter(
    (r) => r.payment_status === 'paid'
  ).length;
  const pendingVerifications = registrations.filter(
    (r) => r.payment_status === 'pending_verification' || r.payment_status === 'pending'
  ).length;
  const rejectedPayments = registrations.filter(
    (r) => r.payment_status === 'rejected' || r.payment_status === 'failed'
  ).length;

  const totalAmountReceived = registrations
    .filter((r) => r.payment_status === 'paid')
    .reduce((acc, r) => acc + (Number(r.amount) || 0), 0);

  const totalCancelled = registrations.filter(
    (r) => r.status === 'cancelled'
  ).length;

  const totalRefundsIssued = refunds
    .filter((rf) => rf.status === 'successful' || rf.status === 'processed')
    .reduce((acc, rf) => acc + (Number(rf.amount) || 0), 0);

  const pendingRefunds = refunds
    .filter((rf) => rf.status === 'pending' || rf.status === 'processing')
    .reduce((acc, rf) => acc + (Number(rf.amount) || 0), 0);

  const failedRefunds = refunds.filter((rf) => rf.status === 'failed').length;

  const netEventRevenue = Math.max(0, totalAmountReceived - totalRefundsIssued);

  return {
    totalRegistrations,
    successfulPayments,
    pendingVerifications,
    rejectedPayments,
    totalAmountReceived,
    totalCancelled,
    totalRefundsIssued,
    pendingRefunds,
    failedRefunds,
    netEventRevenue,
  };
}

/**
 * Parses club UPI details and settlements, reading native columns or fallback embedded metadata in description.
 */
export function parseClubFinancials(org: any): {
  upiDetails: ClubUpiDetails | null;
  settlements: ClubSettlementRecord[];
  cleanDescription: string;
} {
  if (!org) {
    return { upiDetails: null, settlements: [], cleanDescription: '' };
  }

  let upiDetails: ClubUpiDetails | null = null;
  let settlements: ClubSettlementRecord[] = [];
  const rawDesc = org.description || '';
  let cleanDescription = rawDesc;

  // Check fallback embedded metadata
  if (rawDesc.includes('<!--cc_finance:')) {
    try {
      const match = rawDesc.match(/<!--cc_finance:([\s\S]*?)-->/);
      if (match && match[1]) {
        const meta = JSON.parse(match[1]);
        if (meta.upi) upiDetails = meta.upi;
        if (Array.isArray(meta.settlements)) settlements = meta.settlements;
      }
      cleanDescription = rawDesc.replace(/<!--cc_finance:[\s\S]*?-->\s*/, '').trim();
    } catch {
      cleanDescription = rawDesc;
    }
  }

  return { upiDetails, settlements, cleanDescription };
}

/**
 * Serializes club financial metadata into organization description as bulletproof fallback.
 */
export function serializeClubFinancialsFallback(
  visibleText: string,
  meta: {
    upi?: ClubUpiDetails | null;
    settlements?: ClubSettlementRecord[];
  }
): string {
  const metaString = JSON.stringify({
    upi: meta.upi || null,
    settlements: meta.settlements || [],
  });

  const baseText = visibleText.replace(/<!--cc_finance:[\s\S]*?-->\s*/, '').trim();
  return `<!--cc_finance:${metaString}-->\n${baseText}`;
}

/**
 * Computes consolidated financial analytics for an organization or across campus clubs.
 */
export function calculateClubFinancialSummary({
  paidRegistrations,
  refundRecords = [],
  completedSettlements = [],
  platformFeePercent = 2.0, // 2% platform fee
}: {
  paidRegistrations: Array<{ amount: number }>;
  refundRecords?: Array<{ amount: number; status: string }>;
  completedSettlements?: Array<{ amount: number }>;
  platformFeePercent?: number;
}): ClubFinancialSummary {
  const grossCollected = paidRegistrations.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
  const totalRefunds = refundRecords
    .filter((rf) => rf.status === 'successful' || rf.status === 'processed')
    .reduce((acc, rf) => acc + (Number(rf.amount) || 0), 0);

  const netRevenue = Math.max(0, grossCollected - totalRefunds);
  const platformFee = Math.round((grossCollected * platformFeePercent) / 100);
  const netPayableToClub = Math.max(0, netRevenue - platformFee);

  const settledAmount = completedSettlements.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
  const pendingSettlementBalance = Math.max(0, netPayableToClub - settledAmount);

  return {
    grossCollected,
    totalRefunds,
    netRevenue,
    platformFee,
    netPayableToClub,
    settledAmount,
    pendingSettlementBalance,
    paidRegistrationsCount: paidRegistrations.length,
    refundedRegistrationsCount: refundRecords.filter((rf) => rf.status === 'successful').length,
  };
}
