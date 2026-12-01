import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { CreateEventForm } from '@/components/events/CreateEventForm';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default async function NewEventPage() {
  const user = await getFastServerUser();

  if (!user) {
    redirect('/login?next=/dashboard/events/new');
  }

  const adminClient = createAdminClient();

  const [{ data: profile }, { data: memberRows }] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    adminClient
      .from('organization_members')
      .select('organization_id, organizations(id, name, status)')
      .eq('user_id', user.id),
  ]);

  const isAdmin = profile?.role === 'admin';

  let organizations: { id: string; name: string }[] = [];
  if (memberRows && memberRows.length > 0) {
    organizations = memberRows
      .map((m: any) => m.organizations)
      .filter((o: any) => o && o.status !== 'suspended' && o.status !== 'deleted');
  }

  // If user has not been assigned to a club yet or is an admin, fetch all active clubs
  if (organizations.length === 0 || isAdmin) {
    const { data: allOrgs } = await adminClient
      .from('organizations')
      .select('id, name')
      .neq('status', 'deleted')
      .order('name');
    if (allOrgs && allOrgs.length > 0) {
      organizations = allOrgs;
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <div>
        <Link
          href={isAdmin ? "/admin/dashboard" : "/club/dashboard"}
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20] inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to {isAdmin ? 'Admin Console' : 'Club Studio'}
        </Link>
        <h1 className="text-3xl font-serif font-bold text-[#191B20] mt-3">
          Create Campus Event
        </h1>
        <p className="text-sm text-[#686C75] mt-1">
          Draft and publish hackathons, workshops, or keynotes with automated attendee capacity limits.
        </p>
      </div>

      <CreateEventForm organizations={organizations} isAdmin={isAdmin} />
    </div>
  );
}
