'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ArrowLeft, ArrowRight, Pin, Plus, Send, ThumbsUp } from 'lucide-react';
import type { Post } from '@/lib/data/community';
import { deleteAnnouncement, deleteAnnouncementReply, replyToAnnouncement, saveAnnouncement, toggleAnnouncementLike } from '@/lib/data/community-actions';
import { dateTile } from '@/lib/format';
import { Avatar, DateTile } from '@/components/bits';
import { Ago, ConfirmButton, Linkified } from '@/components/ui';

type Viewer = { id: string; isAdmin: boolean };
type Song = { id: string; title: string };

export function AnnouncementBoard({ posts, songs, show, viewer }: { posts: Post[]; songs: Song[]; show: 'upcoming' | 'past'; viewer: Viewer }) {
  const [editing, setEditing] = useState<string | null>(null); // post id or "new"
  const past = posts.filter((p) => p.past);
  const upcoming = posts.filter((p) => !p.past);
  const list = show === 'past' ? past : upcoming;
  return (
    <div className="screen">
      <header className="stack gap-10" style={{ padding: '12px 0 8px' }}>
        <Link href="/" className="text-link" style={{ alignSelf: 'flex-start' }}>
          <ArrowLeft size={18} strokeWidth={2.4} aria-hidden="true" /> Home
        </Link>
        <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <h1 className="screen-title-xl">Announcements</h1>
          {viewer.isAdmin && (
            <button className="btn btn-outline" style={{ padding: '0 16px' }} onClick={() => setEditing('new')}>
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" /> New
            </button>
          )}
        </div>
        <nav className="pills" aria-label="Show">
          <Link href="/announcements" className="pill" aria-current={show === 'upcoming' ? 'true' : undefined}>Upcoming · {upcoming.length}</Link>
          <Link href="/announcements?show=past" className="pill" aria-current={show === 'past' ? 'true' : undefined}>Past · {past.length}</Link>
        </nav>
      </header>
      <main className="stack gap-12" style={{ paddingTop: 8 }}>
        {editing === 'new' && <Editor songs={songs} onDone={() => setEditing(null)} />}
        {list.length === 0 && editing !== 'new' && (
          <p className="card pad-16 meta" role="status">{show === 'past' ? 'Nothing here yet.' : 'No upcoming announcements right now.'}</p>
        )}
        {list.map((p) =>
          editing === p.id ? <Editor key={p.id} post={p} songs={songs} onDone={() => setEditing(null)} /> : <Card key={p.id} post={p} viewer={viewer} onEdit={() => setEditing(p.id)} />,
        )}
      </main>
    </div>
  );
}

