'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { STATUS_LABEL, STATUS_ORDER, type SongStatus } from '@/lib/format';
import { deleteSong, updateSong } from '@/lib/data/actions';
import { ConfirmButton } from '@/components/ui';
import { ChartPicker, KeyAndTempo, type Chart } from './fields';

type Song = { id: string; title: string; key: string; tempo: number | null; lyrics: string; focus: string; status: SongStatus; chart: string | null; writer: string | null };

export function EditSongForm({ song }: { song: Song }) {
  const router = useRouter();
  const [chart, setChart] = useState<Chart | null | undefined>(undefined);
  const [chartBusy, setChartBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (fd: FormData) => {
    setError(null);
    if (chartBusy) return setError('The chord chart is still uploading. Give it a moment.');
    const tempo = String(fd.get('tempo') ?? '').trim();
    start(async () => {
      const r = await updateSong({
        songId: song.id,
        title: String(fd.get('title') ?? ''),
        key: String(fd.get('key') ?? ''),
        tempo: tempo ? Number(tempo) : null,
        lyrics: String(fd.get('lyrics') ?? ''),
        feedbackFocus: String(fd.get('focus') ?? ''),
        status: String(fd.get('status')) as SongStatus,
        chart,
      });
      if (!r.ok) setError(r.error);
      else router.push(`/songs/${song.id}`);
    });
  };

  return (
    <div className="screen" style={{ paddingBottom: 60 }}>
      <header className="row between" style={{ padding: '12px 0' }}>
        <Link href={`/songs/${song.id}`} className="text-link" style={{ color: 'var(--text)', fontWeight: 400, fontSize: 15, marginLeft: -4 }}>Cancel</Link>
        <h1 style={{ fontWeight: 600, fontSize: 16 }}>Edit song</h1>
        <span style={{ width: 56 }} aria-hidden="true" />
      </header>
      <main className="stack gap-22">
        {song.writer && <p className="older-note">You&apos;re editing {song.writer}&apos;s song as an admin.</p>}
        {/* onSubmit rather than action, so a validation error never clears what was typed */}
        <form className="stack gap-18" aria-label="Edit song" noValidate onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
          <div className="stack" style={{ gap: 6 }}>
            <label htmlFor="title" className="field-label">Song title</label>
            <input id="title" name="title" className="input" maxLength={120} defaultValue={song.title} autoComplete="off" />
          </div>
          <KeyAndTempo blank="Not set" musicalKey={song.key} tempo={song.tempo} />
          <div className="stack" style={{ gap: 6 }}>
            <label htmlFor="status" className="field-label">Status</label>
            <select id="status" name="status" className="select" defaultValue={song.status}>
              {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <label htmlFor="lyrics" className="field-label">Lyrics</label>
            <textarea id="lyrics" name="lyrics" rows={10} maxLength={20000} className="textarea" defaultValue={song.lyrics} />
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <label htmlFor="focus" className="field-label">Feedback focus</label>
            <textarea id="focus" name="focus" rows={3} maxLength={1000} className="textarea" defaultValue={song.focus} aria-describedby="focus-help" />
            <span id="focus-help" className="helper">Shown above the player so listeners know what to listen for.</span>
          </div>
          <ChartPicker current={song.chart} onChange={setChart} onBusy={setChartBusy} />
          {error && <div className="error-box" role="alert">{error}</div>}
          <button type="submit" className="btn btn-primary btn-lg" style={{ alignSelf: 'center' }} disabled={pending}>{pending ? 'Saving…' : 'Save changes'}</button>
        </form>
        <section className="danger-zone" aria-label="Delete song">
          <p className="meta">Deleting a song removes every version, recording, comment and rating. This can&apos;t be undone. To keep it but hide it from review, set the status to Archived.</p>
          <ConfirmButton
            label="Delete song"
            className="btn btn-outline-danger"
            ask="Delete this song for good?"
            onConfirm={async () => {
              const r = await deleteSong(song.id);
              if (r.ok) router.replace('/songs');
              return r;
            }}
          />
        </section>
      </main>
    </div>
  );
}
