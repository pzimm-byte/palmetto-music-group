'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import type { AdminMember } from '@/lib/data/community';
import { resetMemberPassword, saveMember, setMemberActive } from '@/lib/data/community-actions';
import { Avatar } from '@/components/bits';
import { ConfirmButton } from '@/components/ui';

type Issued = { name: string; email: string; password: string };

export function MemberAdmin({ members, meId }: { members: AdminMember[]; meId: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);
  const active = members.filter((m) => m.active).length;
  return (
    <section className="stack gap-10" aria-labelledby="members">
      <div className="row between" style={{ gap: 8 }}>
        <h2 id="members" className="section-heading">Members · {active}</h2>
        <button className="btn btn-outline" style={{ padding: '0 16px' }} onClick={() => setEditing('new')}><Plus size={16} strokeWidth={2.4} aria-hidden="true" /> Add member</button>
      </div>
      {issued && <TempPassword issued={issued} onClose={() => setIssued(null)} />}
      {editing === 'new' && <MemberForm isMe={false} onDone={(i) => { setEditing(null); if (i) setIssued(i); }} />}
      <ul className="card card-14 activity-list">
        {members.map((m) => {
          const name = `${m.first_name} ${m.last_name}`;
          if (editing === m.id) return <li key={m.id} style={{ display: 'block' }}><MemberForm member={m} isMe={m.id === meId} onDone={() => setEditing(null)} /></li>;
          return (
            <li key={m.id} data-testid="member" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
              <Avatar id={m.active ? m.id : null} first={m.first_name} last={m.last_name} />
              <div className="min0" style={{ minWidth: 200 }}>
                <div className="break" style={{ fontWeight: 600, fontSize: 14 }}>
                  {name}
                  {m.id === meId && <span className="meta" style={{ fontWeight: 400 }}> · you</span>}
                </div>
                <div className="meta break">{m.email}</div>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {m.role === 'admin' && <span className="tag tag-in_review">Admin</span>}
                  {!m.active && <span className="tag tag-draft">Off</span>}
                  {m.active && m.must_change_password && <span className="tag tag-draft">Hasn&apos;t set a password yet</span>}
                  <span className="helper">{m.songs} {m.songs === 1 ? 'song' : 'songs'}</span>
                </div>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button className="ghost-btn" aria-label={`Edit ${name}`} onClick={() => setEditing(m.id)}>Edit</button>
                {m.id !== meId && (
                  <>
                    {m.active && (
                      <ConfirmButton
                        label="Reset password" ariaLabel={`Reset password for ${name}`} ask={`Give ${m.first_name} a new temporary password?`} confirm="Reset"
                        onConfirm={async () => {
                          const r = await resetMemberPassword(m.id);
                          if (r.ok && r.tempPassword) setIssued({ name, email: m.email, password: r.tempPassword });
                          return r;
                        }}
                      />
                    )}
                    {m.active ? (
                      <ConfirmButton label="Turn off" ariaLabel={`Turn off ${name}`} ask={`Stop ${m.first_name} from signing in? Their songs and comments stay.`} confirm="Turn off" onConfirm={() => setMemberActive(m.id, false)} />
                    ) : (
                      <button className="ghost-btn" aria-label={`Turn on ${name}`} onClick={async () => { await setMemberActive(m.id, true); router.refresh(); }}>Turn on</button>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TempPassword({ issued, onClose }: { issued: Issued; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const message = `Your PBC Songwriters account is ready.\n\nSign in: ${typeof window === 'undefined' ? '' : window.location.origin}\nEmail: ${issued.email}\nTemporary password: ${issued.password}\n\nYou'll choose your own password the first time you sign in.`;
  return (
    <div className="ok-box stack gap-10" role="status" data-testid="temp-password">
      <span><b>{issued.name}</b> can sign in with this temporary password. It won&apos;t be shown again.</span>
      <code className="temp-password">{issued.password}</code>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-primary" onClick={() => navigator.clipboard.writeText(message).then(() => setCopied(true), () => setCopied(false))}>
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{copied ? 'Copied' : 'Copy welcome message'}
        </button>
        <button className="btn btn-outline" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

function MemberForm({ member, isMe, onDone }: { member?: AdminMember; isMe: boolean; onDone: (issued?: Issued) => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = (id: string, label: string, value: string | undefined, type = 'text') => (
    <div className="stack" style={{ gap: 6 }}>
      <label htmlFor={`m-${id}`} className="field-label">{label}</label>
      <input id={`m-${id}`} name={id} type={type} className="input" defaultValue={value} autoComplete="off" maxLength={type === 'email' ? 254 : 80} readOnly={isMe && id === 'email'} />
    </div>
  );
  return (
    <form
      className={member ? 'stack gap-16' : 'card card-16 pad-16 stack gap-16'}
      aria-label={member ? `Edit ${member.first_name} ${member.last_name}` : 'Add member'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const v = { first: String(f.get('first')), last: String(f.get('last')), email: String(f.get('email')), role: f.get('admin') === 'on' ? ('admin' as const) : ('member' as const) };
        start(async () => {
          const r = await saveMember({ ...v, id: member?.id, role: isMe ? 'admin' : v.role });
          if (!r.ok) return setError(r.error);
          onDone(r.tempPassword ? { name: `${v.first.trim()} ${v.last.trim()}`, email: v.email.trim().toLowerCase(), password: r.tempPassword } : undefined);
          router.refresh();
        });
      }}
    >
      {field('first', 'First name', member?.first_name)}
      {field('last', 'Last name', member?.last_name)}
      {field('email', 'Email', member?.email, 'email')}
      {!isMe && (
        <label className="radio-card">
          <input type="checkbox" name="admin" defaultChecked={member?.role === 'admin'} />
          <span><span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>Admin</span><span className="meta">Can manage members, announcements, and any song or comment</span></span>
        </label>
      )}
      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="ghost-btn" onClick={() => onDone()}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? 'Saving…' : member ? 'Save changes' : 'Create account'}</button>
      </div>
    </form>
  );
}
