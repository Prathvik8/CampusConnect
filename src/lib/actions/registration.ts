'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateTicketToken, hashTicketToken } from '@/lib/tickets';
import { registrationSchema } from '@/lib/validations';
import {
  getEffectiveRegistrationStatus,
  createWaitlistTokenHash,
  getWaitlistQueuePosition,
  parseFullRegistrationResponses,
  getRegistrationWindowState,
  parseEventOperations,
} from '@/lib/eventOperationsHelper';
import {
  sendRegistrationConfirmationEmail,
  sendWaitlistPromotionEmail,
} from '@/lib/email';
import { formatDate } from '@/lib/utils';
import { revalidatePath, updateTag } from 'next/cache';

export interface RegistrationResult {
  success: boolean;
  message: string;
  registrationId?: string;
  ticketToken?: string;
  status?: 'registered' | 'waitlisted';
  queuePosition?: number;
}

export interface CancellationResult {
  success: boolean;
  message: string;
  promotedRegistrationId?: string;
}

function revalidateAllEventPaths(eventId: string) {
  updateTag('events');
  revalidatePath('/');
  revalidatePath(`/events/${eventId}`);
  revalidatePath('/events');
  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath(`/check-in/${eventId}`);
  revalidatePath('/club/dashboard');
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/registrations');
  revalidatePath('/dashboard/analytics');
  revalidatePath('/participant/dashboard');
  revalidatePath('/admin/dashboard');
}

