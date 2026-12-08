import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getCachedActiveClubs } from '@/lib/data/cache';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { parseClubProfile } from '@/lib/clubProfileHelper';
import { getServerNowIso } from '@/lib/utils';
import {
  Building2,
  Calendar,
  Mail,
  ArrowRight,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  Compass,
  FileText,
  CheckCircle2,
  Filter,
} from 'lucide-react';

interface ClubsListingPageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
  }>;
}

const CATEGORY_FILTERS = [
  { label: 'All Societies', value: '' },
  { label: 'Technical Clubs', value: 'Technical Club' },
  { label: 'Engineering & Robotics', value: 'Engineering Club' },
  { label: 'Business & E-Cell', value: 'Business Society' },
  { label: 'Design & Creative', value: 'Design Society' },
];

export default async function PublicClubsListingPage({ searchParams }: ClubsListingPageProps) {
  const [{ q, category }, user, cachedActiveClubs] = await Promise.all([
    searchParams,
    getFastServerUser(),
    getCachedActiveClubs(),
  ]);
  const adminClient = createAdminClient();

  const initialRole = user?.user_metadata?.role || user?.role;
  let isAdmin = initialRole === 'admin';
  let isClub = initialRole === 'club';
  let userClubIds: string[] = [];

  if (user) {
    const [
      { data: prof },
      { data: memberRows },
    ] = await Promise.all([
      isAdmin ? Promise.resolve({ data: { role: 'admin' } }) : adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      adminClient.from('organization_members').select('organization_id').eq('user_id', user.id),
    ]);

    const resolvedRole = prof?.role || initialRole || 'participant';
    isAdmin = resolvedRole === 'admin';
    isClub = resolvedRole === 'club';
    if (memberRows) {
      userClubIds = memberRows.map((m) => m.organization_id);
    }
  }

  let rawClubs: any[] = cachedActiveClubs;
  if (isAdmin) {
    const { data } = await adminClient
      .from('organizations')
      .select('id, name, slug, status, organization_type, official_email, institution_name, description, events(id, status, starts_at)')
      .neq('status', 'deleted')
      .order('name', { ascending: true });
    if (data) rawClubs = data;
  }

  let clubs = rawClubs;
  if (category) {
    const catLower = category.toLowerCase();
    clubs = clubs.filter((c) => (c.organization_type || '').toLowerCase().includes(catLower));
  }
  if (q && q.trim()) {
    const qLower = q.trim().toLowerCase();
    clubs = clubs.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(qLower) ||
        (c.description || '').toLowerCase().includes(qLower)
    );
  }

  // Compute directory aggregates
  const nowMs = new Date(getServerNowIso()).getTime();
  const totalClubs = clubs.length;
  let totalUpcomingEvents = 0;
  for (const c of clubs) {
    const pubEvents = c.events?.filter((e: any) => e.status === 'published') || [];
    totalUpcomingEvents += pubEvents.filter(
      (e: any) => new Date(e.starts_at).getTime() >= nowMs
    ).length;
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 sm:space-y-10">
      {/* Page Header Hero */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 sm:gap-6 border-b border-[#E5E4DF] pb-6 sm:pb-8">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#E9EDFF] text-[#3457D5] text-xs font-semibold uppercase tracking-wider">
            <Building2 className="w-3.5 h-3.5" /> Campus Societies & Guilds
          </div>
          <h1 className="text-2xl sm:text-4xl font-serif font-bold text-[#191B20]">
            Explore Campus Clubs
          </h1>
          <p className="text-sm text-[#686C75] max-w-2xl leading-relaxed">
            Discover approved technical societies, competitive coding chapters, robotics laboratories, and student associations at Global Academy of Technology. Read club missions, browse &quot;About Us&quot; bios, and claim event passes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <Link
              href="/admin/clubs"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#191B20] hover:bg-[#32363E] text-white px-4 py-2.5 rounded-[4px] transition-colors shadow-xs"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Admin Console
            </Link>
          )}

          {isClub && (
            <Link
              href="/club/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors shadow-xs"
            >
              <Users className="w-3.5 h-3.5" /> Club Studio
            </Link>
          )}
        </div>
      </div>

      {/* Directory Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-white border border-[#E5E4DF] rounded-[8px] p-5 shadow-xs">
        <div className="space-y-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
            Campus Societies
          </span>
          <p className="text-2xl font-bold text-[#191B20]">{totalClubs} Approved</p>
          <p className="text-[11px] text-[#287A54] font-medium flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> University verified
          </p>
        </div>

        <div className="space-y-0.5 border-l border-[#E5E4DF] pl-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
            Active Event Passes
          </span>
          <p className="text-2xl font-bold text-[#3457D5]">{totalUpcomingEvents} Open</p>
          <p className="text-[11px] text-[#686C75]">Across upcoming sessions</p>
        </div>

        <div className="col-span-2 sm:col-span-1 space-y-0.5 sm:border-l border-[#E5E4DF] sm:pl-4 pt-3 sm:pt-0 border-t sm:border-t-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
            Institution
          </span>
          <p className="text-sm font-bold text-[#191B20] truncate">Global Academy of Technology</p>
          <p className="text-[11px] text-[#686C75]">Bengaluru, India</p>
        </div>
      </div>

      {/* Search & Category Filter Controls */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          {/* Search Input */}
          <form method="GET" className="w-full sm:max-w-md">
            {category && <input type="hidden" name="category" value={category} />}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-[#686C75]" />
              <input
                suppressHydrationWarning
                type="text"
                name="q"
                defaultValue={q || ''}
                placeholder="Search clubs by name, tagline, or mission..."
                className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-[6px] border border-[#E5E4DF] bg-white text-base sm:text-xs text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none shadow-xs"
              />
            </div>
          </form>

          {/* Quick Clear when filtered */}
          {(q || category) && (
            <Link
              href="/clubs"
              className="text-xs font-semibold uppercase text-[#3457D5] hover:underline self-center"
            >
              Reset Filters
            </Link>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] shrink-0 mr-1 flex items-center gap-1">
            <Filter className="w-3 h-3" /> Filter:
          </span>
          {CATEGORY_FILTERS.map((cat) => {
            const isActive = (!category && cat.value === '') || category === cat.value;
            const targetHref = cat.value
              ? `/clubs?category=${encodeURIComponent(cat.value)}${q ? `&q=${encodeURIComponent(q)}` : ''}`
              : q
              ? `/clubs?q=${encodeURIComponent(q)}`
              : '/clubs';

            return (
              <Link
                key={cat.label}
                href={targetHref}
                className={`px-3 py-1.5 rounded-full border transition-all whitespace-nowrap text-xs font-medium ${
                  isActive
                    ? 'bg-[#191B20] text-white border-[#191B20] shadow-xs'
                    : 'bg-white text-[#191B20] border-[#E5E4DF] hover:border-[#3457D5]/40 hover:bg-[#F7F6F2]'
                }`}
              >
                {cat.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Clubs Grid */}
      {clubs && clubs.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {clubs.map((club: any) => {
            const publishedEvents = club.events?.filter((e: any) => e.status === 'published') || [];
            const upcomingCount = publishedEvents.filter(
              (e: any) => new Date(e.starts_at).getTime() >= nowMs
            ).length;
            const isMyClub = userClubIds.includes(club.id);

            const profile = parseClubProfile(club);
            const displayTagline = profile.short_description || 'Dedicated student society advancing campus technical growth and community engagement.';
            const aboutUsPreview = profile.about_us || 'Join workshops, project build nights, and collaborative sessions.';
            const photoUrl = profile.profile_photo_url;

            return (
              <div
                key={club.id}
                className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 flex flex-col justify-between hover:border-[#3457D5]/60 hover:shadow-md transition-all space-y-5 group"
              >
                <div className="space-y-4">
                  {/* Card Header: Profile Picture + Category/Status Badges */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full border border-[#E5E4DF] overflow-hidden bg-[#F7F6F2] flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                        {photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photoUrl}
                            alt={club.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-[#3457D5] text-white flex items-center justify-center font-serif text-base font-bold">
                            {club.name.substring(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>

                      <div className="space-y-0.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3457D5] block">
                          {club.organization_type || 'Campus Society'}
                        </span>
                        <Badge
                          variant={club.status === 'active' ? 'success' : 'warning'}
                          className="text-[10px] py-0 px-1.5"
                        >
                          {club.status}
                        </Badge>
                      </div>
                    </div>

                    {isMyClub && (
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD] px-2 py-0.5 rounded font-mono shrink-0">
                        My Club
                      </span>
                    )}
                  </div>

                  {/* Club Title & Short Tagline */}
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-serif font-bold text-[#191B20] leading-snug group-hover:text-[#3457D5] transition-colors">
                      <Link href={`/clubs/${club.slug}`}>{club.name}</Link>
                    </h2>
                    <p className="text-xs text-[#191B20] font-medium line-clamp-2 leading-relaxed">
                      {displayTagline}
                    </p>
                  </div>

                  {/* "About Us" Bio Snippet */}
                  <div className="p-3 bg-[#F7F6F2]/70 rounded-[6px] border border-[#E5E4DF]/80 space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#686C75]">
                      <FileText className="w-3 h-3 text-[#3457D5]" /> About Us
                    </div>
                    <p className="text-xs text-[#686C75] line-clamp-2 leading-relaxed italic">
                      &quot;{aboutUsPreview}&quot;
                    </p>
                  </div>
                </div>

                {/* Card Footer: Upcoming events count, email, and CTA */}
                <div className="space-y-3 pt-3 border-t border-[#E5E4DF]/70 text-xs text-[#686C75]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Calendar className="w-3.5 h-3.5 text-[#3457D5]" /> Upcoming Events
                    </span>
                    <span
                      className={`font-semibold px-2 py-0.5 rounded text-[11px] ${
                        upcomingCount > 0
                          ? 'bg-[#E9EDFF] text-[#3457D5]'
                          : 'bg-[#F7F6F2] text-[#686C75]'
                      }`}
                    >
                      {upcomingCount} {upcomingCount === 1 ? 'event' : 'events'}
                    </span>
                  </div>

                  {club.official_email && (
                    <div className="flex items-center gap-1.5 truncate text-[11px]">
                      <Mail className="w-3.5 h-3.5 shrink-0 text-[#686C75]" />
                      <span className="truncate">{club.official_email}</span>
                    </div>
                  )}

                  <Link
                    href={`/clubs/${club.slug}`}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 bg-[#F7F6F2] hover:bg-[#3457D5] text-[#191B20] hover:text-white rounded-[4px] font-semibold text-xs transition-colors shadow-xs"
                  >
                    View Club Profile &amp; Events <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="border border-dashed border-[#E5E4DF] bg-white rounded-[8px] p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded bg-[#F7F6F2] text-[#686C75] flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <p className="text-base font-semibold text-[#191B20]">No matching clubs found</p>
          <p className="text-xs text-[#686C75] max-w-sm mx-auto">
            Try adjusting your search query or selecting a different category filter.
          </p>
          <div className="pt-2">
            <Link
              href="/clubs"
              className="inline-block text-xs font-semibold uppercase text-[#3457D5] hover:underline"
            >
              Clear All Filters
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
