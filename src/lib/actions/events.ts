'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { createEventSchema, updateEventSchema } from '@/lib/validations';
import { slugify, normalizeISTDateTimeInput } from '@/lib/utils';
import { persistUploadedImage } from '@/lib/storage/uploadImage';
import { serializeEventDescription, parseEventOperations, getRegistrationPaymentDetails } from '@/lib/eventOperationsHelper';
import type { CustomQuestion } from '@/types/database';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';

const POSTER_BUCKET = 'event-posters';

async function authorizeClubEventMutation(
  adminClient: ReturnType<typeof createAdminClient>,
  userId: string,
  organizationId: string,
  eventCreatedBy?: string | null
): Promise<{ authorized: boolean; message?: string }> {
  const [{ data: profile }, { data: membership }, { data: org }] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', userId).maybeSingle(),
    adminClient
      .from('organization_members')
      .select('role, status')
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .maybeSingle(),
    adminClient
      .from('organizations')
      .select('id, status, created_by')
      .eq('id', organizationId)
      .maybeSingle(),
  ]);

  if (!org || org.status === 'deleted') {
    return { authorized: false, message: 'Club organization not found.' };
  }

  if (profile?.role === 'admin') {
    return { authorized: true };
  }

  if (profile?.role === 'participant') {
    return {
      authorized: false,
      message: 'Forbidden: Only authorized club organizers or admins can manage events.',
    };
  }

  if (org.status === 'suspended') {
    return {
      authorized: false,
      message: 'Forbidden: This club is currently suspended.',
    };
  }

  const memberStatus = (membership as any)?.status;
  if (memberStatus === 'suspended') {
    return {
      authorized: false,
      message: 'Forbidden: Your organizer access for this club is suspended.',
    };
  }

  const isMember = Boolean(membership && memberStatus !== 'suspended');
  const isCreator = org.created_by === userId || (eventCreatedBy && eventCreatedBy === userId);

  if (!isMember && !isCreator) {
    return {
      authorized: false,
      message: 'Forbidden: You do not have organizer permissions for this club.',
    };
  }

  return { authorized: true };
}

export interface EventActionResult {
  success: boolean;
  message?: string;
  eventId?: string;
  slug?: string;
}

