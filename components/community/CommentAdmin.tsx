'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RecentComment } from '@/lib/data/community';
import { deleteComment } from '@/lib/data/actions';
import { Avatar } from '@/components/bits';
import { Ago, ConfirmButton } from '@/components/ui';

export function CommentAdmin({ comments }: { comments: RecentComment[] }) {
  const router = useRouter();
  if (!comments.length) return <p className="card card-14 pad-16 meta">No comments yet.</p>;
  return (
    <ul className="card card-14 activity-list">
      {comments.map((c) => (
        <li key={c.id} data-testid="admin-comment" style={{ flexWrap: 'wrap' }}>
          <Avatar id={c.author_id} first={c.author_first} last={c.author_last} size={32} />
          <div className="min0" style={{ minWidth: 180 }}>
            <Link href={`/songs/${c.song_id}?v=${c.version_number}`} className="activity-text break">
              <b>{c.author_first ? `${c.author_first} ${c.author_last}` : 'Anonymous'}</b> on <b>{c.song_title}</b> v{c.version_number}
              <br /><span className="activity-when"><Ago at={c.created_at} /></span>
            </Link>
            <p className="break clamp-3" style={{ fontSize: 14, color: 'var(--text2)' }}>{c.body}</p>
          </div>
          <ConfirmButton
            label="Delete" ariaLabel="Delete comment" ask="Delete this comment and any replies?"
            onConfirm={async () => {
              const r = await deleteComment(c.id);
              if (r.ok) router.refresh();
              return r;
            }}
          />
        </li>
      ))}
    </ul>
  );
}
