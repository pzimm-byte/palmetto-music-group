import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireAdmin } from '@/lib/auth/session';
import { allMembers, recentComments, storageUsed } from '@/lib/data/community';
import { formatMB } from '@/lib/format';
import { MemberAdmin } from '@/components/community/MemberAdmin';
import { CommentAdmin } from '@/components/community/CommentAdmin';

export const metadata = { title: 'Admin' };

const PAGE = 20;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const me = await requireAdmin();
  const n = Math.min(500, Math.max(PAGE, Number((await searchParams).n) || PAGE));
  const [members, used, comments] = await Promise.all([allMembers(), storageUsed(), recentComments(n + 1)]);
  const limitGb = Number(process.env.STORAGE_LIMIT_GB) || 10;
  const pct = Math.min(100, (used.bytes / (limitGb * 1024 ** 3)) * 100);
  const size = used.bytes >= 1024 ** 3 ? `${(used.bytes / 1024 ** 3).toFixed(1)} GB` : `${formatMB(used.bytes)} MB`;
  return (
    <div className="screen">
      <header style={{ padding: '12px 0 12px' }}>
        <Link href="/profile" className="text-link"><ArrowLeft size={18} strokeWidth={2.4} aria-hidden="true" /> Profile</Link>
        <h1 className="screen-title-xl">Admin</h1>
      </header>
      <main className="stack gap-22">
        <MemberAdmin members={members} meId={me.id} />
        <section className="stack gap-10" aria-labelledby="storage">
          <h2 id="storage" className="section-heading">Storage</h2>
          <div className="card card-16 pad-16 stack gap-10">
            <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600 }}>{size} of {limitGb} GB used</span>
              <span className="meta">{used.files} {used.files === 1 ? 'file' : 'files'}</span>
            </div>
            <div className="progress" role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${pct}%` }} /></div>
            {pct > 80 && <p className="warn-box">Storage is nearly full. Deleting old songs, or raising the plan, frees up room.</p>}
          </div>
        </section>
        <section className="stack gap-10" aria-labelledby="comments">
          <h2 id="comments" className="section-heading">Recent comments</h2>
          <CommentAdmin comments={JSON.parse(JSON.stringify(comments.slice(0, n)))} />
          {comments.length > n && <Link href={`/admin?n=${n + PAGE}`} scroll={false} className="btn btn-outline" style={{ alignSelf: 'center' }}>Show more comments</Link>}
        </section>
      </main>
    </div>
  );
}