export async function registerForEventAction(formData: FormData): Promise<RegistrationResult> {
  const eventId = (formData.get('eventId') as string)?.trim();

  if (!eventId) {
    return { success: false, message: 'Invalid event parameter: missing event ID.' };
  }

  // Parse custom responses if provided
  let customResponses: Record<string, any> = {};
  const customResponsesRaw = formData.get('customResponses') as string;
  if (customResponsesRaw) {
    try {
      customResponses = JSON.parse(customResponsesRaw);
    } catch {
      customResponses = {};
    }
  }

  // Validate format (accept UUID or non-empty ID)
  const validation = registrationSchema.safeParse({ event_id: eventId, custom_responses: customResponses });
  if (!validation.success) {
    if (!/^[0-9a-fA-F-]{10,}$/.test(eventId)) {
      return { success: false, message: `Invalid event parameter format: ${eventId}` };
    }
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      message: 'Authentication required. Please sign in to claim a pass.',
    };
  }

  // Ensure only student participants can claim attendee passes
  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from('profiles')
    .select('full_name, role, email')
    .eq('id', user.id)
    .single();

  if (profile?.role === 'club' || profile?.role === 'admin') {
    return {
      success: false,
      message: 'Club organizers and administrators cannot claim attendee passes. Please log in with a student participant account.',
    };
  }

  // Generate unique random token and compute hash
  const rawToken = generateTicketToken();
  const tokenHash = hashTicketToken(rawToken);

  // 1. Fetch event
  const { data: event, error: eventErr } = await adminClient
    .from('events')
    .select('*, organizations(name)')
    .eq('id', eventId)
    .single();

  if (eventErr || !event) {
    return { success: false, message: 'Event does not exist.' };
  }

  if (event.status !== 'published') {
    return { success: false, message: 'Event is not open for registration.' };
  }

  const regWindow = getRegistrationWindowState(event);
  if (regWindow.isClosed) {
    return { success: false, message: regWindow.reason || 'Registration is closed.' };
  }

  const eventOps = parseEventOperations(event);
  const isPaidEvent = Boolean((event as any).is_paid || eventOps.is_paid) && eventOps.price > 0;

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const orgName = (event as any).organizations?.name || 'Campus Club';
  const studentEmail = profile?.email || user.email || '';
  const studentName = profile?.full_name || 'Participant';

  // 2. Fetch existing registrations for this event (resilient to schema cache)
  let allEventRegs: any[] = [];
  const { data: regsWithCustom, error: regCustomErr } = await adminClient
    .from('registrations')
    .select('id, user_id, status, ticket_token_hash, registered_at, created_at, custom_responses')
    .eq('event_id', eventId);

  if (regCustomErr || !regsWithCustom) {
    const { data: regsFallback } = await adminClient
      .from('registrations')
      .select('id, user_id, status, ticket_token_hash, registered_at, created_at')
      .eq('event_id', eventId);
    allEventRegs = regsFallback || [];
  } else {
    allEventRegs = regsWithCustom;
  }

  const existingReg = allEventRegs?.find((r) => r.user_id === user.id);

  if (existingReg) {
    const effStatus = getEffectiveRegistrationStatus(existingReg);
    if (effStatus === 'registered') {
      return {
        success: true,
        message: 'You already have an active registration pass for this event.',
        registrationId: existingReg.id,
        status: 'registered',
      };
    }
    if (effStatus === 'waitlisted') {
      const position = getWaitlistQueuePosition(allEventRegs || [], existingReg.id);
      return {
        success: true,
        message: `You are currently on the waitlist for this event (Position #${position}).`,
        registrationId: existingReg.id,
        status: 'waitlisted',
        queuePosition: position,
      };
    }
  }

  // 3. Check active capacity limit
  const activeConfirmed = (allEventRegs || []).filter(
    (r) => getEffectiveRegistrationStatus(r) === 'registered'
  );
  const isAtCapacity = activeConfirmed.length >= event.capacity;

  if (isAtCapacity) {
    // Capacity reached -> Put student on Waitlist!
    const waitlistHash = createWaitlistTokenHash(tokenHash, customResponses);

    let waitlistRegId: string | null = null;

    if (existingReg) {
      // Reactivate cancelled registration onto waitlist
      const { data: updated, error: updateErr } = await adminClient
        .from('registrations')
        .update({
          status: 'waitlisted',
          ticket_token_hash: tokenHash,
          registered_at: new Date().toISOString(),
          cancelled_at: null,
          custom_responses: customResponses as any,
        } as any)
        .eq('id', existingReg.id)
        .select('id')
        .single();

      if (updateErr) {
        // Fallback for check constraint before migration 004
        const { data: fbUpdated } = await adminClient
          .from('registrations')
          .update({
            status: 'cancelled',
            ticket_token_hash: waitlistHash,
            registered_at: new Date().toISOString(),
            cancelled_at: null,
          })
          .eq('id', existingReg.id)
          .select('id')
          .single();
        waitlistRegId = fbUpdated?.id || existingReg.id;
      } else {
        waitlistRegId = updated.id;
      }
    } else {
      // Insert new waitlist registration
      const { data: newWaitlist, error: insertErr } = await adminClient
        .from('registrations')
        .insert({
          event_id: eventId,
          user_id: user.id,
          ticket_token_hash: tokenHash,
          status: 'waitlisted',
          registered_at: new Date().toISOString(),
          custom_responses: customResponses as any,
        } as any)
        .select('id')
        .single();

      if (insertErr) {
        // Fallback for check constraint before migration 004
        const { data: fbNew, error: fbErr } = await adminClient
          .from('registrations')
          .insert({
            event_id: eventId,
            user_id: user.id,
            ticket_token_hash: waitlistHash,
            status: 'cancelled',
            registered_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        if (fbErr) {
          return { success: false, message: fbErr.message || 'Failed to join waitlist.' };
        }
        waitlistRegId = fbNew.id;
      } else {
        waitlistRegId = newWaitlist.id;
      }
    }

    // Calculate queue position
    const waitlistedCount = (allEventRegs || []).filter(
      (r) => getEffectiveRegistrationStatus(r) === 'waitlisted'
    ).length;
    const queuePosition = waitlistedCount + 1;

    // Dispatch automated confirmation email
    if (studentEmail && waitlistRegId) {
      await sendRegistrationConfirmationEmail({
        to: studentEmail,
        studentName,
        eventTitle: event.title,
        organizationName: orgName,
        startsAt: formatDate(event.starts_at),
        venue: event.venue,
        ticketUrl: `${siteUrl}/tickets/${waitlistRegId}`,
        isWaitlisted: true,
        queuePosition,
      });
    }

    revalidateAllEventPaths(eventId);

    return {
      success: true,
      message: `Event capacity is full. You have joined the official waitlist (Queue Position #${queuePosition})!`,
      registrationId: waitlistRegId || undefined,
      status: 'waitlisted',
      queuePosition,
    };
  }

  // 4. Block free-registration bypass on paid events when seats are available
  if (isPaidEvent) {
    return {
      success: false,
      message: 'This is a paid event. Please complete payment via Razorpay checkout to confirm your seat.',
    };
  }

  // Seats available -> Confirmed Registration (Free Event)
  let confirmedRegId: string | null = null;

  if (existingReg) {
    const { data: updated, error: updateErr } = await adminClient
      .from('registrations')
      .update({
        status: 'registered',
        ticket_token_hash: tokenHash,
        registered_at: new Date().toISOString(),
        cancelled_at: null,
        custom_responses: customResponses as any,
      } as any)
      .eq('id', existingReg.id)
      .select('id')
      .single();

    if (updateErr) {
      // Fallback if custom_responses column not yet added
      const { data: fbUpdated, error: fbErr } = await adminClient
        .from('registrations')
        .update({
          status: 'registered',
          ticket_token_hash: tokenHash,
          registered_at: new Date().toISOString(),
          cancelled_at: null,
        })
        .eq('id', existingReg.id)
        .select('id')
        .single();

      if (fbErr) {
        return { success: false, message: fbErr.message || 'Failed to reactivate registration.' };
      }
      confirmedRegId = fbUpdated.id;
    } else {
      confirmedRegId = updated.id;
    }
  } else {
    const { data: newReg, error: insertErr } = await adminClient
      .from('registrations')
      .insert({
        event_id: eventId,
        user_id: user.id,
        ticket_token_hash: tokenHash,
        status: 'registered',
        registered_at: new Date().toISOString(),
        custom_responses: customResponses as any,
      } as any)
      .select('id')
      .single();

    if (insertErr) {
      // Fallback if custom_responses column not yet added
      const { data: fbNew, error: fbErr } = await adminClient
        .from('registrations')
        .insert({
          event_id: eventId,
          user_id: user.id,
          ticket_token_hash: tokenHash,
          status: 'registered',
          registered_at: new Date().toISOString(),
        })
        .select('id')
        .single();

      if (fbErr) {
        return { success: false, message: fbErr.message || 'Failed to complete registration.' };
      }
      confirmedRegId = fbNew.id;
    } else {
      confirmedRegId = newReg.id;
    }
  }

  // Dispatch automated confirmation email
  if (studentEmail && confirmedRegId) {
    await sendRegistrationConfirmationEmail({
      to: studentEmail,
      studentName,
      eventTitle: event.title,
      organizationName: orgName,
      startsAt: formatDate(event.starts_at),
      venue: event.venue,
      ticketUrl: `${siteUrl}/tickets/${confirmedRegId}`,
      isWaitlisted: false,
    });
  }

  revalidateAllEventPaths(eventId);

  return {
    success: true,
    message: 'Registration confirmed! Your admission pass is ready.',
    registrationId: confirmedRegId || undefined,
    ticketToken: rawToken,
    status: 'registered',
  };
}

/**
 * Cancels an event registration and automatically moves the first waitlisted
 * user to "registered" status, generating their ticket and dispatching an email!
 */
export async function cancelRegistrationAction(registrationId: string): Promise<CancellationResult> {
  if (!registrationId) {
    return { success: false, message: 'Invalid registration ID.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, message: 'Authentication required.' };
  }

  const adminClient = createAdminClient();

  // 1. Fetch registration with event context
  const { data: reg, error: regErr } = await adminClient
    .from('registrations')
    .select('id, event_id, user_id, status, ticket_token_hash, events(organization_id, created_by)')
    .eq('id', registrationId)
    .single();

  if (regErr || !reg) {
    return { success: false, message: 'Registration record not found.' };
  }

  const { data: profile } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  const isOwner = reg.user_id === user.id;
  const isAdmin = profile?.role === 'admin';
  let isClubAuthorized = false;

  if (!isOwner && !isAdmin && profile?.role === 'club') {
    const regEvent = (reg as any).events;
    if (regEvent?.organization_id) {
      const { data: membership } = await adminClient
        .from('organization_members')
        .select('role, status')
        .eq('organization_id', regEvent.organization_id)
        .eq('user_id', user.id)
        .maybeSingle();
      isClubAuthorized =
        Boolean(membership && membership.status !== 'suspended') ||
        regEvent.created_by === user.id;
    }
  }

  if (!isOwner && !isAdmin && !isClubAuthorized) {
    return { success: false, message: 'Unauthorized to cancel this registration.' };
  }

  const effStatusBeforeCancel = getEffectiveRegistrationStatus(reg);
  if (effStatusBeforeCancel === 'cancelled') {
    return { success: false, message: 'This registration has already been cancelled.' };
  }

  const wasConfirmed = effStatusBeforeCancel === 'registered';

  // 2. Set this registration as cancelled
  const cleanCancelledHash = `cc_cancelled_${Date.now()}_${reg.ticket_token_hash.substring(0, 16)}`;
  await adminClient
    .from('registrations')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      ticket_token_hash: cleanCancelledHash,
    })
    .eq('id', reg.id);

  let promotedId: string | undefined;

  // 3. Auto-promote waitlisted candidate if a confirmed seat was freed up!
  if (wasConfirmed) {
    // Find all waitlisted users for this event (resilient to schema cache)
    let eventRegs: any[] = [];
    const { data: eRegsWithCustom, error: eCustomErr } = await adminClient
      .from('registrations')
      .select('id, user_id, status, ticket_token_hash, registered_at, created_at, custom_responses, profiles(full_name)')
      .eq('event_id', reg.event_id);

    if (eCustomErr || !eRegsWithCustom) {
      const { data: eRegsFallback } = await adminClient
        .from('registrations')
        .select('id, user_id, status, ticket_token_hash, registered_at, created_at, profiles(full_name)')
        .eq('event_id', reg.event_id);
      eventRegs = eRegsFallback || [];
    } else {
      eventRegs = eRegsWithCustom;
    }

    const waitlistedCandidates = (eventRegs || [])
      .filter((r) => getEffectiveRegistrationStatus(r) === 'waitlisted')
      .sort((a, b) => {
        const timeA = new Date(a.registered_at || a.created_at || 0).getTime();
        const timeB = new Date(b.registered_at || b.created_at || 0).getTime();
        return timeA - timeB;
      });

    if (waitlistedCandidates.length > 0) {
      const candidateToPromote = waitlistedCandidates[0];
      const newRawToken = generateTicketToken();
      const newTokenHash = hashTicketToken(newRawToken);

      // Promote to 'registered'
      await adminClient
        .from('registrations')
        .update({
          status: 'registered',
          ticket_token_hash: newTokenHash,
          registered_at: new Date().toISOString(),
          cancelled_at: null,
        })
        .eq('id', candidateToPromote.id);

      promotedId = candidateToPromote.id;

      // Fetch event info for promotion email
      const { data: event } = await adminClient
        .from('events')
        .select('title, starts_at, venue, organizations(name)')
        .eq('id', reg.event_id)
        .single();

      if (event) {
        const candProfile = candidateToPromote.profiles as any;
        let candEmail = candProfile?.email;

        if (!candEmail) {
          try {
            const { data: candAuthUser } = await adminClient.auth.admin.getUserById(candidateToPromote.user_id);
            candEmail = candAuthUser?.user?.email;
          } catch {}
        }

        if (candEmail) {
          const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
          await sendWaitlistPromotionEmail({
            to: candEmail,
            studentName: candProfile?.full_name || 'Participant',
            eventTitle: event.title,
            organizationName: (event as any).organizations?.name || 'Campus Club',
            startsAt: formatDate(event.starts_at),
            venue: event.venue,
            ticketUrl: `${siteUrl}/tickets/${candidateToPromote.id}`,
          });
        }
      }

      // Record audit log
      try {
        await adminClient.from('admin_audit_logs').insert({
          admin_id: user.id,
          action: 'waitlist_auto_promoted',
          target_type: 'registration',
          target_id: candidateToPromote.id,
          metadata: {
            freed_by_registration_id: reg.id,
            event_id: reg.event_id,
          },
        });
      } catch {}
    }
  }

  revalidateAllEventPaths(reg.event_id);

  return {
    success: true,
    message: wasConfirmed && promotedId
      ? 'Registration cancelled. The first waitlisted participant has been automatically promoted to registered!'
      : 'Registration successfully cancelled.',
    promotedRegistrationId: promotedId,
  };
}