export async function createEventAction(formData: FormData): Promise<EventActionResult> {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, message: 'Authentication required. Please log in.' };
    }

    // Parse custom questions
    let customQuestions: CustomQuestion[] = [];
    const questionsRaw = formData.get('custom_questions') as string;
    if (questionsRaw) {
      try {
        customQuestions = JSON.parse(questionsRaw);
      } catch {
        customQuestions = [];
      }
    }

    const waitlistEnabled = formData.get('waitlist_enabled') !== 'false';
    const isPaid = formData.get('is_paid') === 'true';
    const price = isPaid ? Math.max(0, parseFloat(formData.get('price') as string) || 0) : 0;
    const rawDescription = formData.get('description') as string;

    const refundPolicyType = (formData.get('refund_policy_type') as any) || 'full';
    const refundPercentage = isPaid
      ? (refundPolicyType === 'no_refund' ? 0 : parseFloat(formData.get('refund_percentage') as string) || 100)
      : 100;
    const deadlineHours = parseInt(formData.get('cancellation_deadline_hours') as string, 10) || 24;
    const policyDesc = (formData.get('refund_policy_description') as string) || '';

    const refundPolicy = {
      type: refundPolicyType,
      refund_percentage: refundPercentage,
      cancellation_deadline_hours: deadlineHours,
      time_based_rules: [
        { hours_before: 48, percentage: 100 },
        { hours_before: 24, percentage: 50 },
      ],
      description: policyDesc,
    };

    // Embed metadata in description as bulletproof fallback
    const enrichedDescription = serializeEventDescription(rawDescription, {
      custom_questions: customQuestions,
      waitlist_enabled: waitlistEnabled,
      is_paid: isPaid,
      price: price,
      refund_policy: refundPolicy,
    });

    const rawData = {
      title: formData.get('title') as string,
      description: enrichedDescription,
      category: formData.get('category') as string,
      venue: formData.get('venue') as string,
      starts_at: normalizeISTDateTimeInput(formData.get('starts_at') as string) || '',
      ends_at: normalizeISTDateTimeInput(formData.get('ends_at') as string) || '',
      registration_deadline: normalizeISTDateTimeInput(formData.get('registration_deadline') as string),
      capacity: formData.get('capacity') as string,
      organization_id: formData.get('organization_id') as string,
      status: (formData.get('status') as any) || 'draft',
      poster_path: (formData.get('poster_path') as string) || null,
      custom_questions: customQuestions,
      waitlist_enabled: waitlistEnabled,
      is_paid: isPaid,
      price: price,
      refund_policy_type: refundPolicyType,
      refund_percentage: refundPercentage,
      cancellation_deadline_hours: deadlineHours,
      refund_policy_description: policyDesc,
    };

    const parsed = createEventSchema.safeParse(rawData);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues.map((i) => i.message).join('. ');
      console.error('Validation error:', parsed.error.format());
      return { success: false, message: errorMsg || 'Please resolve form validation errors.' };
    }

    const baseSlug = slugify(parsed.data.title);
    const uniqueSlug = `${baseSlug}-${Math.random().toString(36).substring(2, 6)}`;

    const orgId = parsed.data.organization_id;
    const adminClient = createAdminClient();

    const authCheck = await authorizeClubEventMutation(adminClient, user.id, orgId);
    if (!authCheck.authorized) {
      return {
        success: false,
        message: authCheck.message || 'Unauthorized: Cannot create event for this club.',
      };
    }

    const [caps, finalPosterPath] = await Promise.all([
      getSchemaCapabilities(adminClient),
      persistUploadedImage(adminClient, parsed.data.poster_path, POSTER_BUCKET, uniqueSlug),
    ]);

    const eventDataWithPoster = {
      ...parsed.data,
      poster_path: finalPosterPath,
    };

    let createdEvent: { id: string; slug: string } | null = null;

    if (caps.hasCustomQuestions) {
      const { data: newEvent, error } = await adminClient
        .from('events')
        .insert({
          ...eventDataWithPoster,
          slug: uniqueSlug,
          created_by: user.id,
        } as any)
        .select('id, slug')
        .single();

      if (!error && newEvent) {
        createdEvent = newEvent;
      }
    }

    if (!createdEvent) {
      const {
        custom_questions,
        waitlist_enabled,
        refund_policy_type: _rpt,
        refund_percentage: _rpPct,
        cancellation_deadline_hours: _cdh,
        refund_policy_rules: _rpr,
        refund_policy_description: _rpd,
        ...fallbackData
      } = eventDataWithPoster as any;
      const { data: fbData, error: fbErr } = await adminClient
        .from('events')
        .insert({
          ...fallbackData,
          slug: uniqueSlug,
          created_by: user.id,
        })
        .select('id, slug')
        .single();

      if (fbErr) {
        console.error('Error creating event fallback:', fbErr);
        return { success: false, message: fbErr.message };
      }
      createdEvent = fbData;
    }

    updateTag('events');
    updateTag('clubs');
    revalidatePath('/');
    revalidatePath('/dashboard');
    revalidatePath('/club/dashboard');
    revalidatePath('/admin/dashboard');
    revalidatePath('/events');
    revalidatePath('/clubs');
    if (createdEvent?.id) {
      revalidatePath(`/dashboard/events/${createdEvent.id}`);
    }

    return {
      success: true,
      eventId: createdEvent?.id,
      slug: createdEvent?.slug,
    };
  } catch (err: any) {
    console.error('Unexpected error creating event:', err);
    return { success: false, message: err?.message || 'An unexpected error occurred while creating the event.' };
  }
}

