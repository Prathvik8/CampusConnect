import { redirect } from 'next/navigation';

export default async function AdminSettlementsPage() {
  // Administrators do not have financial access. Direct payments route straight to clubs.
  redirect('/admin/dashboard');
}