function Card({ post: p, viewer, onEdit }: { post: Post; viewer: Viewer; onEdit: () => void }) {
  const router = useRouter();
  const [replyOpen, setReplyOpen] = useState(false);
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tile = p.event_at ? dateTile(new Date(p.event_at)) : null;
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? 'That didn’t work. Try again.'));
      if (r.ok) {
        done?.();
        router.refresh();
      }
    });

  return (
    <article className="card pad-16 stack gap-10" data-testid="announcement">
      {p.pinned && !p.past && (
        <div className="eyebrow row" style={{ gap: 6 }}><Pin size={14} strokeWidth={2} aria-hidden="true" /> Pinned</div>
      )}
      <div className="row" style={{ gap: 14 }}>
        {tile && <DateTile tile={tile} brand={p.pinned && !p.past} />}
        <div className="min0 stack" style={{ gap: 2 }}>
          <h2 className="break" style={{ fontWeight: 700, fontSize: 17, lineHeight: 1.25 }}>{p.title}</h2>
          {(tile || p.details) && <p className="meta break" suppressHydrationWarning>{[tile?.long, p.details].filter(Boolean).join(' · ')}</p>}
        </div>
      </div>
      {p.body && <p className="break" style={{ fontSize: 14, color: 'var(--text2)', whiteSpace: 'pre-line' }}><Linkified text={p.body} /></p>}
      <div className="row between helper" style={{ flexWrap: 'wrap', gap: 4 }}>
        <span className="break">{p.author_first ? <>Posted by {p.author_first} {p.author_last} · </> : null}<Ago at={p.created_at} /></span>
        {p.song_id && <Link href={`/songs/${p.song_id}`} className="text-link">Open song <ArrowRight size={16} strokeWidth={2.4} aria-hidden="true" /></Link>}
      </div>
      <div className="comment-actions" style={{ flexWrap: 'wrap' }}>
        <button className="ghost-btn" aria-expanded={replyOpen} onClick={() => setReplyOpen((o) => !o)}>Reply</button>
        <button className="ghost-btn" aria-pressed={p.liked} aria-label={`Thumbs up, ${p.likes}`} disabled={pending} onClick={() => act(() => toggleAnnouncementLike(p.id))}>
          <ThumbsUp size={16} strokeWidth={2} aria-hidden="true" /> {p.likes}
        </button>
        {viewer.isAdmin && (
          <>
            <button className="ghost-btn" onClick={onEdit}>Edit</button>
            <ConfirmButton label="Delete" ask="Delete this announcement?" onConfirm={() => deleteAnnouncement(p.id)} />
          </>
        )}
      </div>
      {p.replies.map((r) => (
        <div key={r.id} className="reply" data-testid="reply">
          <div className="row" style={{ gap: 8 }}>
            <Avatar id={r.author_id} first={r.author_first} last={r.author_last} size={28} />
            <span className="break" style={{ fontWeight: 600, fontSize: 13 }}>{r.author_first} {r.author_last}</span>
            <span className="helper">· <Ago at={r.created_at} /></span>
          </div>
          <p className="break" style={{ fontSize: 14, whiteSpace: 'pre-line' }}><Linkified text={r.body} /></p>
          {(viewer.isAdmin || r.author_id === viewer.id) && (
            <div className="comment-actions"><ConfirmButton label="Delete" ariaLabel="Delete reply" ask="Delete this reply?" onConfirm={() => deleteAnnouncementReply(r.id)} /></div>
          )}
        </div>
      ))}
      {replyOpen && (
        <form className="reply-form" onSubmit={(e) => { e.preventDefault(); act(() => replyToAnnouncement(p.id, reply), () => { setReply(''); setReplyOpen(false); }); }}>
          <label htmlFor={`areply-${p.id}`} className="sr-only">Reply to {p.title}</label>
          <input id={`areply-${p.id}`} className="reply-input" placeholder="Write a reply" value={reply} maxLength={2000} onChange={(e) => setReply(e.target.value)} autoFocus />
          <button type="submit" className="send-btn" style={{ width: 44, height: 44 }} aria-label="Send reply" disabled={pending}><Send size={18} strokeWidth={2} aria-hidden="true" /></button>
        </form>
      )}
      {error && <div className="error-box" role="alert">{error}</div>}
    </article>
  );
}

function Editor({ post, songs, onDone }: { post?: Post; songs: Song[]; onDone: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="card pad-16 stack gap-16"
      aria-label={post ? 'Edit announcement' : 'New announcement'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const s = (k: string) => String(f.get(k) ?? '');
        const when = e.currentTarget.elements.namedItem('when') as HTMLInputElement;
        if (when.validity.badInput) return setError('That date and time is not complete.');
        start(async () => {
          const r = await saveAnnouncement({ id: post?.id, title: s('title'), details: s('details'), body: s('body'), eventLocal: s('when'), pinned: f.get('pinned') === 'on', songId: s('song') });
          if (!r.ok) return setError(r.error);
          onDone();
          router.refresh();
        });
      }}
    >
      <h2 style={{ fontWeight: 700, fontSize: 17 }}>{post ? 'Edit announcement' : 'New announcement'}</h2>
      <Field id="a-title" label="Title"><input id="a-title" name="title" className="input" maxLength={120} defaultValue={post?.title} autoFocus autoComplete="off" /></Field>
      <Field id="a-when" label="Date and time (optional)"><input id="a-when" name="when" type="datetime-local" className="input" defaultValue={post?.event_local ?? ''} /></Field>
      <Field id="a-details" label="Place or short detail (optional)"><input id="a-details" name="details" className="input" maxLength={200} placeholder="Choir room · bring one song in progress" defaultValue={post?.details} /></Field>
      <Field id="a-body" label="Message (optional)"><textarea id="a-body" name="body" rows={4} maxLength={4000} className="textarea" defaultValue={post?.body} /></Field>
      <Field id="a-song" label="Link to a song (optional)">
        <select id="a-song" name="song" className="select" defaultValue={post?.song_id ?? ''}>
          <option value="">No song</option>
          {songs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      </Field>
      <label className="radio-card">
        <input type="checkbox" name="pinned" defaultChecked={post?.pinned} />
        <span><span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>Pin to Home</span><span className="meta">Shows at the top of everyone&apos;s Home screen</span></span>
      </label>
      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="ghost-btn" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? 'Saving…' : post ? 'Save changes' : 'Post announcement'}</button>
      </div>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="stack" style={{ gap: 6 }}><label htmlFor={id} className="field-label">{label}</label>{children}</div>;
}
