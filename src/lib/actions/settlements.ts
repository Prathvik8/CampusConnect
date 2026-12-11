'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import {
  isValidUpiId,
  parseClubFinancials,
  serializeClubFinancialsFallback,
  ClubUpiDetails,
  ClubSettlementRecord,
} from '@/lib/clubFinanceHelper';
import { revalidatePath, updateTag } from 'next/cache';

function revalidateSettlementPaths() {
  updateTag('clubs');
  updateTag('events');
  revalidatePath('/');
  revalidatePath('/clubs');
  revalidatePath('/events');
  revalidatePath('/club/dashboard');
  revalidatePath('/club/payments');
  revalidatePath('/club/profile');
  revalidatePath('/club/refunds');
  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/settlements');
  revalidatePath('/dashboard/analytics');
}

/**
 * Organizers save or update their official Club UPI ID.
 * Sets status to 'pending_verification' until administrator approval.
 */
export async function saveClubUpiAction({
  organizationId,
  upiId,
  accountHolderName,
  bankName,
}: {
  organizationId: string;
  upiId: string;
  accountHolderName: string;
  bankName?: string;
}): Promise<{ success: boolean; message: string }> {
  try {
    const trimmedUpi = upiId?.trim();
    const trimmedHolder = accountHolderName?.trim();

    if (!trimmedUpi || !trimmedHolder) {
      return { success: false, message: 'UPI ID and Account Holder / Club Name are required.' };
    }

    if (!isValidUpiId(trimmedUpi)) {
      return {
        success: false,
        message: 'Invalid UPI ID format. Standard format: clubname@bank (e.g., gdsc@okaxis, acm@upi).',
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, message: 'Authentication required.' };
    }

    const adminClient = createAdminClient();

    // Verify user belongs to this club, check role, and inspect schema concurrently
    const [{ data: member }, { data: profile }, { data: org }, caps] = await Promise.all([
      adminClient
        .from('organization_members')
        .select('role, status')
        .eq('organization_id', organizationId)
        .eq('user_id', user.id)
        .maybeSingle(),
      adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      adminClient.from('organizations').select('id, description, created_by').eq('id', organizationId).single(),
      getSchemaCapabilities(adminClient),
    ]);

    if (profile?.role === 'admin') {
      return {
        success: false,
        message: 'Access Denied: Administrators cannot view or edit club receiving UPI IDs. Only designated club organizers can configure their receiving UPI ID.',
      };
    }

    const isOwnerOrMember = Boolean(
      (member && member.status !== 'suspended') || org?.created_by === user.id
    );

    if (!isOwnerOrMember) {
      return { success: false, message: 'Unauthorized: You are not a registered operator for this club.' };
    }

    const nowIso = new Date().toISOString();
    const upiRecord: ClubUpiDetails = {
      upi_id: trimmedUpi,
      account_holder_name: trimmedHolder,
      bank_name: bankName?.trim() || null,
      status: 'verified',
      rejection_reason: null,
      submitted_at: nowIso,
      verified_at: nowIso,
    };

    // 1. Try upserting into public.club_upi_details table only if table exists
    let upiTableSaved = false;
    if (caps.hasClubUpiTable) {
      try {
        const { error: upiTableErr } = await (adminClient as any).from('club_upi_details').upsert(
          {
            organization_id: organizationId,
            upi_id: trimmedUpi,
            account_holder_name: trimmedHolder,
            bank_name: bankName?.trim() || null,
            status: 'verified',
            submitted_by: user.id,
            verified_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'organization_id' }
        );
        if (!upiTableErr) upiTableSaved = true;
      } catch {}
    }

    // 2. Persist in organization description
    let orgFallbackSaved = false;
    if (org) {
      const parsed = parseClubFinancials(org);
      const enriched = serializeClubFinancialsFallback(parsed.cleanDescription, {
        upi: upiRecord,
        settlements: parsed.settlements,
      });

      const { error: orgUpdateErr } = await adminClient
        .from('organizations')
        .update({ description: enriched })
        .eq('id', organizationId);
      if (!orgUpdateErr) orgFallbackSaved = true;
    }

    if (!upiTableSaved && !orgFallbackSaved) {
      return { success: false, message: 'Failed to persist receiving UPI ID. Please try again.' };
    }

    // 3. Log audit event
    try {
      await adminClient.from('admin_audit_logs').insert({
        admin_id: user.id,
        action: 'club_upi_submitted',
        target_type: 'organization',
        target_id: organizationId,
        metadata: { upi_id: trimmedUpi, account_holder: trimmedHolder },
      });
    } catch {}

    revalidateSettlementPaths();

    return {
      success: true,
      message: 'Club receiving UPI ID saved successfully!',
    };
  } catch (err: any) {
    console.error('Error saving club UPI:', err);
    return { success: false, message: err?.message || 'Failed to save UPI details.' };
  }
}

/**
 * University Administrator verification of club UPI is disabled in direct UPI model.
 */
export async function verifyClubUpiAction({
  organizationId: _organizationId,
  status: _status,
  rejectionReason: _rejectionReason = '',
}: {
  organizationId: string;
  status: 'verified' | 'rejected';
  rejectionReason?: string;
}): Promise<{ success: boolean; message: string }> {
  return {
    success: false,
    message: 'Access Denied: Central administrator financial settlements and UPI approvals are disabled. Direct UPI payments route directly to clubs without administrative escrow.',
  };
}

/**
 * Centralized administrator settlement payouts are disabled in direct UPI model.
 */
export async function recordClubSettlementAction({
  organizationId: _organizationId,
  eventId: _eventId,
  eventTitle: _eventTitle,
  totalCollected: _totalCollected,
  totalRefunded: _totalRefunded,
  platformFee: _platformFee,
  netPayable: _netPayable,
  utrNumber: _utrNumber,
  notes: _notes = '',
}: {
  organizationId: string;
  eventId?: string;
  eventTitle?: string;
  totalCollected: number;
  totalRefunded: number;
  platformFee: number;
  netPayable: number;
  utrNumber: string;
  notes?: string;
}): Promise<{ success: boolean; message: string }> {
  return {
    success: false,
    message: 'Access Denied: Central administrator settlements are disabled. Direct UPI payments route directly to clubs without administrative escrow.',
  };
}
