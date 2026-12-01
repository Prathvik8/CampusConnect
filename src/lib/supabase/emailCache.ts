interface EmailCacheEntry {
  map: Record<string, string>;
  fetchedAt: number;
}

const EMAIL_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (invalidated explicitly on user creation)

const g = globalThis as typeof globalThis & {
  __ccAuthEmailCache?: EmailCacheEntry;
  __ccAuthEmailInflight?: Promise<Record<string, string>>;
};

export function invalidateAuthEmailCache() {
  g.__ccAuthEmailCache = undefined;
}

/**
 * Fetches and caches the auth.users ID -> email map for 60 seconds,
 * deduplicating concurrent requests and avoiding repeated 300ms+ admin API calls.
 */
export async function getAuthEmailMap(adminClient: any, perPage = 500): Promise<Record<string, string>> {
  const now = Date.now();
  if (g.__ccAuthEmailCache && now - g.__ccAuthEmailCache.fetchedAt < EMAIL_CACHE_TTL_MS) {
    return g.__ccAuthEmailCache.map;
  }

  if (g.__ccAuthEmailInflight) {
    return g.__ccAuthEmailInflight;
  }

  g.__ccAuthEmailInflight = (async () => {
    const emailMap: Record<string, string> = {};
    try {
      const { data: userData } = await adminClient.auth.admin.listUsers({ perPage });
      if (userData?.users) {
        for (const u of userData.users) {
          if (u.id && u.email) {
            emailMap[u.id] = u.email;
          }
        }
      }
      g.__ccAuthEmailCache = { map: emailMap, fetchedAt: Date.now() };
    } catch {
      // Ignore transient auth errors
    } finally {
      g.__ccAuthEmailInflight = undefined;
    }
    return emailMap;
  })();

  return g.__ccAuthEmailInflight;
}
