import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';
import { Plus, ArrowLeft, Building2, Search } from 'lucide-react';

export default async function AdminClubsListPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login/admin');
  }

  const adminClient = createAdminClient();

  // Verify admin and fetch all clubs in parallel
  const [{ data: profile }, { data: clubs }] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).single(),
    adminClient.from('organizations').select('*').order('created_at', { ascending: false }),
  ]);

  if (profile?.role !== 'admin') {
    redirect('/login/admin');
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E4DF] pb-5">
        <div>
          <Link
            href="/admin/dashboard"
            className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Console
          </Link>
          <h1 className="text-3xl font-serif font-bold text-[#191B20] mt-2">
            Campus Clubs Directory
          </h1>
          <p className="text-sm text-[#686C75]">
            Authorized student societies and their active operational statuses.
          </p>
        </div>

        <Link
          href="/admin/clubs/new"
          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-4 py-2.5 rounded-[4px] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Provision New Club
        </Link>
      </div>

      <div className="bg-white border border-[#E5E4DF] rounded-[6px] overflow-hidden">
        {clubs && clubs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E4DF] bg-[#F7F6F2]/50 text-[#686C75] font-semibold uppercase tracking-wider">
                  <th className="p-4">Club Name & Slug</th>
                  <th className="p-4">Official Email</th>
                  <th className="p-4">Institution</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Created Date</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DF]">
                {clubs.map((club) => (
                  <tr key={club.id} className="hover:bg-[#F7F6F2]/30 transition-colors">
                    <td className="p-4">
                      <p className="font-semibold text-sm text-[#191B20]">{club.name}</p>
                      <p className="text-[#686C75] font-mono text-[11px]">{club.slug}</p>
                    </td>
                    <td className="p-4 text-[#686C75]">
                      {club.official_email || '—'}
                    </td>
                    <td className="p-4 text-[#191B20]">
                      {club.institution_name || 'Global Academy of Technology, Bengaluru'}
                    </td>
                    <td className="p-4">
                      <Badge
                        variant={
                          club.status === 'active'
                            ? 'success'
                            : club.status === 'suspended'
                            ? 'warning'
                            : 'error'
                        }
                      >
                        {club.status}
                      </Badge>
                    </td>
                    <td className="p-4 text-[#686C75]">
                      {formatDate(club.created_at)}
                    </td>
                    <td className="p-4 text-right space-x-2">
                      <Link
                        href={`/admin/clubs/${club.id}`}
                        className="inline-flex items-center text-xs font-semibold text-[#3457D5] hover:underline px-2.5 py-1 bg-[#E9EDFF] rounded"
                      >
                        Manage Club &rarr;
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-xs text-[#686C75]">
            No clubs provisioned in the system.
          </div>
        )}
      </div>
    </div>
  );
}
