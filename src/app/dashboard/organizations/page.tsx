import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { slugify, stripHtmlCommentMeta } from '@/lib/utils';
import { organizationSchema } from '@/lib/validations';
import { revalidatePath } from 'next/cache';
import Link from 'next/link';

export default async function OrganizationsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?next=/dashboard/organizations');
  }

  const adminClient = createAdminClient();

  // Fetch organizations where user is an owner, admin, or organizer
  const { data: memberRows } = await adminClient
    .from('organization_members')
    .select(`
      role,
      organizations (
        id,
        name,
        slug,
        description,
        organization_type,
        created_at
      )
    `)
    .eq('user_id', user.id);

  let orgs = memberRows?.map((m: any) => ({
    ...m.organizations,
    role: m.role,
  })) || [];

  if (orgs.length === 0) {
    const { data: createdOrgs } = await adminClient
      .from('organizations')
      .select('id, name, slug, description, organization_type, created_at')
      .eq('created_by', user.id);

    if (createdOrgs && createdOrgs.length > 0) {
      orgs = createdOrgs.map((o) => ({ ...o, role: 'owner' }));
    }
  }

  async function createOrganizationAction(formData: FormData) {
    'use server';
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) throw new Error('Unauthorized');

    const name = formData.get('name') as string;
    const type = formData.get('organization_type') as string;
    const description = formData.get('description') as string;

    const slug = slugify(name);

    // 1. Insert organization
    const { data: newOrg, error: orgErr } = await supabase
      .from('organizations')
      .insert({
        name,
        slug,
        organization_type: type,
        description,
        created_by: user.id,
      })
      .select('id')
      .single();

    if (orgErr) {
      console.error('Org create error:', orgErr);
      return;
    }

    // 2. Grant owner role to the creator
    await supabase.from('organization_members').insert({
      organization_id: newOrg.id,
      user_id: user.id,
      role: 'owner',
    });

    revalidatePath('/dashboard/organizations');
    revalidatePath('/dashboard');
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="border-b border-[#E5E4DF] pb-5">
        <Link
          href="/dashboard"
          className="text-xs uppercase font-semibold text-[#686C75] hover:text-[#191B20]"
        >
          &larr; Back to Workspace
        </Link>
        <h1 className="text-3xl font-serif font-bold text-[#191B20] mt-2">
          Campus Clubs & Organizations
        </h1>
        <p className="text-sm text-[#686C75] mt-1">
          Manage your student organization credentials, authorized event publishers, and club roles.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Left: Managed Organizations */}
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-[#191B20]">Your Organizations</h2>

          {orgs.length > 0 ? (
            <div className="space-y-3">
              {orgs.map((org: any) => (
                <div
                  key={org.id}
                  className="bg-white border border-[#E5E4DF] rounded-[6px] p-5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-sm text-[#191B20]">{org.name}</h3>
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-[#E9EDFF] text-[#3457D5]">
                      {org.role}
                    </span>
                  </div>
                  <p className="text-xs text-[#686C75] line-clamp-2">{stripHtmlCommentMeta(org.description)}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 bg-white border border-dashed border-[#E5E4DF] rounded-[6px] text-center text-xs text-[#686C75]">
              You are not a member of any campus club yet. Create one below to publish events.
            </div>
          )}
        </div>

        {/* Right: Register New Organization */}
        <div className="bg-white border border-[#E5E4DF] rounded-[8px] p-6 space-y-5">
          <h2 className="text-base font-semibold text-[#191B20]">Register New Club</h2>

          <form action={createOrganizationAction} className="space-y-4">
            <Input
              id="name"
              name="name"
              label="Organization Name"
              placeholder="e.g. Robotics Society"
              required
            />

            <div className="space-y-1.5">
              <label htmlFor="organization_type" className="block text-xs font-semibold uppercase tracking-wider text-[#191B20]">
                Club Type
              </label>
              <select
                name="organization_type"
                id="organization_type"
                required
                className="w-full h-10 px-3 rounded-[6px] border border-[#E5E4DF] bg-white text-sm text-[#191B20] focus:ring-2 focus:ring-[#3457D5] focus:outline-none"
              >
                <option value="Technical Club">Technical Club</option>
                <option value="Academic Society">Academic Society</option>
                <option value="Cultural Club">Cultural Club</option>
                <option value="Sports League">Sports League</option>
                <option value="Student Union">Student Union</option>
              </select>
            </div>

            <Textarea
              id="description"
              name="description"
              label="Mission / Description"
              placeholder="Explain the focus of your student club..."
              required
              rows={3}
            />

            <Button type="submit" variant="primary" className="w-full">
              Create Organization
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
