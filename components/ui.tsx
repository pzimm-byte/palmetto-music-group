'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { timeAgo } from '@/lib/format';

/** "3 hours ago". The server and the browser can land on different minutes, which is fine. */
export function Ago({ at }: { at: Date | string }) {
  const d = new Date(at);
  return <time dateTime={d.toISOString()} suppressHydrationWarning>{timeAgo(d)}</time>;
}

/** Plain text with web links made tappable. Nothing else is interpreted. */
export function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g).map((part, i) =>
        i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="inline-link">{part}</a> : part,
      )}
    </>
  );
}

/** Two-step button for anything that can't be undone. */
export function ConfirmButton({
  label, ask, confirm = 'Delete', onConfirm, className = 'ghost-btn', ariaLabel,
}: {
  label: React.ReactNode; ask: string; confirm?: string; onConfirm: () => Promise<{ ok: boolean; error?: string } | void>; className?: string; ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) yes.current?.focus();
  }, [open]);
  if (!open) {
    return <button type="button" className={className} aria-label={ariaLabel} onClick={() => setOpen(true)}>{label}</button>;
  }
  return (
    <span className="confirm" role="group" aria-label={ask} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <span className="confirm-ask">{error ?? ask}</span>
      <button
        ref={yes}
        type="button"
        className="btn btn-danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await onConfirm();
            if (r && !r.ok) setError(r.error ?? 'That didn’t work. Try again.');
            else setOpen(false);
          })
        }
      >
        {confirm}
      </button>
      <button type="button" className="ghost-btn" onClick={() => { setOpen(false); setError(null); }}>Keep</button>
    </span>
  );
}
