import { requireMember } from '@/lib/auth/session';
import { channelList } from '@/lib/data/community';
import { ChannelNav } from '@/components/community/ChannelNav';

export default async function DiscussLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMember();
  return (
    <div className="screen discuss">
      <ChannelNav channels={JSON.parse(JSON.stringify(await channelList(me.id)))} />
      {children}
    </div>
  );
}
