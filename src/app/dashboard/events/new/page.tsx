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

  const [{ data: profile }, { data: memberRows }, { data: createdOrgs }] = await Promise.all([
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    adminClient
      .from('organization_members')
      .select('organization_id, status, organizations(id, name, status)')
      .eq('user_id', user.id),
    adminClient
      .from('organizations')
      .select('id, name, status')
      .eq('created_by', user.id),
  ]);

  if (profile?.role === 'participant') {
    redirect('/participant/dashboard');
  }

  const isAdmin = profile?.role === 'admin';

  let organizations: { id: string; name: string }[] = [];
  if (isAdmin) {
    const { data: allOrgs } = await adminClient
      .from('organizations')
      .select('id, name')
      .neq('status', 'deleted')
      .order('name');
    if (allOrgs && allOrgs.length > 0) {
      organizations = allOrgs;
    }
  } else {
    const orgMap = new Map<string, { id: string; name: string }>();
    for (const m of (memberRows || []) as any[]) {
      const o = m.organizations;
      if (o && m.status !== 'suspended' && o.status !== 'suspended' && o.status !== 'deleted') {
        orgMap.set(o.id, { id: o.id, name: o.name });
      }
    }
    for (const o of (createdOrgs || []) as any[]) {
      if (o && o.status !== 'suspended' && o.status !== 'deleted') {
        orgMap.set(o.id, { id: o.id, name: o.name });
      }
    }
    organizations = Array.from(orgMap.values());
  }

  if (!isAdmin && organizations.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
        <h1 className="text-2xl font-serif font-bold text-[#191B20]">No Active Club Assigned</h1>
        <p className="text-xs text-[#686C75]">
          Your organizer account does not have an active, non-suspended club linked yet. Contact a university administrator to get assigned or reactivated.
        </p>
        <Link href="/club/dashboard" className="text-xs font-semibold text-[#3457D5] hover:underline">
          Return to Club Studio &rarr;
        </Link>
      </div>
    );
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
