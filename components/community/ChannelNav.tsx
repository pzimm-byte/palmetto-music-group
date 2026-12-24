'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Hash } from 'lucide-react';
import type { Channel } from '@/lib/data/community';
import { Ago } from '@/components/ui';

export function ChannelNav({ channels }: { channels: Channel[] }) {
  const path = usePathname();
  return (
    <div className={path === '/discuss' ? 'channel-list' : 'channel-list channel-list-aside'}>
      <h1 className="screen-title-xl" style={{ padding: '20px 0 12px' }}>Discuss</h1>
      <nav aria-label="Channels" className="stack gap-10">
        {channels.map((c) => (
          <Link key={c.id} href={`/discuss/${c.slug}`} className="song-row channel-row" aria-current={path === `/discuss/${c.slug}` ? 'page' : undefined}>
            <span className="tile tone-a" style={{ width: 44, height: 44 }} aria-hidden="true"><Hash size={20} strokeWidth={2} /></span>
            <span className="min0 stack">
              <span className="song-row-title ellipsis">{c.name}</span>
              <span className="meta ellipsis">{c.description}</span>
            </span>
            <span className="song-row-side">
              {c.last_at && <Ago at={c.last_at} />}
              {c.unread > 0 && <span className="count" data-testid="unread">{c.unread}<span className="sr-only"> new</span></span>}
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
