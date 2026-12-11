import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import Link from 'next/link';
import { ArrowLeft, Building2, ExternalLink, ShieldAlert, Sparkles, Users } from 'lucide-react';
import { ClubProfileForm } from '@/components/club/ClubProfileForm';
import { Badge } from '@/components/ui/badge';
import { parseClubProfile } from '@/lib/clubProfileHelper';

interface ClubProfilePageProps {
  searchParams: Promise<{ clubId?: string }>;
}

export default async function ClubProfileManagementPage({ searchParams }: ClubProfilePageProps) {
  const [{ clubId }, user] = await Promise.all([searchParams, getFastServerUser()]);

  if (!user) {
    redirect('/login/club?next=/club/profile');
  }

  const adminClient = createAdminClient();

  // 1 & 2. Fetch user role and club memberships in parallel
  const [{ data: prof }, { data: memberRows }] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    adminClient
      .from('organization_members')
      .select('organization_id, role, status, organizations(*)')
      .eq('user_id', user.id),
  ]);

  if (prof?.role === 'admin') {
    redirect('/admin/dashboard');
  }
  if (prof?.role === 'participant') {
    redirect('/participant/dashboard');
  }

  let clubsList: any[] = (memberRows?.map((m) => m.organizations).filter(Boolean) as any[]) || [];

  // Fallback: check clubs created by user
  if (clubsList.length === 0) {
    const { data: createdOrgs } = await adminClient
      .from('organizations')
      .select('*')
      .eq('created_by', user.id)
      .neq('status', 'deleted');

    if (createdOrgs && createdOrgs.length > 0) {
      clubsList = createdOrgs;
    }
  }

  if (clubsList.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-12 h-12 rounded bg-[#FEF7EB] text-[#A96818] flex items-center justify-center mx-auto">
          <Building2 className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-serif font-bold text-[#191B20]">No Club Account Linked</h1>
        <p className="text-xs text-[#686C75] leading-relaxed max-w-md mx-auto">
          Your account is not linked as an organizer for any active campus society. Please contact the university administrator to obtain club operator permissions.
        </p>
        <div className="pt-2">
          <Link
            href="/clubs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors"
          >
            Explore Campus Clubs &rarr;
          </Link>
        </div>
      </div>
    );
  }

  // Pick target club from URL query or first club
  const activeClub =
    (clubId ? clubsList.find((c) => c.id === clubId) : null) || clubsList[0];

  const isSuspended = activeClub.status === 'suspended' || activeClub.status === 'deleted';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Back and Breadcrumb Link */}
      <div className="flex items-center justify-between">
        <Link
          href="/club/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#686C75] hover:text-[#191B20] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Club Studio
        </Link>

        <Link
          href={`/clubs/${activeClub.slug}`}
          target="_blank"
          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
        >
          View Public Profile <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      {/* Header Banner */}
      <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xs">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#E9EDFF] text-[#3457D5] text-xs font-semibold uppercase tracking-wider">
            <Building2 className="w-3.5 h-3.5" /> Club Management
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#191B20]">
            Edit Club Profile & Branding
          </h1>
          <p className="text-xs text-[#686C75] max-w-xl leading-relaxed">
            Configure your society&apos;s public profile picture, punchy tagline, detailed &quot;About Us&quot; bio, and contact information. Changes appear immediately on the student Explore Clubs directory.
          </p>
        </div>

        {/* Club Switcher if organizer manages multiple clubs */}
        {clubsList.length > 1 && (
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#686C75] uppercase tracking-wider block">
              Managing Organization:
            </label>
            <div className="flex flex-wrap gap-2">
              {clubsList.map((c) => (
                <Link
                  key={c.id}
                  href={`/club/profile?clubId=${c.id}`}
                  className={`text-xs px-3 py-1.5 rounded-[4px] border font-medium transition-colors ${
                    c.id === activeClub.id
                      ? 'bg-[#191B20] text-white border-[#191B20]'
                      : 'bg-white text-[#191B20] border-[#E5E4DF] hover:bg-[#F7F6F2]'
                  }`}
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      {isSuspended && (
        <div className="p-4 bg-[#FDF0F0] border border-[#F8C8C8] rounded-[6px] flex items-start gap-3 text-xs text-[#B43C3C]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Club Status Suspended</p>
            <p className="mt-0.5 text-[#686C75]">
              This club is currently suspended by central administration. Updates will be saved to the database but will not be visible on the public student directory until compliance review is completed.
            </p>
          </div>
        </div>
      )}

      {/* Main Club Profile Form */}
      <ClubProfileForm
        club={{
          ...activeClub,
          profile_photo_url: parseClubProfile(activeClub).profile_photo_url,
          short_description: parseClubProfile(activeClub).short_description,
          about_us: parseClubProfile(activeClub).about_us,
        }}
      />
    </div>
  );
}
