import { redirect } from 'next/navigation';
import { Dashboard } from '@/components/admin/Dashboard';
import { currentAdmin } from '@/server/http';

export default async function AdminPage() {
  const admin = await currentAdmin();
  if (!admin) redirect('/admin/login');
  return <Dashboard name={admin.username} />;
}
