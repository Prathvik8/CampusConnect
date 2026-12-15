import { headers } from 'next/headers';

function isLocalUrlOrHost(value: string): boolean {
  return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(value);
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function normalizeVercelHost(raw: string | undefined): string | null {
  if (!raw || isLocalUrlOrHost(raw)) return null;
  const trimmed = normalizeBaseUrl(raw.replace(/^https?:\/\//i, ''));
  return trimmed ? `https://${trimmed}` : null;
}

const DEFAULT_PRODUCTION_SITE_URL = 'https://campus-connect-nine-sable.vercel.app';

/**
 * Resolves the canonical public origin for certificates, verification QR links, and email URLs.
 * Prioritizes non-localhost request origins / Vercel deployment domains so accidental
 * `NEXT_PUBLIC_SITE_URL=http://localhost:3000` env values never leak into production certificates.
 */
export async function resolveSiteUrl(explicitOrigin?: string | null): Promise<string> {
  if (explicitOrigin && !isLocalUrlOrHost(explicitOrigin)) {
    return normalizeBaseUrl(explicitOrigin);
  }

  let headerOrigin: string | null = null;
  try {
    const reqHeaders = await headers();
    const forwardedHost = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host');
    if (forwardedHost) {
      const host = forwardedHost.split(',')[0].trim();
      const rawProto = reqHeaders.get('x-forwarded-proto');
      const proto = rawProto
        ? rawProto.split(',')[0].trim()
        : isLocalUrlOrHost(host)
        ? 'http'
        : 'https';
      headerOrigin = `${proto}://${host}`;
    }
  } catch {
    // Outside request context (unit tests / static build)
  }

  if (headerOrigin && !isLocalUrlOrHost(headerOrigin)) {
    return normalizeBaseUrl(headerOrigin);
  }

  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (configuredUrl && !isLocalUrlOrHost(configuredUrl)) {
    return normalizeBaseUrl(configuredUrl);
  }

  const vercelCandidates = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.NEXT_PUBLIC_VERCEL_URL,
  ];
  for (const candidate of vercelCandidates) {
    const resolved = normalizeVercelHost(candidate);
    if (resolved) return resolved;
  }

  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV === 'production') {
    return DEFAULT_PRODUCTION_SITE_URL;
  }

  if (explicitOrigin) return normalizeBaseUrl(explicitOrigin);
  if (headerOrigin) return normalizeBaseUrl(headerOrigin);
  if (configuredUrl) return normalizeBaseUrl(configuredUrl);

  return 'http://localhost:3000';
}

export function extractOriginFromRequest(request: Request): string | null {
  try {
    const fwdHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
    if (fwdHost) {
      const host = fwdHost.split(',')[0].trim();
      const rawProto = request.headers.get('x-forwarded-proto');
      const proto = rawProto
        ? rawProto.split(',')[0].trim()
        : isLocalUrlOrHost(host)
        ? 'http'
        : 'https';
      return `${proto}://${host}`;
    }
    const url = new URL(request.url);
    return url.origin;
  } catch {
    return null;
  }
}
