import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getCachedClubBySlug } from '@/lib/data/cache';
import { Badge } from '@/components/ui/badge';
import { EventCard } from '@/components/events/EventCard';
import Link from 'next/link';
import { parseClubProfile } from '@/lib/clubProfileHelper';
import { getServerNowIso } from '@/lib/utils';
import {
  ArrowLeft,
  Building2,
  Mail,
  Calendar,
  Users,
  ShieldAlert,
  Edit3,
  ExternalLink,
  Sparkles,
  FileText,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import type { Event } from '@/types/database';

interface ClubDetailPageProps {
  params: Promise<{ slug: string }>;
}

export default async function PublicClubDetailPage({ params }: ClubDetailPageProps) {
  const { slug } = await params;
  const adminClient = createAdminClient();

  // 1. Fetch cached club + events and user session in parallel
  const [cached, user] = await Promise.all([
    getCachedClubBySlug(slug),
    getFastServerUser(),
  ]);

  if (!cached || !cached.club) {
    notFound();
  }

  const club = cached.club as any;
  const events: (Event & { organizations: { name: string; slug: string } | null })[] = cached.events || [];

  // 2. Fetch auth profile & club membership only when signed in
  const [profRes, memberRes] = user
    ? await Promise.all([
        adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
        adminClient
          .from('organization_members')
          .select('role, status')
          .eq('organization_id', club.id)
          .eq('user_id', user.id)
          .maybeSingle(),
      ])
    : [{ data: null }, { data: null }];

  const nowIso = getServerNowIso();
  const now = new Date(nowIso).getTime();
  const upcomingEvents = events.filter((e) => new Date(e.ends_at).getTime() >= now);
  const pastEvents = events.filter((e) => new Date(e.ends_at).getTime() < now);

  let userRole: string | null = null;
  let isClubOperator = false;

  if (user) {
    userRole = profRes.data?.role || null;
    const membership = memberRes.data;
    if ((membership && membership.status !== 'suspended') || userRole === 'admin' || club.created_by === user.id) {
      isClubOperator = true;
    }
  }

  const profile = parseClubProfile(club);
  const displayTagline =
    profile.short_description ||
    'Dedicated campus society advancing student technical growth and community engagement.';

  const displayAboutUs =
    profile.about_us ||
    'Dedicated student organization hosting technical workshops, competitive hackathons, and guest seminars at Global Academy of Technology.';

  const photoUrl = profile.profile_photo_url;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      {/* Top Breadcrumb Navigation */}
      <div className="flex items-center justify-between">
        <Link
          href="/clubs"
          className="inline-flex items-center gap-1.5 text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Explore Clubs
        </Link>

        {isClubOperator && (
          <Link
            href={`/club/profile?clubId=${club.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
          >
            <Edit3 className="w-3.5 h-3.5" /> Edit Club Profile
          </Link>
        )}
      </div>

      {/* Club Banner Header */}
      <div className="bg-white border border-[#E5E4DF] rounded-[10px] overflow-hidden shadow-xs">
        {/* Decorative Top Accent Bar */}
        <div className="h-3 w-full bg-gradient-to-r from-[#3457D5] via-[#2643AA] to-[#191B20]" />

        <div className="p-4 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-start gap-5">
              {/* Club Profile Picture */}
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-[#E5E4DF] bg-[#F7F6F2] overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoUrl}
                    alt={club.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#3457D5] text-white flex items-center justify-center font-serif text-3xl font-bold">
                    {club.name.substring(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              {/* Title & Tagline */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20]">
                    {club.name}
                  </h1>
                  <Badge variant={club.status === 'active' ? 'success' : 'warning'}>
                    {club.status}
                  </Badge>
                  <span className="text-xs px-2.5 py-0.5 rounded bg-[#E9EDFF] text-[#3457D5] font-semibold">
                    {club.organization_type || 'Campus Society'}
                  </span>
                </div>

                <p className="text-sm font-medium text-[#3457D5] max-w-2xl leading-relaxed">
                  {displayTagline}
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#686C75] pt-1">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#3457D5] shrink-0" />
                    {club.institution_name || 'Global Academy of Technology, Bengaluru'}
                  </span>
                  {club.official_email && (
                    <span className="flex items-center gap-1.5 break-all">
                      <Mail className="w-3.5 h-3.5 text-[#3457D5] shrink-0" />
                      {club.official_email}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Operator Actions */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start">
              {isClubOperator && (
                <>
                  <Link
                    href={`/club/profile?clubId=${club.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] bg-white hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors shadow-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#3457D5]" /> Edit Profile
                  </Link>

                  <Link
                    href="/club/dashboard"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px] transition-colors shadow-xs"
                  >
                    Club Studio &rarr;
                  </Link>
                </>
              )}

              {userRole === 'admin' && (
                <Link
                  href={`/admin/clubs/${club.id}`}
                  className="inline-flex items-center text-xs font-semibold uppercase tracking-wider border border-[#E5E4DF] hover:bg-[#F7F6F2] text-[#191B20] px-3.5 py-2 rounded-[4px] transition-colors"
                >
                  Admin Inspect
                </Link>
              )}
            </div>
          </div>

          {/* Quick Metrics & Highlights Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-[#E5E4DF] text-xs">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#3457D5]" /> Upcoming Events
              </span>
              <p className="text-base font-bold text-[#191B20]">{upcomingEvents.length} Active</p>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#3457D5]" /> Completed Sessions
              </span>
              <p className="text-base font-bold text-[#191B20]">{pastEvents.length} Past</p>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#3457D5]" /> Classification
              </span>
              <p className="font-semibold text-[#191B20] truncate">
                {club.organization_type || 'Student Club'}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#287A54]" /> Verification
              </span>
              <p className="font-semibold text-[#287A54]">Campus Approved</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Layout: About Us + Events */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left Column (2 spans): About Us Bio + Upcoming Events */}
        <div className="lg:col-span-2 space-y-8">
          {/* Detailed "About Us" Section */}
          <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-5 sm:p-7 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3">
              <h2 className="text-lg font-serif font-bold text-[#191B20] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#3457D5]" /> About {club.name}
              </h2>
              {isClubOperator && (
                <Link
                  href={`/club/profile?clubId=${club.id}`}
                  className="text-xs font-semibold text-[#3457D5] hover:underline flex items-center gap-1"
                >
                  <Edit3 className="w-3 h-3" /> Edit Bio
                </Link>
              )}
            </div>

            <div className="text-sm text-[#191B20] leading-relaxed whitespace-pre-line space-y-3">
              {displayAboutUs}
            </div>
          </div>

          {/* Upcoming Events Section */}
          <div className="space-y-5">
            <div className="border-b border-[#E5E4DF] pb-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-serif font-bold text-[#191B20]">
                  Upcoming Events &amp; Passes
                </h2>
                <p className="text-xs text-[#686C75] mt-0.5">
                  Registration passes open to student attendees.
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#E9EDFF] text-[#3457D5]">
                {upcomingEvents.length} {upcomingEvents.length === 1 ? 'event' : 'events'}
              </span>
            </div>

            {upcomingEvents.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {upcomingEvents.map((event) => (
                  <EventCard key={event.id} event={event} nowIso={nowIso} />
                ))}
              </div>
            ) : (
              <div className="border border-dashed border-[#E5E4DF] bg-white rounded-[8px] p-8 text-center space-y-2">
                <Calendar className="w-8 h-8 text-[#686C75] mx-auto opacity-50" />
                <p className="text-sm font-semibold text-[#191B20]">No upcoming events scheduled</p>
                <p className="text-xs text-[#686C75]">
                  Check back soon! {club.name} regularly announces workshops, sprints, and competitions.
                </p>
              </div>
            )}
          </div>

          {/* Past Events Section if any */}
          {pastEvents.length > 0 && (
            <div className="space-y-5 pt-4">
              <div className="border-b border-[#E5E4DF] pb-4">
                <h2 className="text-lg font-serif font-bold text-[#191B20]">
                  Completed Sessions &amp; Archive
                </h2>
                <p className="text-xs text-[#686C75] mt-0.5">
                  Historical sessions previously organized by {club.name}.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 opacity-90">
                {pastEvents.map((event) => (
                  <EventCard key={event.id} event={event} nowIso={nowIso} />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Contact & Club Info Card */}
        <div className="space-y-6">
          <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-5 shadow-xs">
            <h3 className="text-sm font-semibold text-[#191B20] border-b border-[#E5E4DF] pb-3 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#3457D5]" /> Society Snapshot
            </h3>

            <div className="space-y-4 text-xs">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
                  Official Contact Email
                </span>
                <p className="font-medium text-[#191B20] break-all">
                  {club.official_email || 'society@gat.ac.in'}
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
                  Campus Affiliation
                </span>
                <p className="font-medium text-[#191B20]">
                  {club.institution_name || 'Global Academy of Technology'}
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
                  Category
                </span>
                <p className="font-medium text-[#191B20]">
                  {club.organization_type || 'Technical Club'}
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
                  Member Status
                </span>
                <Badge variant={club.status === 'active' ? 'success' : 'warning'}>
                  {club.status === 'active' ? 'Verified Campus Chapter' : club.status}
                </Badge>
              </div>
            </div>

            <div className="pt-2 border-t border-[#E5E4DF]">
              <Link
                href="/clubs"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 border border-[#E5E4DF] hover:bg-[#F7F6F2] text-[#191B20] rounded-[4px] font-semibold text-xs transition-colors"
              >
                Browse All Campus Clubs &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
