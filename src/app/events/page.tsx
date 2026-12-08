import { Suspense } from 'react';
import { getCachedPublishedEvents } from '@/lib/data/cache';
import { EventCard } from '@/components/events/EventCard';
import { SearchFilterBar } from '@/components/events/SearchFilterBar';
import type { Event } from '@/types/database';

interface EventsPageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
  }>;
}

export default async function EventsListingPage({ searchParams }: EventsPageProps) {
  const [{ q, category }, allPublished] = await Promise.all([
    searchParams,
    getCachedPublishedEvents(),
  ]);

  let events: (Event & { organizations: { name: string; slug: string } | null })[] = allPublished as any;

  if (category && category !== 'All') {
    events = events.filter((e) => e.category === category);
  }

  if (q && q.trim()) {
    const queryLower = q.trim().toLowerCase();
    events = events.filter((e) => (e.title || '').toLowerCase().includes(queryLower));
  }

  const nowIso = new Date().toISOString();

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6 sm:space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20]">
          Campus Event Directory
        </h1>
        <p className="text-sm text-[#686C75] mt-1">
          Explore upcoming seminars, club meetups, hackathons, and technical workshops.
        </p>
      </div>

      <Suspense fallback={<div className="h-10 bg-white border border-[#E5E4DF] rounded-[6px] animate-pulse" />}>
        <SearchFilterBar currentQuery={q} currentCategory={category} />
      </Suspense>

      {events.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {events.map((event) => (
            <EventCard key={event.id} event={event} nowIso={nowIso} />
          ))}
        </div>
      ) : (
        <div className="border border-dashed border-[#E5E4DF] bg-white rounded-[6px] p-12 text-center">
          <p className="text-sm font-medium text-[#191B20]">No matching events found</p>
          <p className="text-xs text-[#686C75] mt-1">
            Try resetting your search query or choosing another category filter.
          </p>
        </div>
      )}
    </div>
  );
}
