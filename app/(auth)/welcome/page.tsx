import { redirect } from 'next/navigation';
import { requireMember } from '@/lib/auth/session';
import { signOutAction } from '@/lib/auth/actions';
import { PasswordForm } from '@/components/PasswordForm';
import { AuthShell } from '../AuthShell';

export const metadata = { title: 'Welcome' };
export const dynamic = 'force-dynamic';

export default async function WelcomePage() {
  const me = await requireMember();
  if (!me.must_change_password) redirect('/');
  return (
    <AuthShell title={`Welcome, ${me.first_name}`} subtitle="Choose your own password before you start. You'll only do this once.">
      <PasswordForm first />
      <form action={signOutAction}><button type="submit" className="text-link">Sign out</button></form>
    </AuthShell>
  );
}
