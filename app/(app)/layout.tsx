import { redirect } from 'next/navigation';
import { requireMember } from '@/lib/auth/session';
import { channelList } from '@/lib/data/community';
import { TabBar } from '@/components/TabBar';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMember();
  if (me.must_change_password) redirect('/welcome');
  const unread = (await channelList(me.id)).reduce((n, c) => n + c.unread, 0);
  return (
    <>
      {children}
      <TabBar unread={unread} />
    </>
  );
}
