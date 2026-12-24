import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/auth/session';
import { channelList, channelMessages } from '@/lib/data/community';
import { ChannelView } from '@/components/community/ChannelView';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ n?: string }> };

export async function generateMetadata({ params }: Props) {
  const me = await requireMember();
  const { slug } = await params;
  return { title: (await channelList(me.id)).find((c) => c.slug === slug)?.name ?? 'Discuss' };
}

export default async function ChannelPage({ params, searchParams }: Props) {
  const me = await requireMember();
  const { slug } = await params;
  const channel = (await channelList(me.id)).find((c) => c.slug === slug);
  if (!channel) notFound();
  const limit = Math.min(2000, Math.max(50, Number((await searchParams).n) || 50));
  const { messages, more } = await channelMessages(channel.id, limit);
  return (
    <ChannelView key={channel.id} channel={{ id: channel.id, slug, name: channel.name, description: channel.description }} messages={JSON.parse(JSON.stringify(messages))}
      olderHref={more ? `/discuss/${slug}?n=${limit + 50}` : null} viewer={{ id: me.id, isAdmin: me.role === 'admin' }} />
  );
}
