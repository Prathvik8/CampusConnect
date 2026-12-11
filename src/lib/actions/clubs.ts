'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath, updateTag } from 'next/cache';
import type { Database } from '@/types/database';
import { serializeClubProfileFallback } from '@/lib/clubProfileHelper';
import { parseClubFinancials, serializeClubFinancialsFallback } from '@/lib/clubFinanceHelper';
import { persistUploadedImage } from '@/lib/storage/uploadImage';

type OrganizationUpdate = Database['public']['Tables']['organizations']['Update'];

export interface ClubProfileUpdateResult {
  success: boolean;
  message: string;
  slug?: string;
}

export async function updateClubProfileAction(formData: FormData): Promise<ClubProfileUpdateResult> {
  const clubId = (formData.get('clubId') as string)?.trim();
  const rawProfilePhotoUrl = (formData.get('profilePhotoUrl') as string)?.trim() || null;
  const shortDescription = (formData.get('shortDescription') as string)?.trim() || null;
  const aboutUs = (formData.get('aboutUs') as string)?.trim() || null;
  const officialEmail = (formData.get('officialEmail') as string)?.trim() || null;
  const institutionName = (formData.get('institutionName') as string)?.trim() || null;

  if (!clubId) {
    return {
      success: false,
      message: 'Club identifier is required.',
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      message: 'Authentication required to manage club profiles.',
    };
  }

  const adminClient = createAdminClient();

  // 1. Verify caller permissions
  const { data: prof } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  const isAdmin = prof?.role === 'admin';

  let isAuthorized = isAdmin;
  if (!isAuthorized) {
    // Check organization membership
    const { data: membership } = await adminClient
      .from('organization_members')
      .select('role, status')
      .eq('organization_id', clubId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (membership && membership.status !== 'suspended') {
      isAuthorized = true;
    } else {
      // Check if creator
      const { data: orgCheck } = await adminClient
        .from('organizations')
        .select('created_by')
        .eq('id', clubId)
        .maybeSingle();

      if (orgCheck?.created_by === user.id) {
        isAuthorized = true;
      }
    }
  }

  if (!isAuthorized) {
    return {
      success: false,
      message: 'You do not have organizer permissions to edit this club profile.',
    };
  }

  // 2. Fetch existing club info to retrieve slug
  const { data: clubRecord } = await adminClient
    .from('organizations')
    .select('id, name, slug, description')
    .eq('id', clubId)
    .maybeSingle();

  if (!clubRecord) {
    return {
      success: false,
      message: 'Club not found in database.',
    };
  }

  // 2.5 Persist uploaded base64 club photo to Supabase Storage if applicable
  const profilePhotoUrl = await persistUploadedImage(
    adminClient,
    rawProfilePhotoUrl,
    'club-profiles',
    `club-${clubRecord.slug}`
  );

  // Preserve any club financial metadata (e.g. receiving UPI details) embedded in description
  const existingFinancials = parseClubFinancials(clubRecord);
  const nextVisibleDesc = shortDescription || (aboutUs ? aboutUs.slice(0, 240) : existingFinancials.cleanDescription);
  const syncedDesc =
    existingFinancials.upiDetails || existingFinancials.settlements.length > 0
      ? serializeClubFinancialsFallback(nextVisibleDesc, {
          upi: existingFinancials.upiDetails,
          settlements: existingFinancials.settlements,
        })
      : nextVisibleDesc;

  // 3. Attempt update with new columns (profile_photo_url, short_description, about_us)
  const fullUpdatePayload: OrganizationUpdate = {
    profile_photo_url: profilePhotoUrl,
    short_description: shortDescription,
    about_us: aboutUs,
    description: syncedDesc,
    official_email: officialEmail,
    institution_name: institutionName,
  };

  const { error: fullUpdateErr } = await adminClient
    .from('organizations')
    .update(fullUpdatePayload)
    .eq('id', clubId);

  if (fullUpdateErr) {
    // If error code is 42703 (undefined column in Postgres), fallback to serializing profile into description
    if (fullUpdateErr.code === '42703' || fullUpdateErr.message?.includes('column')) {
      console.warn('Migration 003 columns not yet active in Postgres. Persisting photo & bio via description fallback:', fullUpdateErr.message);

      const baseForProfile =
        existingFinancials.upiDetails || existingFinancials.settlements.length > 0
          ? serializeClubFinancialsFallback(nextVisibleDesc, {
              upi: existingFinancials.upiDetails,
              settlements: existingFinancials.settlements,
            })
          : nextVisibleDesc;

      const serializedDesc = serializeClubProfileFallback(
        baseForProfile,
        {
          photo: profilePhotoUrl,
          tagline: shortDescription,
          about_us: aboutUs,
        }
      );

      const fallbackPayload: OrganizationUpdate = {
        description: serializedDesc,
        official_email: officialEmail,
        institution_name: institutionName,
      };

      const { error: fallbackErr } = await adminClient
        .from('organizations')
        .update(fallbackPayload)
        .eq('id', clubId);

      if (fallbackErr) {
        return {
          success: false,
          message: fallbackErr.message || 'Failed to update club profile.',
        };
      }

      updateTag('clubs');
      revalidatePath('/');
      revalidatePath('/clubs');
      revalidatePath(`/clubs/${clubRecord.slug}`);
      revalidatePath('/club/dashboard');
      revalidatePath('/club/profile');

      return {
        success: true,
        message: 'Club profile photo, tagline, and About Us bio saved successfully!',
        slug: clubRecord.slug,
      };
    }

    return {
      success: false,
      message: fullUpdateErr.message || 'Failed to update club profile.',
    };
  }

  // Revalidate relevant routes
  updateTag('clubs');
  revalidatePath('/');
  revalidatePath('/clubs');
  revalidatePath(`/clubs/${clubRecord.slug}`);
  revalidatePath('/club/dashboard');
  revalidatePath('/club/profile');
  revalidatePath('/admin/clubs');

  return {
    success: true,
    message: 'Club profile, tagline, photo, and About Us bio updated successfully!',
    slug: clubRecord.slug,
  };
}
