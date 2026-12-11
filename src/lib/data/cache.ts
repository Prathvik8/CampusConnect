import { unstable_cache } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { getEffectiveRegistrationStatus } from '@/lib/eventOperationsHelper';

/**
 * Shared short-TTL Next.js Data Cache for public read-heavy catalog queries.
 * Eliminates repeated 700-1000ms remote Supabase roundtrips on every navigation.
 * Explicitly invalidated via `updateTag('events')` and `updateTag('clubs')`.
 */

const PUBLISHED_EVENT_COLS =
  'id, title, slug, category, venue, starts_at, ends_at, registration_deadline, capacity, status, organization_id, poster_path, is_paid, price, description, created_at, organizations(name, slug)';

async function attachRegistrationCounts(adminClient: ReturnType<typeof createAdminClient>, events: any[]) {
  if (!events || events.length === 0) return [];
  const eventIds = events.map((e) => e.id).filter(Boolean);
  if (eventIds.length === 0) return events;

  const { data: regRows } = await adminClient
    .from('registrations')
    .select('event_id, status, ticket_token_hash')
    .in('event_id', eventIds);

  const countMap: Record<string, number> = {};
  for (const reg of regRows || []) {
    if (getEffectiveRegistrationStatus(reg) === 'registered') {
      countMap[reg.event_id] = (countMap[reg.event_id] || 0) + 1;
    }
  }

  return events.map((ev) => ({
    ...ev,
    registrations_count: countMap[ev.id] || 0,
  }));
}

export const getCachedPublishedEvents = unstable_cache(
  async () => {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient
      .from('events')
      .select(PUBLISHED_EVENT_COLS)
      .eq('status', 'published')
      .order('starts_at', { ascending: true });

    if (error || !data) return [];
    return attachRegistrationCounts(adminClient, data as any[]);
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
        *,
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

    const enrichedEvents = await attachRegistrationCounts(adminClient, (events as any[]) || []);

    return {
      club: club as any,
      events: enrichedEvents,
    };
  },
  ['club-by-slug'],
  { revalidate: 45, tags: ['clubs', 'events'] }
);
