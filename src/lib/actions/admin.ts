'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { invalidateAuthEmailCache } from '@/lib/supabase/emailCache';
import { createClubSchema, generateSecureTemporaryPassword } from '@/lib/validations/admin';
import { revalidatePath, revalidateTag } from 'next/cache';

export interface CreateClubResult {
  success: boolean;
  message: string;
  clubId?: string;
  operatorEmail?: string;
  temporaryPassword?: string;
}

export async function createClubByAdminAction(formData: FormData): Promise<CreateClubResult> {
  const supabase = await createClient();

  // 1. Verify that current user is an authenticated administrator
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, message: 'Unauthorized. Administrator session required.' };
  }

  const { data: adminProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (adminProfile?.role !== 'admin') {
    return { success: false, message: 'Forbidden. Central administrator permissions required.' };
  }

  // 2. Validate input
  const rawData = {
    name: (formData.get('name') as string)?.trim(),
    slug: (formData.get('slug') as string)?.trim().toLowerCase(),
    description: (formData.get('description') as string)?.trim(),
    institution_name: (formData.get('institution_name') as string)?.trim() || 'Global Academy of Technology, Bengaluru',
    official_email: (formData.get('official_email') as string)?.trim().toLowerCase(),
    operator_email: (formData.get('operator_email') as string)?.trim().toLowerCase(),
    operator_name: (formData.get('operator_name') as string)?.trim(),
    status: (formData.get('status') as any) || 'active',
  };

  const parsed = createClubSchema.safeParse(rawData);
  if (!parsed.success) {
    const firstErr = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
    return { success: false, message: firstErr || 'Validation failed.' };
  }

  const adminClient = createAdminClient();

  // 3. Check for duplicates in organizations
  const { data: existingOrg } = await adminClient
    .from('organizations')
    .select('id')
    .eq('slug', parsed.data.slug)
    .maybeSingle();

  if (existingOrg) {
    return { success: false, message: 'A club with this identifier/slug already exists.' };
  }

  // 4. Generate random temporary password and provision user in Supabase Auth via Admin Client
  const tempPassword = generateSecureTemporaryPassword();

  const { data: authUser, error: authError } = await adminClient.auth.admin.createUser({
    email: parsed.data.operator_email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: {
      full_name: parsed.data.operator_name,
      role: 'club',
      must_change_password: true,
    },
  });

  if (authError || !authUser.user) {
    return {
      success: false,
      message: `Failed to create operator authentication account: ${authError?.message}`,
    };
  }

  invalidateAuthEmailCache();

  const operatorId = authUser.user.id;

  // 5. Ensure profile role is set to 'club' (without non-existent email column)
  const { error: profileUpsertErr } = await adminClient.from('profiles').upsert({
    id: operatorId,
    full_name: parsed.data.operator_name,
    role: 'club',
  });
  if (profileUpsertErr) {
    await adminClient
      .from('profiles')
      .update({ full_name: parsed.data.operator_name, role: 'club' })
      .eq('id', operatorId);
  }

  // 6. Create the club organization record
  const { data: newClub, error: clubErr } = await adminClient
    .from('organizations')
    .insert({
      name: parsed.data.name,
      slug: parsed.data.slug,
      description: parsed.data.description,
      institution_name: parsed.data.institution_name,
      official_email: parsed.data.official_email,
      organization_type: 'Student Club',
      status: parsed.data.status,
      created_by: user.id,
    })
    .select('id')
    .single();

  if (clubErr || !newClub) {
    return { success: false, message: `Failed to create club record: ${clubErr?.message}` };
  }

  // 7. Associate operator in organization_members
  const { error: memberInsertErr } = await adminClient.from('organization_members').insert({
    organization_id: newClub.id,
    user_id: operatorId,
    role: 'owner',
    status: 'active',
  });
  if (memberInsertErr) {
    return { success: false, message: `Club created, but failed to assign operator: ${memberInsertErr.message}` };
  }

  // 8. Log administrator action in audit log (optional table)
  try {
    await adminClient.from('admin_audit_logs').insert({
      admin_id: user.id,
      action: 'CREATE_CLUB',
      target_type: 'organization',
      target_id: newClub.id,
      metadata: {
        club_name: parsed.data.name,
        operator_email: parsed.data.operator_email,
      },
    });
  } catch {}

  revalidateTag('clubs', 'max');
  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/clubs');

  return {
    success: true,
    message: 'Club and operator account provisioned successfully.',
    clubId: newClub.id,
    operatorEmail: parsed.data.operator_email,
    temporaryPassword: tempPassword,
  };
}

export async function setClubStatusAction(clubId: string, status: 'active' | 'suspended') {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error('Unauthorized');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') throw new Error('Forbidden: Admin access required');

  const adminClient = createAdminClient();

  // 1. Try updating organizations status if the column exists in database schema
  try {
    const { error: orgErr } = await adminClient
      .from('organizations')
      .update({ status })
      .eq('id', clubId);
    if (orgErr && !orgErr.message.includes('column') && !orgErr.message.includes('schema cache')) {
      console.warn('organizations update status warning:', orgErr.message);
    }
  } catch (err: any) {
    console.warn('organizations status update skipped or column not found:', err?.message);
  }

  // 2. Update organization_members status (which locks out operators)
  try {
    await adminClient
      .from('organization_members')
      .update({ status })
      .eq('organization_id', clubId);
  } catch (err: any) {
    console.warn('organization_members status update skipped or column not found:', err?.message);
  }

  // 3. Log action to admin_audit_logs if present
  try {
    await adminClient.from('admin_audit_logs').insert({
      admin_id: user.id,
      action: status === 'suspended' ? 'SUSPEND_CLUB' : 'ACTIVATE_CLUB',
      target_type: 'organization',
      target_id: clubId,
      metadata: { status },
    });
  } catch (err: any) {
    console.warn('admin_audit_logs entry skipped:', err?.message);
  }

  revalidateTag('clubs', 'max');
  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/clubs');
  revalidatePath(`/admin/clubs/${clubId}`);

  return { success: true };
}

