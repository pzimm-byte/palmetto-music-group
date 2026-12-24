'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import type { Notice } from '@/lib/data/community';
import { markNotificationsSeen } from '@/lib/data/community-actions';
import { Avatar } from './bits';
import { Ago } from './ui';

function what(n: Notice) {
  if (n.kind === 'comment') return <>commented on <b>{n.title}</b></>;
  if (n.kind === 'reply') return <>replied on <b>{n.title}</b></>;
  if (n.kind === 'upload') return <>shared v{n.version_number} of <b>{n.title}</b></>;
  return <>announced <b>{n.title}</b></>;
}

export function NotificationBell({ notices }: { notices: Notice[] }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const unread = seen ? 0 : notices.filter((n) => n.unread).length;

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        ref={button}
        className="icon-btn icon-btn-outline"
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          if (unread) {
            setSeen(true);
            void markNotificationsSeen();
          }
        }}
      >
        <Bell size={20} strokeWidth={2} aria-hidden="true" />
        {unread > 0 && <span className="unread-dot" data-testid="bell-unread" />}
      </button>
      {open && (
        <section className="popover" aria-label="Notifications">
          {notices.length === 0 ? (
            <p><b>You&apos;re all caught up.</b></p>
          ) : (
            <ul className="notice-list">
              {notices.map((n) => (
                <li key={`${n.kind}-${n.id}`}>
                  <Link href={n.song_id ? `/songs/${n.song_id}${n.version_number ? `?v=${n.version_number}` : ''}` : '/announcements'} className={n.unread ? 'notice notice-new' : 'notice'}>
                    <Avatar id={n.author_id} first={n.author_first} last={n.author_last} size={32} />
                    <span className="min0 break">
                      <b>{n.author_first ? `${n.author_first} ${n.author_last}` : 'Anonymous'}</b> {what(n)}
                      <br />
                      <span className="helper"><Ago at={n.at} /></span>
                    </span>
                    {n.unread && <span className="sr-only">New</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
