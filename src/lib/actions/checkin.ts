'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { hashTicketToken } from '@/lib/tickets';
import {
  getEffectiveRegistrationStatus,
  getRegistrationPaymentDetails,
  isEventCompleted,
  parseEventOperations,
} from '@/lib/eventOperationsHelper';
import { revalidatePath } from 'next/cache';

export interface CheckinResult {
  success: boolean;
  code: string;
  message: string;
  participantName?: string;
  checkedInAt?: string;
  registrationId?: string;
}

export async function processTicketCheckinAction(
  eventId: string,
  rawTicketPayload: string,
  gateName: string = 'Main Gate'
): Promise<CheckinResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      code: 'unauthorized',
      message: 'Authentication required. Organizer credentials needed to check in tickets.',
    };
  }

  const adminClient = createAdminClient();

  // 1. Fetch event and caller authorization in parallel
  const [{ data: eventRow }, { data: profile }] = await Promise.all([
    adminClient
      .from('events')
      .select('id, organization_id, created_by, status, starts_at, ends_at, description, is_paid, price')
      .eq('id', eventId)
      .maybeSingle(),
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
  ]);

  if (!eventRow) {
    return {
      success: false,
      code: 'invalid_event',
      message: 'Event not found.',
    };
  }

  const isAdmin = profile?.role === 'admin';
  if (profile?.role === 'participant') {
    return {
      success: false,
      code: 'forbidden',
      message: 'Forbidden: Only authorized club organizers or administrators can scan tickets.',
    };
  }

  if (!isAdmin) {
    const [{ data: membership }, { data: orgRow }] = await Promise.all([
      adminClient
        .from('organization_members')
        .select('role, status')
        .eq('organization_id', eventRow.organization_id)
        .eq('user_id', user.id)
        .maybeSingle(),
      adminClient
        .from('organizations')
        .select('status')
        .eq('id', eventRow.organization_id)
        .maybeSingle(),
    ]);

    if (orgRow?.status === 'suspended' || orgRow?.status === 'deleted') {
      return {
        success: false,
        code: 'forbidden',
        message: 'Forbidden: Host club is suspended or inactive.',
      };
    }

    const isAuthorizedMember = Boolean(membership && membership.status !== 'suspended');
    if (!isAuthorizedMember && eventRow.created_by !== user.id) {
      return {
        success: false,
        code: 'forbidden',
        message: 'Forbidden: You are not an authorized gate scanner for this club event.',
      };
    }
  }

  // Event status & completion gate guard
  if (eventRow.status === 'cancelled') {
    return {
      success: false,
      code: 'event_cancelled',
      message: 'Admission Denied: This event has been cancelled.',
    };
  }

  if (isEventCompleted(eventRow)) {
    return {
      success: false,
      code: 'event_completed',
      message: 'Admission Denied: This event has concluded. Gate entry is closed.',
    };
  }

  const trimmed = rawTicketPayload.trim();
  let targetHash = '';
  let targetRegId = '';

  // Case A: JSON payload { regId: "...", hash: "..." }
  try {
    const parsed = JSON.parse(trimmed);
    targetRegId = parsed.regId || parsed.registrationId || parsed.registration_id || parsed.id || parsed.reg_id || '';
    if (parsed.ticket_token_hash && typeof parsed.ticket_token_hash === 'string' && parsed.ticket_token_hash.length === 64) {
      targetHash = parsed.ticket_token_hash;
    }
  } catch {
    // Not a JSON string, proceed with other formats
  }

  // Case B: URL format containing registration ID (e.g. /tickets/uuid or https://.../tickets/uuid)
  if (!targetRegId && trimmed.includes('/tickets/')) {
    const parts = trimmed.split('/tickets/');
    const potentialId = parts[1]?.split(/[?#/]/)[0];
    if (potentialId) {
      targetRegId = potentialId;
    }
  }

  // Case C: Raw UUID of registration
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!targetRegId && uuidRegex.test(trimmed)) {
    targetRegId = trimmed;
  }

  // Case D: Find registration if we have targetRegId
  let targetReg: any = null;
  if (targetRegId) {
    const { data: reg } = await adminClient
      .from('registrations')
      .select('*, profiles(full_name)')
      .eq('id', targetRegId)
      .maybeSingle();
    if (reg) {
      targetReg = reg;
      targetHash = reg.ticket_token_hash;
    }
  }

  // Case E: Raw ticket token string (hash it directly)
  if (!targetReg && !targetHash) {
    const computedHash = hashTicketToken(trimmed);
    const { data: reg } = await adminClient
      .from('registrations')
      .select('*, profiles(full_name)')
      .eq('ticket_token_hash', computedHash)
      .maybeSingle();
    if (reg) {
      targetReg = reg;
      targetHash = computedHash;
    }
  }

  // Case F: Direct token hash lookup (if JSON payload passed ticket_token_hash)
  if (!targetReg && targetHash) {
    const { data: reg } = await adminClient
      .from('registrations')
      .select('*, profiles(full_name)')
      .eq('ticket_token_hash', targetHash)
      .maybeSingle();
    if (reg) {
      targetReg = reg;
    }
  }

  // Case G: Pass # prefix or 8-character ID snippet scoped to this event
  if (!targetReg) {
    const cleanToken = trimmed.replace(/^pass\s*#?/i, '').trim();
    if (cleanToken.length >= 8) {
      const { data: eventRegs } = await adminClient
        .from('registrations')
        .select('*, profiles(full_name)')
        .eq('event_id', eventId);
      const match = eventRegs?.find((r) => r.id.toLowerCase().startsWith(cleanToken.toLowerCase()));
      if (match) {
        targetReg = match;
        targetHash = match.ticket_token_hash;
      }
    }
  }

  if (!targetReg || !targetHash) {
    return {
      success: false,
      code: 'invalid_token',
      message: 'Unrecognized ticket format or invalid QR pass.',
    };
  }

  const participantName = (targetReg.profiles as any)?.full_name || 'Participant';

  // Cross-event & cross-club isolation guard
  if (targetReg.event_id !== eventId) {
    return {
      success: false,
      code: 'wrong_event',
      message: 'Admission Denied: This ticket belongs to a different event or club.',
      participantName,
      registrationId: targetReg.id,
    };
  }

  // Status, waitlist & revocation guards
  const effectiveStatus = getEffectiveRegistrationStatus(targetReg);
  if (
    effectiveStatus === 'cancelled' ||
    targetReg.status === 'cancelled' ||
    (typeof targetReg.ticket_token_hash === 'string' &&
      targetReg.ticket_token_hash.startsWith('cc_cancelled_'))
  ) {
    return {
      success: false,
      code: 'ticket_cancelled',
      message:
        'Admission Denied: Pass was cancelled or payment was not completed. This ticket is invalid at entry gates.',
      participantName,
      registrationId: targetReg.id,
    };
  }

  if (effectiveStatus === 'waitlisted') {
    return {
      success: false,
      code: 'waitlisted',
      message: 'Admission Denied: Attendee is on the waitlist and does not hold a confirmed seat.',
      participantName,
      registrationId: targetReg.id,
    };
  }

  // Strict paid-ticket verification guard
  const eventOps = parseEventOperations(eventRow);
  const isPaidEvent = Boolean(eventRow.is_paid || eventOps.is_paid);
  if (isPaidEvent && eventOps.price > 0) {
    const paymentDetails = getRegistrationPaymentDetails(targetReg, eventRow);
    if (paymentDetails.payment_status !== 'paid') {
      return {
        success: false,
        code: 'payment_pending',
        message: 'Admission Denied: Payment has not been verified for this paid event.',
        participantName,
        registrationId: targetReg.id,
      };
    }
  }

  // Duplicate check-in guard + Atomic check-in (RPC with resilient direct fallback)
  try {
    const { data: rpcData, error: rpcError } = await adminClient.rpc('validate_and_checkin_ticket', {
      p_event_id: eventId,
      p_ticket_token_hash: targetHash,
      p_checked_in_by: user.id,
      p_gate_name: gateName,
    });

    if (!rpcError && rpcData && rpcData.length > 0) {
      const result = rpcData[0];
      revalidatePath(`/check-in/${eventId}`);
      revalidatePath(`/dashboard/events/${eventId}`);
      revalidatePath('/club/dashboard');
      revalidatePath('/dashboard');
      revalidatePath('/dashboard/analytics');
      revalidatePath('/admin/dashboard');

      return {
        success: result.success,
        code: result.code,
        message: result.message,
        participantName: result.participant_name || participantName,
        checkedInAt: result.checked_in_at,
        registrationId: result.registration_id || targetReg.id,
      };
    }
  } catch (err) {
    console.warn('RPC checkin failed, falling back to atomic direct verification:', err);
  }

  // Fallback atomic verification
  const { data: existingCheckin } = await adminClient
    .from('event_checkins')
    .select('id, checked_in_at, gate_name')
    .eq('registration_id', targetReg.id)
    .maybeSingle();

  if (existingCheckin) {
    return {
      success: false,
      code: 'already_checked_in',
      message: 'Ticket was already checked in.',
      registrationId: targetReg.id,
      participantName,
      checkedInAt: existingCheckin.checked_in_at,
    };
  }

  const checkinTime = new Date().toISOString();
  const { error: insErr } = await adminClient
    .from('event_checkins')
    .insert({
      registration_id: targetReg.id,
      checked_in_by: user.id,
      checked_in_at: checkinTime,
      gate_name: gateName,
    });

  if (insErr) {
    if (insErr.code === '23505') {
      return {
        success: false,
        code: 'already_checked_in',
        message: 'Ticket was already checked in.',
        registrationId: targetReg.id,
        participantName,
      };
    }
    console.error('Direct checkin insert failed:', insErr);
    return {
      success: false,
      code: 'server_error',
      message: insErr.message || 'Failed to record check-in.',
    };
  }

  revalidatePath(`/check-in/${eventId}`);
  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath('/club/dashboard');
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/analytics');
  revalidatePath('/admin/dashboard');

  return {
    success: true,
    code: 'checked_in',
    message: 'Check-in confirmed.',
    registrationId: targetReg.id,
    participantName,
    checkedInAt: checkinTime,
  };
}
