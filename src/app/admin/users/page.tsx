import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getAuthEmailMap } from '@/lib/supabase/emailCache';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';
import { ArrowLeft, Users, Shield, Building2, Search } from 'lucide-react';

interface AdminUsersPageProps {
  searchParams: Promise<{
    q?: string;
    role?: string;
  }>;
}

export default async function AdminUsersPage({ searchParams }: AdminUsersPageProps) {
  const [{ q, role }, user] = await Promise.all([searchParams, getFastServerUser()]);

  if (!user) {
    redirect('/login/admin');
  }

  const adminClient = createAdminClient();

  // 1. Verify admin permissions + fetch profiles, memberships, registrations, and auth emails in ONE parallel roundtrip
  const [
    profileRes,
    profilesRes,
    membershipsRes,
    regRowsRes,
    emailMap,
  ] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).single(),
    adminClient.from('profiles').select('*'),
    adminClient.from('organization_members').select('user_id, role, organization_id, organizations(id, name, slug)'),
    adminClient.from('registrations').select('user_id').eq('status', 'registered'),
    getAuthEmailMap(adminClient, 1000),
  ]);

  if (profileRes.data?.role !== 'admin') {
    redirect('/login/admin');
  }

  const allProfiles = (profilesRes.data || []) as any[];
  const queryError = profilesRes.error;

  // 2. Filter in memory for robust search and role handling
  let filteredProfiles = [...allProfiles];

  if (role && role !== 'all') {
    filteredProfiles = filteredProfiles.filter((p: any) => p.role === role);
  }

  if (q && q.trim()) {
    const queryLower = q.trim().toLowerCase();
    filteredProfiles = filteredProfiles.filter((p: any) => {
      const email = (emailMap[p.id] || p.email || '').toLowerCase();
      const name = (p.full_name || '').toLowerCase();
      return name.includes(queryLower) || email.includes(queryLower);
    });
  }

  // 3. Sort newest first
  filteredProfiles.sort((a: any, b: any) => {
    const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
    return timeB - timeA;
  });

  const totalUsers = allProfiles.length;
  const studentCount = allProfiles.filter((p: any) => p.role === 'participant').length;
  const clubOpCount = allProfiles.filter((p: any) => p.role === 'club').length;
  const adminCount = allProfiles.filter((p: any) => p.role === 'admin').length;

  // 4. Build lookup maps in memory
  const membershipMap: Record<string, { role: string; organizations: { id: string; name: string; slug: string } | null }[]> = {};
  for (const m of (membershipsRes.data || [])) {
    if (!membershipMap[m.user_id]) membershipMap[m.user_id] = [];
    membershipMap[m.user_id].push({ role: m.role, organizations: (m as any).organizations || null });
  }

  const passCountMap: Record<string, number> = {};
  for (const r of (regRowsRes.data || [])) {
    passCountMap[r.user_id] = (passCountMap[r.user_id] || 0) + 1;
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-5">
        <div>
          <Link
            href="/admin/dashboard"
            className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Console
          </Link>
          <h1 className="text-3xl font-serif font-bold text-[#191B20] mt-2">
            Campus User Directory
          </h1>
          <p className="text-sm text-[#686C75]">
            Unified accounts directory connecting students, club operators, and administrators.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/clubs"
            className="text-xs font-semibold uppercase tracking-wider px-3.5 py-2 border border-[#E5E4DF] bg-white rounded-[4px] hover:bg-[#F7F6F2] text-[#191B20]"
          >
            Manage Clubs
          </Link>
          <Link
            href="/admin/clubs/new"
            className="text-xs font-semibold uppercase tracking-wider px-3.5 py-2 bg-[#3457D5] hover:bg-[#2643AA] text-white rounded-[4px]"
          >
            + Provision Club
          </Link>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#686C75]">
            Total Users
          </span>
          <p className="text-2xl font-bold text-[#191B20]">{totalUsers || 0}</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3457D5] flex items-center gap-1">
            <Users className="w-3.5 h-3.5" /> Students
          </span>
          <p className="text-2xl font-bold text-[#3457D5]">{studentCount || 0}</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#287A54] flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5" /> Club Operators
          </span>
          <p className="text-2xl font-bold text-[#287A54]">{clubOpCount || 0}</p>
        </div>

        <div className="p-4 bg-white border border-[#E5E4DF] rounded-[6px] space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A96818] flex items-center gap-1">
            <Shield className="w-3.5 h-3.5" /> Administrators
          </span>
          <p className="text-2xl font-bold text-[#A96818]">{adminCount || 0}</p>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <form method="GET" className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-[#686C75]" />
          <input
            suppressHydrationWarning
            type="text"
            name="q"
            defaultValue={q || ''}
            placeholder="Search by full name or email address..."
            className="w-full h-10 pl-9 pr-3 rounded-[6px] border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
          />
        </div>

        <select
          suppressHydrationWarning
          name="role"
          defaultValue={role || 'all'}
          className="h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
        >
          <option value="all">All Roles</option>
          <option value="participant">Participant Only</option>
          <option value="club">Club Operator Only</option>
          <option value="admin">Administrator Only</option>
        </select>

        <button
          suppressHydrationWarning
          type="submit"
          className="h-10 px-4 bg-[#191B20] hover:bg-[#32363E] text-white text-xs font-semibold uppercase tracking-wider rounded-[6px] transition-colors"
        >
          Filter
        </button>
      </form>

      {/* Users Table */}
      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
        {filteredProfiles && filteredProfiles.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/50 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-4">User Details</th>
                  <th className="p-4">Current Role</th>
                  <th className="p-4">Associated Club(s)</th>
                  <th className="p-4">Passes Claimed</th>
                  <th className="p-4">Joined Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {filteredProfiles.map((prof: any) => {
                  const orgMemberships = membershipMap[prof.id] || [];
                  const passCount = passCountMap[prof.id] || 0;
                  const userEmail = emailMap[prof.id] || prof.email || 'No email';

                  return (
                    <tr key={prof.id} className="hover:bg-[#F7F6F2]/30 transition-colors">
                      <td className="p-4">
                        <p className="font-semibold text-sm text-[#191B20]">{prof.full_name || 'Anonymous User'}</p>
                        <p className="text-[#686C75] font-mono text-[11px]">{userEmail}</p>
                      </td>
                      <td className="p-4">
                        <Badge
                          variant={
                            prof.role === 'admin'
                              ? 'error'
                              : prof.role === 'club'
                              ? 'warning'
                              : 'default'
                          }
                        >
                          {prof.role === 'admin' ? 'Administrator' : prof.role === 'club' ? 'Club Operator' : 'Participant'}
                        </Badge>
                      </td>
                      <td className="p-4 text-[#191B20]">
                        {orgMemberships.length > 0 ? (
                          <div className="space-y-1">
                            {orgMemberships.map((m: any, idx: number) => (
                              <div key={idx} className="flex items-center gap-1 text-xs">
                                <span className="font-medium text-[#3457D5]">
                                   {m.organizations?.name || 'Club'}
                                </span>
                                <span className="text-[10px] text-[#686C75] uppercase">
                                  ({m.role})
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[#686C75]">—</span>
                        )}
                      </td>
                      <td className="p-4 font-medium text-[#191B20]">
                        {passCount} {passCount === 1 ? 'pass' : 'passes'}
                      </td>
                      <td className="p-4 text-[#686C75]">
                        {formatDate(prof.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-xs text-[#686C75] space-y-3">
            <p className="text-sm font-medium text-[#191B20]">No users found matching your search criteria.</p>
            {(q || (role && role !== 'all')) && (
              <p>
                <Link
                  href="/admin/users"
                  className="inline-flex items-center text-xs font-semibold text-[#3457D5] hover:underline"
                >
                  Clear search and filters &rarr;
                </Link>
              </p>
            )}
            {queryError && (
              <p className="text-[#B43C3C] text-[11px] font-mono">
                Error loading users: {queryError.message || JSON.stringify(queryError)}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
