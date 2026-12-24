import { requireMember } from '@/lib/auth/session';
import { announcements, songChoices } from '@/lib/data/community';
import { AnnouncementBoard } from '@/components/community/AnnouncementBoard';

export const metadata = { title: 'Announcements' };

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const me = await requireMember();
  const isAdmin = me.role === 'admin';
  const [posts, songs, sp] = await Promise.all([announcements(me.id), isAdmin ? songChoices() : [], searchParams]);
  return <AnnouncementBoard posts={JSON.parse(JSON.stringify(posts))} songs={songs} show={sp.show === 'past' ? 'past' : 'upcoming'} viewer={{ id: me.id, isAdmin }} />;
}
