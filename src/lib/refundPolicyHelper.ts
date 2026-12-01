export type RefundPolicyType = 'full' | 'partial' | 'no_refund' | 'time_based';

export interface TimeBasedRefundRule {
  hours_before: number;
  percentage: number;
}

export interface RefundPolicy {
  type: RefundPolicyType;
  refund_percentage: number; // 0 to 100
  cancellation_deadline_hours: number; // e.g. 24 hours before start
  time_based_rules?: TimeBasedRefundRule[];
  description?: string;
}

export const DEFAULT_REFUND_POLICY: RefundPolicy = {
  type: 'full',
  refund_percentage: 100,
  cancellation_deadline_hours: 24,
  time_based_rules: [
    { hours_before: 48, percentage: 100 },
    { hours_before: 24, percentage: 50 },
  ],
  description: '100% full refund available up to 24 hours before event starts.',
};

/**
 * Returns a human-friendly label and description for an event's refund policy.
 */
export function formatRefundPolicy(policy?: RefundPolicy | null): {
  label: string;
  badge: string;
  summary: string;
} {
  if (!policy) {
    return {
      label: 'Full Refund Policy',
      badge: '100% Refundable',
      summary: '100% refund available up to 24 hours before event starts.',
    };
  }

  switch (policy.type) {
    case 'no_refund':
      return {
        label: 'Non-Refundable',
        badge: 'No Refunds',
        summary: 'Registrations are final and strictly non-refundable upon cancellation.',
      };
    case 'partial':
      return {
        label: `Partial Refund (${policy.refund_percentage || 50}%)`,
        badge: `${policy.refund_percentage || 50}% Refundable`,
        summary: `${policy.refund_percentage || 50}% refund available up to ${policy.cancellation_deadline_hours || 24} hours before event begins.`,
      };
    case 'time_based':
      return {
        label: 'Tiered Time-Based Policy',
        badge: 'Tiered Refund',
        summary: 'Refund percentage scales dynamically based on how early you cancel before event kickoff.',
      };
    case 'full':
    default:
      return {
        label: 'Full Refund Policy',
        badge: '100% Refundable',
        summary: `100% refund available up to ${policy.cancellation_deadline_hours || 24} hours before event starts.`,
      };
  }
}

export interface RefundCalculationResult {
  isEligible: boolean;
  refundPercentage: number;
  refundAmount: number;
  nonRefundableAmount: number;
  originalAmount: number;
  explanation: string;
  policyType: RefundPolicyType;
  policySnapshot: RefundPolicy;
}

/**
 * Calculates the exact refund amount applicable according to the policy snapshot
 * saved when the attendee registered, comparing against current time or event start time.
 */
export function calculateApplicableRefund({
  policy,
  eventStartsAt,
  amountPaid,
  cancellationDate = new Date(),
}: {
  policy?: RefundPolicy | null;
  eventStartsAt: string | Date;
  amountPaid: number;
  cancellationDate?: string | Date;
}): RefundCalculationResult {
  const activePolicy: RefundPolicy = policy || DEFAULT_REFUND_POLICY;
  const originalAmount = Math.max(0, Number(amountPaid) || 0);

  // If free event, no refund is applicable
  if (originalAmount <= 0) {
    return {
      isEligible: false,
      refundPercentage: 0,
      refundAmount: 0,
      nonRefundableAmount: 0,
      originalAmount: 0,
      explanation: 'Free registration pass — no monetary refund required.',
      policyType: activePolicy.type,
      policySnapshot: activePolicy,
    };
  }

  const cancelTime = new Date(cancellationDate).getTime();
  const startTime = new Date(eventStartsAt).getTime();
  const hoursUntilStart = (startTime - cancelTime) / (1000 * 60 * 60);

  // If event has already started or completed
  if (hoursUntilStart <= 0) {
    return {
      isEligible: false,
      refundPercentage: 0,
      refundAmount: 0,
      nonRefundableAmount: originalAmount,
      originalAmount,
      explanation: 'Event has already commenced or concluded; refund window is closed.',
      policyType: activePolicy.type,
      policySnapshot: activePolicy,
    };
  }

  // Handle No Refund policy
  if (activePolicy.type === 'no_refund' || activePolicy.refund_percentage <= 0) {
    return {
      isEligible: false,
      refundPercentage: 0,
      refundAmount: 0,
      nonRefundableAmount: originalAmount,
      originalAmount,
      explanation: 'This event operates under a strict non-refundable policy.',
      policyType: 'no_refund',
      policySnapshot: activePolicy,
    };
  }

  // Handle Time-Based Tiered policy
  if (activePolicy.type === 'time_based' && activePolicy.time_based_rules && activePolicy.time_based_rules.length > 0) {
    // Sort rules by hours_before descending (e.g. 48h before -> 100%, 24h before -> 50%)
    const sortedRules = [...activePolicy.time_based_rules].sort((a, b) => b.hours_before - a.hours_before);
    let matchedPercentage = 0;
    let matchedRule: TimeBasedRefundRule | null = null;

    for (const rule of sortedRules) {
      if (hoursUntilStart >= rule.hours_before) {
        matchedPercentage = rule.percentage;
        matchedRule = rule;
        break;
      }
    }

    if (matchedPercentage <= 0) {
      return {
        isEligible: false,
        refundPercentage: 0,
        refundAmount: 0,
        nonRefundableAmount: originalAmount,
        originalAmount,
        explanation: `Cancelled less than ${sortedRules[sortedRules.length - 1].hours_before} hours before event; no refund eligible under tiered policy.`,
        policyType: 'time_based',
        policySnapshot: activePolicy,
      };
    }

    const calculatedRefund = Math.min(originalAmount, Math.round((originalAmount * matchedPercentage) / 100));
    return {
      isEligible: calculatedRefund > 0,
      refundPercentage: matchedPercentage,
      refundAmount: calculatedRefund,
      nonRefundableAmount: originalAmount - calculatedRefund,
      originalAmount,
      explanation: `Cancelled ${Math.floor(hoursUntilStart)}h before start (>= ${matchedRule?.hours_before}h tier), unlocking ${matchedPercentage}% refund.`,
      policyType: 'time_based',
      policySnapshot: activePolicy,
    };
  }

  // Check cancellation deadline hours for Full / Partial
  const deadlineHours = activePolicy.cancellation_deadline_hours || 0;
  if (deadlineHours > 0 && hoursUntilStart < deadlineHours) {
    return {
      isEligible: false,
      refundPercentage: 0,
      refundAmount: 0,
      nonRefundableAmount: originalAmount,
      originalAmount,
      explanation: `Cancellation deadline exceeded (${deadlineHours} hours before event kickoff).`,
      policyType: activePolicy.type,
      policySnapshot: activePolicy,
    };
  }

  // Calculate percentage refund
  const percentage = Math.min(100, Math.max(0, activePolicy.refund_percentage));
  const calculatedRefund = Math.min(originalAmount, Math.round((originalAmount * percentage) / 100));

  return {
    isEligible: calculatedRefund > 0,
    refundPercentage: percentage,
    refundAmount: calculatedRefund,
    nonRefundableAmount: originalAmount - calculatedRefund,
    originalAmount,
    explanation:
      percentage === 100
        ? 'Full 100% refund eligible within open cancellation window.'
        : `Partial ${percentage}% refund eligible according to event organizer policy.`,
    policyType: activePolicy.type,
    policySnapshot: activePolicy,
  };
}
