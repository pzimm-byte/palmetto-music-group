import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { requireMember } from '@/lib/auth/session';
import { signOutAction } from '@/lib/auth/actions';
import { librarySongs } from '@/lib/data/queries';
import { Avatar, SongRowCard } from '@/components/bits';
import { PasswordForm } from '@/components/PasswordForm';

export const metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const me = await requireMember();
  const songs = await librarySongs({ writer: me.id });
  return (
    <div className="screen">
      <header style={{ padding: '20px 0 12px' }}><h1 className="screen-title-xl">Profile</h1></header>
      <main className="stack gap-22">
        <section className="card card-16 pad-16 row" style={{ gap: 12, flexWrap: 'wrap' }} aria-label="Your account">
          <Avatar id={me.id} first={me.first_name} last={me.last_name} />
          <div className="min0" style={{ minWidth: 160 }}>
            <div className="break" style={{ fontWeight: 600 }}>{me.first_name} {me.last_name}</div>
            <div className="meta break">{me.email}</div>
          </div>
          <form action={signOutAction}><button type="submit" className="btn btn-outline">Sign out</button></form>
        </section>
        {me.role === 'admin' && (
          <Link href="/admin" className="song-row">
            <span className="tile tone-a" style={{ width: 44, height: 44 }} aria-hidden="true"><ShieldCheck size={20} strokeWidth={2} /></span>
            <span className="min0 stack"><span className="song-row-title">Admin</span><span className="meta">Members, comments and storage</span></span>
            <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
          </Link>
        )}
        <section className="stack gap-10" aria-labelledby="mine">
          <h2 id="mine" className="section-heading">Your songs</h2>
          {songs.length === 0 ? (
            <p className="card card-14 pad-16 meta">You haven&apos;t shared a song yet. <Link href="/upload" className="inline-link">Upload your first one</Link></p>
          ) : (
            songs.map((s, i) => <SongRowCard key={s.id} song={s} index={i} />)
          )}
        </section>
        <section className="stack gap-10" aria-labelledby="pw">
          <h2 id="pw" className="section-heading">Change password</h2>
          <div className="card card-16 pad-16"><PasswordForm /></div>
        </section>
      </main>
    </div>
  );
}
