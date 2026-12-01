import { cache } from 'react';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';

export interface FastAuthUser {
  id: string;
  email: string;
  user_metadata: Record<string, any>;
  app_metadata: Record<string, any>;
  role?: string;
  created_at?: string;
}

interface JwksCacheEntry {
  jwks: { keys: any[] };
  fetchedAt: number;
}

const JWKS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const g = globalThis as typeof globalThis & {
  __ccJwksCache?: JwksCacheEntry;
  __ccJwksInflight?: Promise<{ keys: any[] } | null>;
};

async function getCachedJwks(): Promise<{ keys: any[] } | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || supabaseUrl.includes('placeholder.supabase.co')) {
    return null;
  }

  const now = Date.now();
  if (g.__ccJwksCache && now - g.__ccJwksCache.fetchedAt < JWKS_TTL_MS) {
    return g.__ccJwksCache.jwks;
  }

  if (g.__ccJwksInflight) {
    return g.__ccJwksInflight;
  }

  g.__ccJwksInflight = (async () => {
    try {
      const res = await fetch(`${supabaseUrl}/auth/v1/.well-known/jwks.json`, {
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const json = await res.json();
      if (json && Array.isArray(json.keys) && json.keys.length > 0) {
        g.__ccJwksCache = { jwks: json, fetchedAt: Date.now() };
        return json;
      }
      return null;
    } catch {
      return null;
    } finally {
      g.__ccJwksInflight = undefined;
    }
  })();

  return g.__ccJwksInflight;
}

/**
 * Verifies the active Supabase session locally (~1ms) via cached JWKS getClaims(),
 * falling back to remote getUser() only when token refresh or fallback is required.
 */
export async function verifySessionFast(supabase: any): Promise<FastAuthUser | null> {
  try {
    const jwks = await getCachedJwks();
    if (jwks && typeof supabase?.auth?.getClaims === 'function') {
      const { data, error } = await supabase.auth.getClaims(undefined, { jwks });
      const claims = data?.claims;
      if (!error && claims?.sub) {
        return {
          id: claims.sub,
          email: claims.email || '',
          user_metadata: (claims.user_metadata as Record<string, any>) || {},
          app_metadata: (claims.app_metadata as Record<string, any>) || {},
          role: claims.user_metadata?.role || claims.role,
        };
      }
    }
  } catch {
    // Fallback to getUser() below (e.g., expired access token needing refresh)
  }

  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) return null;
    const u = data.user;
    return {
      id: u.id,
      email: u.email || '',
      user_metadata: (u.user_metadata as Record<string, any>) || {},
      app_metadata: (u.app_metadata as Record<string, any>) || {},
      role: u.user_metadata?.role,
      created_at: u.created_at,
    };
  } catch {
    return null;
  }
}

/**
 * Request-memoized server user lookup using fast local JWKS verification.
 * Instantly returns null without network calls when no Supabase auth cookie is present.
 */
export const getFastServerUser = cache(async (): Promise<FastAuthUser | null> => {
  const cookieStore = await cookies();
  const hasAuthCookie = cookieStore
    .getAll()
    .some((c) => (c.name.startsWith('sb-') || c.name.includes('supabase')) && Boolean(c.value));

  if (!hasAuthCookie) {
    return null;
  }

  const supabase = await createClient();
  return verifySessionFast(supabase);
});

// Pre-warm JWKS cache asynchronously at server boot so first authenticated navigation doesn't wait 1s+.
if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_SUPABASE_URL) {
  void getCachedJwks();
}