export async function updateEventDetailsAction(eventId: string, formData: FormData): Promise<EventActionResult> {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, message: 'Authentication required. Please log in.' };
    }

    // Parse custom questions
    let customQuestions: CustomQuestion[] = [];
    const questionsRaw = formData.get('custom_questions') as string;
    if (questionsRaw) {
      try {
        customQuestions = JSON.parse(questionsRaw);
      } catch {
        customQuestions = [];
      }
    }

    const waitlistEnabled = formData.get('waitlist_enabled') !== 'false';
    const isPaid = formData.get('is_paid') === 'true';
    const rawPriceInput = formData.get('price');
    let price = isPaid ? Math.max(0, parseFloat((rawPriceInput as string) || '0') || 0) : 0;
    const rawDescription = formData.get('description') as string;

    let refundPolicyType = (formData.get('refund_policy_type') as any) || 'full';
    let refundPercentage = isPaid
      ? (refundPolicyType === 'no_refund' ? 0 : parseFloat(formData.get('refund_percentage') as string) || 100)
      : 100;
    let deadlineHours = parseInt(formData.get('cancellation_deadline_hours') as string, 10) || 24;
    const rawPolicyDesc = formData.get('refund_policy_description');
    let policyDesc = (rawPolicyDesc as string) || '';

    let refundPolicy = {
      type: refundPolicyType,
      refund_percentage: refundPercentage,
      cancellation_deadline_hours: deadlineHours,
      time_based_rules: [
        { hours_before: 48, percentage: 100 },
        { hours_before: 24, percentage: 50 },
      ],
      description: policyDesc,
    };

    const adminClient = createAdminClient();

    // Verify existing event, organizer permissions & prevent changing fee if registrations have already been paid
    const { data: currentEvent } = await adminClient
      .from('events')
      .select('*')
      .eq('id', eventId)
      .single();

    if (!currentEvent) {
      return { success: false, message: 'Event not found.' };
    }

    const editAuth = await authorizeClubEventMutation(
      adminClient,
      user.id,
      currentEvent.organization_id,
      currentEvent.created_by
    );
    if (!editAuth.authorized) {
      return {
        success: false,
        message: editAuth.message || 'Forbidden: You are not authorized to edit this event.',
      };
    }

    if (currentEvent) {
      const currentOps = parseEventOperations(currentEvent);

      // Check if any registrations for this event are already paid
      const { data: eventRegs } = await adminClient
        .from('registrations')
        .select('*')
        .eq('event_id', eventId);

      const hasPaidRegistrations = (eventRegs || []).some((r) => {
        const details = getRegistrationPaymentDetails(r, currentEvent);
        return details.payment_status === 'paid';
      });

      if (hasPaidRegistrations) {
        // Disabled form controls are omitted from FormData by browsers; preserve locked pricing & refund terms.
        if (rawPriceInput === null && isPaid === currentOps.is_paid) {
          price = currentOps.price;
        }
        if (rawPolicyDesc === null && currentOps.refund_policy) {
          refundPolicy = {
            ...refundPolicy,
            ...currentOps.refund_policy,
            time_based_rules:
              currentOps.refund_policy.time_based_rules || refundPolicy.time_based_rules,
            description: currentOps.refund_policy.description || '',
          };
          refundPolicyType = refundPolicy.type;
          refundPercentage = refundPolicy.refund_percentage;
          deadlineHours = refundPolicy.cancellation_deadline_hours;
          policyDesc = refundPolicy.description || '';
        }

        // If price or payment status actually changed, block the update
        if (currentOps.is_paid !== isPaid || currentOps.price !== price) {
          return {
            success: false,
            message:
              'Registration fee cannot be changed because attendee payments have already been received for this event.',
          };
        }
      }
    }

    const enrichedDescription = serializeEventDescription(rawDescription, {
      custom_questions: customQuestions,
      waitlist_enabled: waitlistEnabled,
      is_paid: isPaid,
      price: price,
      refund_policy: refundPolicy,
    });

    const rawData = {
      title: formData.get('title') as string,
      description: enrichedDescription,
      category: formData.get('category') as string,
      venue: formData.get('venue') as string,
      starts_at: normalizeISTDateTimeInput(formData.get('starts_at') as string) || '',
      ends_at: normalizeISTDateTimeInput(formData.get('ends_at') as string) || '',
      registration_deadline: normalizeISTDateTimeInput(formData.get('registration_deadline') as string),
      capacity: formData.get('capacity') as string,
      status: (formData.get('status') as any) || undefined,
      poster_path: (formData.get('poster_path') as string) || null,
      custom_questions: customQuestions,
      waitlist_enabled: waitlistEnabled,
      is_paid: isPaid,
      price: price,
      refund_policy_type: refundPolicyType,
      refund_percentage: refundPercentage,
      cancellation_deadline_hours: deadlineHours,
      refund_policy_description: policyDesc,
    };

    const parsed = updateEventSchema.safeParse(rawData);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues.map((i) => i.message).join('. ');
      console.error('Validation error on update:', parsed.error.format());
      return { success: false, message: errorMsg || 'Please resolve form validation errors.' };
    }

    const [caps, finalPosterPath] = await Promise.all([
      getSchemaCapabilities(adminClient),
      persistUploadedImage(adminClient, parsed.data.poster_path, POSTER_BUCKET, `event-${eventId.substring(0, 8)}`),
    ]);

    const updateDataWithPoster = {
      ...parsed.data,
      poster_path: finalPosterPath,
    };

    let updatedOk = false;
    if (caps.hasCustomQuestions) {
      const { error } = await adminClient
        .from('events')
        .update(updateDataWithPoster as any)
        .eq('id', eventId);
      if (!error) updatedOk = true;
    }

    if (!updatedOk) {
      const {
        custom_questions,
        waitlist_enabled,
        refund_policy_type: _rpt,
        refund_percentage: _rpPct,
        cancellation_deadline_hours: _cdh,
        refund_policy_rules: _rpr,
        refund_policy_description: _rpd,
        ...fallbackData
      } = updateDataWithPoster as any;
      const { error: fbErr } = await adminClient
        .from('events')
        .update(fallbackData)
        .eq('id', eventId);

      if (fbErr) {
        const {
          is_paid: _ip,
          price: _pr,
          ...coreFallbackData
        } = fallbackData;
        const { error: coreErr } = await adminClient
          .from('events')
          .update(coreFallbackData)
          .eq('id', eventId);

        if (coreErr) {
          console.error('Error updating event fallback:', coreErr);
          return { success: false, message: coreErr.message };
        }
      }
    }

    updateTag('events');
    updateTag('clubs');
    revalidatePath('/');
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}/edit`);
    if (currentEvent?.slug) {
      revalidatePath(`/events/${currentEvent.slug}`);
    }
    revalidatePath('/club/dashboard');
    revalidatePath('/dashboard');
    revalidatePath('/events');
    revalidatePath('/clubs');

    return { success: true, eventId };
  } catch (err: any) {
    console.error('Unexpected error updating event:', err);
    return { success: false, message: err?.message || 'An unexpected error occurred while updating the event.' };
  }
}

export async function updateEventStatusAction(eventId: string, newStatus: 'published' | 'cancelled' | 'draft' | 'completed') {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Authentication required.');
  }

  const adminClient = createAdminClient();

  const { data: targetEvent } = await adminClient
    .from('events')
    .select('id, organization_id, created_by, slug')
    .eq('id', eventId)
    .maybeSingle();

  if (!targetEvent) {
    return { success: false, message: 'Event not found.' };
  }

  const statusAuth = await authorizeClubEventMutation(
    adminClient,
    user.id,
    targetEvent.organization_id,
    targetEvent.created_by
  );
  if (!statusAuth.authorized) {
    return {
      success: false,
      message: statusAuth.message || 'Forbidden: You cannot modify status for this event.',
    };
  }

  const { error } = await adminClient
    .from('events')
    .update({ status: newStatus })
    .eq('id', eventId);

  if (error) {
    return { success: false, message: error.message };
  }

  updateTag('events');
  updateTag('clubs');
  revalidatePath('/');
  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath(`/dashboard/events/${eventId}/edit`);
  if (targetEvent.slug) {
    revalidatePath(`/events/${targetEvent.slug}`);
  }
  revalidatePath('/dashboard');
  revalidatePath('/club/dashboard');
  revalidatePath('/events');
  revalidatePath('/clubs');

  return { success: true };
}
