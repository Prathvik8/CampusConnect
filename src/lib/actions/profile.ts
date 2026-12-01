'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';

export interface ProfileUpdateResult {
  success: boolean;
  message: string;
}

export async function updateProfileAction(formData: FormData): Promise<ProfileUpdateResult> {
  const fullName = (formData.get('fullName') as string)?.trim();

  if (!fullName || fullName.length < 2) {
    return {
      success: false,
      message: 'Full name must be at least 2 characters.',
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      message: 'Authentication required to update profile.',
    };
  }

  const adminClient = createAdminClient();

  // 1. Update public.profiles table
  const { error: profileErr } = await adminClient
    .from('profiles')
    .update({
      full_name: fullName,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (profileErr) {
    console.error('Failed to update profile:', profileErr);
    return {
      success: false,
      message: profileErr.message || 'Failed to update profile name.',
    };
  }

  // 2. Also sync auth user_metadata
  try {
    await supabase.auth.updateUser({
      data: { full_name: fullName },
    });
  } catch (authErr) {
    console.warn('Could not sync user_metadata:', authErr);
  }

  revalidatePath('/profile');
  revalidatePath('/');
  revalidatePath('/participant/dashboard');
  revalidatePath('/club/dashboard');
  revalidatePath('/admin/dashboard');

  return {
    success: true,
    message: 'Profile details saved successfully!',
  };
}
