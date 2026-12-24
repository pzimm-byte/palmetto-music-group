'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { ChevronLeft, Send } from 'lucide-react';
import type { Message } from '@/lib/data/community';
import { deleteMessage, markChannelRead, postMessage } from '@/lib/data/community-actions';
import { Avatar } from '@/components/bits';
import { Ago, ConfirmButton, Linkified } from '@/components/ui';

const REFRESH_MS = 10_000;
const GROUP_MS = 5 * 60_000; // consecutive messages from one person share a header

export function ChannelView({ channel, messages, olderHref, viewer }: {
  channel: { id: string; slug: string; name: string; description: string }; messages: Message[]; olderHref: string | null; viewer: { id: string; isAdmin: boolean };
}) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const newest = messages[messages.length - 1]?.id;
  const seenNewest = useRef<string | undefined>(undefined);

  // New messages arrive while the page is open and visible.
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && router.refresh();
    const t = setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [router]);

  // Open at the latest message, and follow along unless the reader has scrolled up.
  useEffect(() => {
    const doc = document.documentElement;
    const nearEnd = doc.scrollHeight - doc.scrollTop - doc.clientHeight < 320;
    if (seenNewest.current === undefined || (seenNewest.current !== newest && nearEnd)) window.scrollTo({ top: doc.scrollHeight });
    seenNewest.current = newest ?? '';
    if (document.visibilityState === 'visible') void markChannelRead(channel.id);
  }, [newest, channel.id]);

  const send = () => {
    setError(null);
    if (!body.trim()) return setError('Write a message first.');
    start(async () => {
      const r = await postMessage(channel.id, body);
      if (!r.ok) return setError(r.error);
      setBody('');
      router.refresh();
      window.scrollTo({ top: document.documentElement.scrollHeight });
    });
  };

  return (
    <main className="channel">
      <header className="row channel-head" style={{ gap: 4 }}>
        <Link href="/discuss" className="icon-btn channel-back" aria-label="All channels"><ChevronLeft size={22} strokeWidth={2} aria-hidden="true" /></Link>
        <div className="min0">
          <h2 className="ellipsis" style={{ fontWeight: 700, fontSize: 18 }}>{channel.name}</h2>
          <p className="meta ellipsis">{channel.description}</p>
        </div>
      </header>
      {olderHref && <Link href={olderHref} scroll={false} className="btn btn-outline" style={{ alignSelf: 'center' }}>Show earlier messages</Link>}
      {messages.length === 0 ? (
        <p className="card card-16 pad-16 meta">No messages yet. Say hello and start the conversation.</p>
      ) : (
        <ol className="messages" aria-label="Messages">
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const grouped = !!prev && prev.author_id === m.author_id && +new Date(m.created_at) - +new Date(prev.created_at) < GROUP_MS;
            return (
              <li key={m.id} className={grouped ? 'message grouped' : 'message'} data-testid="message">
                <span className="message-avatar">{!grouped && <Avatar id={m.author_id} first={m.author_first} last={m.author_last} />}</span>
                <div className="min0">
                  <div className={grouped ? 'sr-only' : 'break'}>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{m.author_first} {m.author_last}</span> <span className="helper"><Ago at={m.created_at} /></span>
                  </div>
                  <p className="break" style={{ whiteSpace: 'pre-line' }}><Linkified text={m.body} /></p>
                </div>
                {(viewer.isAdmin || m.author_id === viewer.id) && <ConfirmButton label="Delete" ariaLabel="Delete message" ask="Delete this message?" onConfirm={() => deleteMessage(m.id)} />}
              </li>
            );
          })}
        </ol>
      )}
      <form className="composer" aria-label={`Message ${channel.name}`} onSubmit={(e) => { e.preventDefault(); send(); }}>
        {error && <div className="error-box" role="alert">{error}</div>}
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
          <label htmlFor="msg" className="sr-only">Message</label>
          <textarea
            id="msg" rows={1} className="composer-input" placeholder={`Message ${channel.name}`} value={body} maxLength={4000}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends on a keyboard; on phones Enter stays a new line and the button sends.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(hover: hover) and (pointer: fine)').matches) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button type="submit" className="send-btn" aria-label="Send message" disabled={pending}><Send size={20} strokeWidth={2} aria-hidden="true" /></button>
        </div>
      </form>
    </main>
  );
}