export async function deleteClubSafelyAction(clubId: string) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error('Unauthorized');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') throw new Error('Forbidden: Admin access required');

  const adminClient = createAdminClient();

  // 1. Soft delete club by attempting status/deleted_at or falling back
  try {
    const { error } = await adminClient
      .from('organizations')
      .update({
        status: 'deleted',
        deleted_at: new Date().toISOString(),
      })
      .eq('id', clubId);

    if (error && (error.message.includes('column') || error.message.includes('schema cache'))) {
      // If deleted_at doesn't exist, try status alone
      await adminClient
        .from('organizations')
        .update({ status: 'deleted' })
        .eq('id', clubId);
    }
  } catch (err: any) {
    console.warn('organizations soft delete column not found:', err?.message);
  }

  // 2. Suspend all members so active access is blocked
  try {
    await adminClient
      .from('organization_members')
      .update({ status: 'suspended' })
      .eq('organization_id', clubId);
  } catch (err: any) {
    console.warn('organization_members suspend skipped:', err?.message);
  }

  // 3. Audit log
  try {
    await adminClient.from('admin_audit_logs').insert({
      admin_id: user.id,
      action: 'DELETE_CLUB_SOFT',
      target_type: 'organization',
      target_id: clubId,
      metadata: { deleted_at: new Date().toISOString() },
    });
  } catch (err: any) {
    console.warn('admin_audit_logs entry skipped:', err?.message);
  }

  revalidateTag('clubs', 'max');
  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/clubs');

  return { success: true };
}

export async function assignClubOperatorAction(clubId: string, userEmail: string, role: 'owner' | 'admin' | 'organizer' = 'organizer') {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error('Unauthorized');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') throw new Error('Forbidden: Admin access required');

  const adminClient = createAdminClient();

  // Find user by email via Auth Admin API (since profiles table does not store email)
  const cleanEmail = userEmail.trim().toLowerCase();
  const { data: userListData, error: listErr } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
  const matchedAuthUser = (userListData?.users || []).find(
    (u) => (u.email || '').toLowerCase() === cleanEmail
  );

  if (listErr || !matchedAuthUser) {
    return { success: false, message: `No registered user found with email "${cleanEmail}".` };
  }

  const { data: targetProfile } = await adminClient
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', matchedAuthUser.id)
    .maybeSingle();

  // Promote role to 'club' in both profiles and Auth user_metadata if currently 'participant' or missing
  if (!targetProfile || targetProfile.role === 'participant') {
    await Promise.all([
      adminClient.from('profiles').upsert({
        id: matchedAuthUser.id,
        full_name: targetProfile?.full_name || matchedAuthUser.user_metadata?.full_name || cleanEmail.split('@')[0],
        role: 'club',
      }),
      adminClient.auth.admin.updateUserById(matchedAuthUser.id, {
        user_metadata: { ...(matchedAuthUser.user_metadata || {}), role: 'club' },
      }),
    ]);
  }

  // Insert or update organization_members
  const { error: memberErr } = await adminClient
    .from('organization_members')
    .upsert({
      organization_id: clubId,
      user_id: matchedAuthUser.id,
      role,
      status: 'active',
    });

  if (memberErr) {
    return { success: false, message: memberErr.message };
  }

  // Audit log
  try {
    await adminClient.from('admin_audit_logs').insert({
      admin_id: user.id,
      action: 'ASSIGN_CLUB_OPERATOR',
      target_type: 'organization_member',
      target_id: matchedAuthUser.id,
      metadata: {
        club_id: clubId,
        user_email: cleanEmail,
        role,
      },
    });
  } catch (err: any) {
    console.warn('admin_audit_logs entry skipped:', err?.message);
  }

  revalidatePath(`/admin/clubs/${clubId}`);
  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/users');

  return { success: true, message: `Assigned ${targetProfile?.full_name || cleanEmail} as club operator.` };
}

export async function updateUserRoleAction(targetUserId: string, newRole: 'participant' | 'club' | 'admin') {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error('Unauthorized');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') throw new Error('Forbidden: Admin access required');

  const adminClient = createAdminClient();

  const { error } = await adminClient
    .from('profiles')
    .update({ role: newRole })
    .eq('id', targetUserId);

  if (error) {
    return { success: false, message: error.message };
  }

  try {
    const { data: targetAuth } = await adminClient.auth.admin.getUserById(targetUserId);
    if (targetAuth?.user) {
      await adminClient.auth.admin.updateUserById(targetUserId, {
        user_metadata: { ...(targetAuth.user.user_metadata || {}), role: newRole },
      });
    }
  } catch {}

  // Audit log
  try {
    await adminClient.from('admin_audit_logs').insert({
      admin_id: user.id,
      action: 'UPDATE_USER_ROLE',
      target_type: 'profile',
      target_id: targetUserId,
      metadata: { new_role: newRole },
    });
  } catch (err: any) {
    console.warn('admin_audit_logs entry skipped:', err?.message);
  }

  revalidatePath('/admin/users');
  revalidatePath('/admin/dashboard');

  return { success: true, message: `User role updated to ${newRole}.` };
}

