import { unstable_cache } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Shared short-TTL Next.js Data Cache for public read-heavy catalog queries.
 * Eliminates repeated 700-1000ms remote Supabase roundtrips on every navigation.
 * Explicitly invalidated via `revalidateTag('events', 'max')` and `revalidateTag('clubs', 'max')`.
 */

const PUBLISHED_EVENT_COLS =
  'id, title, slug, category, venue, starts_at, ends_at, registration_deadline, capacity, status, organization_id, poster_path, is_paid, price, description, created_at, organizations(name, slug)';

export const getCachedPublishedEvents = unstable_cache(
  async () => {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient
      .from('events')
      .select(PUBLISHED_EVENT_COLS)
      .eq('status', 'published')
      .order('starts_at', { ascending: true });

    if (error || !data) return [];
    return data as any[];
  },
  ['published-events-list'],
  { revalidate: 30, tags: ['events'] }
);

export const getCachedEventBySlug = unstable_cache(
  async (slug: string) => {
    const adminClient = createAdminClient();
    let query = adminClient
      .from('events')
      .select('*, organizations(id, name, slug, description)')
      .eq('status', 'published');

    if (/^[0-9a-fA-F-]{36}$/.test(slug)) {
      query = query.or(`slug.eq.${slug},id.eq.${slug}`);
    } else {
      query = query.eq('slug', slug);
    }

    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    return data as any;
  },
  ['event-by-slug'],
  { revalidate: 20, tags: ['events'] }
);

export const getCachedActiveClubs = unstable_cache(
  async () => {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient
      .from('organizations')
      .select(
        `
        id,
        name,
        slug,
        status,
        organization_type,
        official_email,
        institution_name,
        description,
        events (
          id,
          status,
          starts_at
        )
      `
      )
      .eq('status', 'active')
      .order('name', { ascending: true });

    if (error || !data) return [];
    return data as any[];
  },
  ['active-clubs-list'],
  { revalidate: 45, tags: ['clubs', 'events'] }
);

export const getCachedClubBySlug = unstable_cache(
  async (slug: string) => {
    const adminClient = createAdminClient();
    let query = adminClient.from('organizations').select('*').neq('status', 'deleted');

    if (/^[0-9a-fA-F-]{36}$/.test(slug)) {
      query = query.or(`slug.eq.${slug},id.eq.${slug}`);
    } else {
      query = query.eq('slug', slug);
    }

    const { data: club, error } = await query.maybeSingle();
    if (error || !club) return null;

    const { data: events } = await adminClient
      .from('events')
      .select(PUBLISHED_EVENT_COLS)
      .eq('organization_id', club.id)
      .eq('status', 'published')
      .order('starts_at', { ascending: true });

    return {
      club: club as any,
      events: (events as any[]) || [],
    };
  },
  ['club-by-slug'],
  { revalidate: 45, tags: ['clubs', 'events'] }
);
