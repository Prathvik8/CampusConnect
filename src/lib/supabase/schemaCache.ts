export interface SchemaCapabilities {
  hasCustomResponses: boolean;
  hasCustomQuestions: boolean;
  hasClubUpiTable: boolean;
  checkedAt: number;
}

const SCHEMA_TTL_MS = 10 * 60 * 1000; // 10 minutes

const g = globalThis as typeof globalThis & {
  __ccSchemaCaps?: SchemaCapabilities;
  __ccSchemaInflight?: Promise<SchemaCapabilities>;
};

function isMissingSchemaError(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('could not find')
  );
}

/**
 * Probes optional migration columns/tables ONCE per server interval in parallel,
 * preventing repeated 300-700ms failing PostgREST roundtrips on every request.
 */
export async function getSchemaCapabilities(adminClient: any): Promise<SchemaCapabilities> {
  const now = Date.now();
  if (g.__ccSchemaCaps && now - g.__ccSchemaCaps.checkedAt < SCHEMA_TTL_MS) {
    return g.__ccSchemaCaps;
  }

  if (g.__ccSchemaInflight) {
    return g.__ccSchemaInflight;
  }

  g.__ccSchemaInflight = (async () => {
    try {
      const [regRes, evRes, upiRes] = await Promise.all([
        adminClient.from('registrations').select('custom_responses').limit(1),
        adminClient.from('events').select('custom_questions').limit(1),
        adminClient.from('club_upi_details').select('organization_id').limit(1),
      ]);

      const caps: SchemaCapabilities = {
        hasCustomResponses: !regRes.error || !isMissingSchemaError(regRes.error),
        hasCustomQuestions: !evRes.error || !isMissingSchemaError(evRes.error),
        hasClubUpiTable: !upiRes.error || !isMissingSchemaError(upiRes.error),
        checkedAt: Date.now(),
      };
      g.__ccSchemaCaps = caps;
      return caps;
    } catch {
      const fallback: SchemaCapabilities = {
        hasCustomResponses: false,
        hasCustomQuestions: false,
        hasClubUpiTable: false,
        checkedAt: Date.now(),
      };
      g.__ccSchemaCaps = fallback;
      return fallback;
    } finally {
      g.__ccSchemaInflight = undefined;
    }
  })();

  return g.__ccSchemaInflight;
}

export function markSchemaCapabilityMissing(key: 'hasCustomResponses' | 'hasCustomQuestions' | 'hasClubUpiTable') {
  if (!g.__ccSchemaCaps) {
    g.__ccSchemaCaps = {
      hasCustomResponses: true,
      hasCustomQuestions: true,
      hasClubUpiTable: true,
      checkedAt: Date.now(),
    };
  }
  g.__ccSchemaCaps[key] = false;
}
