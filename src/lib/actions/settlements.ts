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
import { revalidatePath } from 'next/cache';

function revalidateSettlementPaths() {
  revalidatePath('/club/dashboard');
  revalidatePath('/club/settlements');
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
        .select('role')
        .eq('organization_id', organizationId)
        .eq('user_id', user.id)
        .maybeSingle(),
      adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      adminClient.from('organizations').select('id, description').eq('id', organizationId).single(),
      getSchemaCapabilities(adminClient),
    ]);

    if (profile?.role === 'admin') {
      return {
        success: false,
        message: 'Access Denied: Administrators cannot view or edit club receiving UPI IDs. Only designated club organizers can configure their receiving UPI ID.',
      };
    }

    if (!member) {
      return { success: false, message: 'Unauthorized: You are not a registered operator for this club.' };
    }

    const upiRecord: ClubUpiDetails = {
      upi_id: trimmedUpi,
      account_holder_name: trimmedHolder,
      bank_name: bankName?.trim() || null,
      status: 'pending_verification',
      rejection_reason: null,
      submitted_at: new Date().toISOString(),
      verified_at: null,
    };

    // 1. Try upserting into public.club_upi_details table only if table exists
    if (caps.hasClubUpiTable) {
      try {
        await (adminClient as any).from('club_upi_details').upsert(
          {
            organization_id: organizationId,
            upi_id: trimmedUpi,
            account_holder_name: trimmedHolder,
            bank_name: bankName?.trim() || null,
            status: 'pending_verification',
            submitted_by: user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'organization_id' }
        );
      } catch {}
    }

    // 2. Persist in organization description
    if (org) {
      const parsed = parseClubFinancials(org);
      const enriched = serializeClubFinancialsFallback(parsed.cleanDescription, {
        upi: upiRecord,
        settlements: parsed.settlements,
      });

      await adminClient
        .from('organizations')
        .update({ description: enriched })
        .eq('id', organizationId);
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
      message: 'Club UPI details submitted successfully. Awaiting administrator verification before settlements are unlocked.',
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
