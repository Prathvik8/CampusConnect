'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { hashTicketToken } from '@/lib/tickets';
import { isEventCompleted } from '@/lib/eventOperationsHelper';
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
      .select('id, event_id, status, ticket_token_hash, user_id, profiles(full_name)')
      .eq('id', targetRegId)
      .maybeSingle();
    if (reg) {
      targetReg = reg;
      targetHash = reg.ticket_token_hash;
    }
  }

  // Case E: Raw ticket token string (hash it directly)
  if (!targetHash) {
    const computedHash = hashTicketToken(trimmed);
    const { data: reg } = await adminClient
      .from('registrations')
      .select('id, event_id, status, ticket_token_hash, user_id, profiles(full_name)')
      .eq('ticket_token_hash', computedHash)
      .maybeSingle();
    if (reg) {
      targetReg = reg;
      targetHash = computedHash;
    }
  }

  // Case F: Pass # prefix or 8-character ID snippet
  if (!targetReg) {
    const cleanToken = trimmed.replace(/^pass\s*#?/i, '').trim();
    if (cleanToken.length >= 8) {
      const { data: eventRegs } = await adminClient
        .from('registrations')
        .select('id, event_id, status, ticket_token_hash, user_id, profiles(full_name)')
        .eq('event_id', eventId);
      const match = eventRegs?.find((r) => r.id.toLowerCase().startsWith(cleanToken.toLowerCase()));
      if (match) {
        targetReg = match;
        targetHash = match.ticket_token_hash;
      }
    }
  }

  if (!targetHash && !targetReg) {
    return {
      success: false,
      code: 'invalid_token',
      message: 'Unrecognized ticket format or QR code.',
    };
  }

  // Revocation gate guard: Immediately reject cancelled passes
  if (
    (targetHash && targetHash.startsWith('cc_cancelled_')) ||
    (targetReg && targetReg.status === 'cancelled') ||
    (targetReg?.ticket_token_hash && targetReg.ticket_token_hash.startsWith('cc_cancelled_'))
  ) {
    return {
      success: false,
      code: 'ticket_cancelled',
      message: 'Admission Denied: Pass was cancelled. This ticket has been permanently revoked and cannot be admitted at the gate.',
      participantName: (targetReg?.profiles as any)?.full_name || 'Participant',
      registrationId: targetReg?.id,
    };
  }

  // Event completion gate guard: reject admission for completed/concluded events
  const { data: eventRow } = await adminClient
    .from('events')
    .select('id, status, starts_at, ends_at')
    .eq('id', eventId)
    .maybeSingle();

  if (eventRow && isEventCompleted(eventRow)) {
    return {
      success: false,
      code: 'event_completed',
      message: 'Admission Denied: This event has concluded. Gate entry is closed.',
      participantName: (targetReg?.profiles as any)?.full_name || 'Participant',
      registrationId: targetReg?.id,
    };
  }

  // First try the atomic PostgreSQL function with admin privileges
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
        participantName: result.participant_name,
        checkedInAt: result.checked_in_at,
        registrationId: result.registration_id,
      };
    }
  } catch (err) {
    console.warn('RPC checkin failed, falling back to atomic direct verification:', err);
  }

  // Fallback direct checkin verification
  if (!targetReg) {
    const { data: reg } = await adminClient
      .from('registrations')
      .select('id, event_id, status, ticket_token_hash, user_id, profiles(full_name)')
      .eq('ticket_token_hash', targetHash)
      .maybeSingle();
    targetReg = reg;
  }

  if (!targetReg) {
    return {
      success: false,
      code: 'invalid_token',
      message: 'Ticket token is invalid or unrecognized in registrations.',
    };
  }

  if (targetReg.event_id !== eventId) {
    return {
      success: false,
      code: 'wrong_event',
      message: 'This ticket is registered for a different campus event.',
    };
  }

  if (targetReg.status === 'cancelled') {
    return {
      success: false,
      code: 'ticket_cancelled',
      message: 'This registration has been cancelled.',
    };
  }

  // Check if already checked in
  const { data: existingCheckin } = await adminClient
    .from('event_checkins')
    .select('id, checked_in_at, gate_name')
    .eq('registration_id', targetReg.id)
    .maybeSingle();

  const participantName = (targetReg.profiles as any)?.full_name || 'Participant';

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

  // Insert check-in record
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
