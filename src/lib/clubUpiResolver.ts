import { createAdminClient } from '@/lib/supabase/admin';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { parseClubFinancials, type ClubUpiDetails } from '@/lib/clubFinanceHelper';

/**
 * Resolves a club's receiving UPI details from `club_upi_details` (if migrated)
 * or from the resilient fallback metadata in `organizations.description`.
 */
export async function resolveClubReceivingUpi(
  adminClient: ReturnType<typeof createAdminClient>,
  organizationId: string,
  orgRecord?: { description?: string | null; name?: string | null } | null
): Promise<ClubUpiDetails | null> {
  const caps = await getSchemaCapabilities(adminClient);

  if (caps.hasClubUpiTable) {
    try {
      const { data: upiRow } = await (adminClient as any)
        .from('club_upi_details')
        .select('upi_id, account_holder_name, bank_name, status, rejection_reason, submitted_at, verified_at')
        .eq('organization_id', organizationId)
        .maybeSingle();

      if (upiRow?.upi_id) {
        return {
          upi_id: upiRow.upi_id,
          account_holder_name: upiRow.account_holder_name || orgRecord?.name || 'Campus Club',
          bank_name: upiRow.bank_name || null,
          status: upiRow.status || 'verified',
          rejection_reason: upiRow.rejection_reason || null,
          submitted_at: upiRow.submitted_at || undefined,
          verified_at: upiRow.verified_at || null,
        };
      }
    } catch {}
  }

  let targetOrg = orgRecord;
  if (!targetOrg) {
    const { data: fetched } = await adminClient
      .from('organizations')
      .select('name, description')
      .eq('id', organizationId)
      .maybeSingle();
    targetOrg = fetched;
  }

  if (targetOrg) {
    const parsed = parseClubFinancials(targetOrg);
    if (parsed.upiDetails?.upi_id) {
      return parsed.upiDetails;
    }
  }

  return null;
}
