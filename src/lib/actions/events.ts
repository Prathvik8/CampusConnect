'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { createEventSchema, updateEventSchema } from '@/lib/validations';
import { slugify } from '@/lib/utils';
import { serializeEventDescription, parseEventOperations, getRegistrationPaymentDetails } from '@/lib/eventOperationsHelper';
import type { CustomQuestion } from '@/types/database';
import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';

const POSTER_BUCKET = 'event-posters';

async function persistEventPoster(
  adminClient: ReturnType<typeof createAdminClient>,
  rawPosterPath: string | null | undefined,
  filePrefix: string
): Promise<string | null> {
  if (!rawPosterPath || rawPosterPath.trim() === '') return null;
  if (!rawPosterPath.startsWith('data:image/')) return rawPosterPath;

  const match = rawPosterPath.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return rawPosterPath;

  const mimeType = match[1];
  const base64Data = match[2];
  const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'jpg';
  const filePath = `${filePrefix}-${Date.now()}.${ext}`;

  try {
    const { data: bucket } = await adminClient.storage.getBucket(POSTER_BUCKET);
    if (!bucket) {
      await adminClient.storage.createBucket(POSTER_BUCKET, {
        public: true,
        fileSizeLimit: 5 * 1024 * 1024,
      });
    }

    const buffer = Buffer.from(base64Data, 'base64');
    const { error: uploadErr } = await adminClient.storage
      .from(POSTER_BUCKET)
      .upload(filePath, buffer, {
        contentType: mimeType,
        upsert: true,
      });

    if (!uploadErr) {
      const { data: publicData } = adminClient.storage.from(POSTER_BUCKET).getPublicUrl(filePath);
      if (publicData?.publicUrl) {
        return publicData.publicUrl;
      }
    }
  } catch (err) {
    console.warn('Supabase Storage upload unavailable, preserving inline compressed poster:', err);
  }

  return rawPosterPath;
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
      starts_at: formData.get('starts_at') as string,
      ends_at: formData.get('ends_at') as string,
      registration_deadline: (formData.get('registration_deadline') as string) || null,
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

    const [{ data: membership }, caps, finalPosterPath] = await Promise.all([
      adminClient
        .from('organization_members')
        .select('role')
        .eq('organization_id', orgId)
        .eq('user_id', user.id)
        .maybeSingle(),
      getSchemaCapabilities(adminClient),
      persistEventPoster(adminClient, parsed.data.poster_path, uniqueSlug),
    ]);

    if (!membership) {
      await adminClient.from('organization_members').insert({
        organization_id: orgId,
        user_id: user.id,
        role: 'owner',
      });
    }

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

    revalidateTag('events', 'max');
    revalidatePath('/dashboard');
    revalidatePath('/club/dashboard');
    revalidatePath('/admin/dashboard');
    revalidatePath('/events');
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

    const adminClient = createAdminClient();

    // Verify existing event & prevent changing fee if registrations have already been paid
    const { data: currentEvent } = await adminClient
      .from('events')
      .select('id, description')
      .eq('id', eventId)
      .single();

    if (currentEvent) {
      const currentOps = parseEventOperations(currentEvent);

      // Check if any registrations for this event are already paid
      const { data: eventRegs } = await adminClient
        .from('registrations')
        .select('id, status, ticket_token_hash')
        .eq('event_id', eventId);

      const hasPaidRegistrations = (eventRegs || []).some((r) => {
        const details = getRegistrationPaymentDetails(r, currentEvent);
        return details.payment_status === 'paid';
      });

      if (hasPaidRegistrations) {
        // If price or payment status changed, block the update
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
      starts_at: formData.get('starts_at') as string,
      ends_at: formData.get('ends_at') as string,
      registration_deadline: (formData.get('registration_deadline') as string) || null,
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
      persistEventPoster(adminClient, parsed.data.poster_path, `event-${eventId.substring(0, 8)}`),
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
        console.error('Error updating event fallback:', fbErr);
        return { success: false, message: fbErr.message };
      }
    }

    revalidateTag('events', 'max');
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath('/club/dashboard');
    revalidatePath('/dashboard');
    revalidatePath('/events');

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

  const { error } = await adminClient
    .from('events')
    .update({ status: newStatus })
    .eq('id', eventId);

  if (error) {
    return { success: false, message: error.message };
  }

  revalidateTag('events', 'max');
  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath('/dashboard');
  revalidatePath('/club/dashboard');
  revalidatePath('/events');

  return { success: true };
}
