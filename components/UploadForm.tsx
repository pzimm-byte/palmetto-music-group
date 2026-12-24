'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Music, Upload } from 'lucide-react';
import { MAX_AUDIO_BYTES, formatMB } from '@/lib/format';
import { discardUpload, shareSong } from '@/lib/data/actions';
import { measureAudio, sendFile } from '@/lib/upload-client';
import { ChartPicker, KeyAndTempo, type Chart } from './song/fields';

type AudioInfo = { file: File; sent: number; isWav: boolean; duration: number | null; peaks: number[] | null; measured: boolean; key: string | null; failed: boolean };

function audioKind(name: string): 'ok' | 'wav' | 'bad' {
  if (/\.(mp3|m4a|aac|mp4)$/i.test(name)) return 'ok';
  return /\.wav$/i.test(name) ? 'wav' : 'bad';
}

export function UploadForm({ songs, initialMode, initialSong }: { songs: { id: string; title: string; latest: number }[]; initialMode: 'song' | 'version'; initialSong: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<'song' | 'version'>(initialMode);
  const [songId, setSongId] = useState(initialSong);
  const [audio, setAudio] = useState<AudioInfo | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [chart, setChart] = useState<Chart | null>(null);
  const [chartBusy, setChartBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Leaving the page stops an upload that is still running.
  useEffect(() => () => job.current?.abort(), []);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    setError(null);
    const kind = audioKind(file.name);
    if (kind === 'bad') return setFileError('Choose an MP3, M4A or WAV audio file.');
    if (file.size === 0) return setFileError('That file is empty. Try exporting it again.');
    if (file.size > MAX_AUDIO_BYTES) return setFileError(`That file is ${formatMB(file.size)} MB. The limit is 100 MB. Try exporting an MP3 instead.`);
    job.current?.abort();
    if (audio?.key) void discardUpload(audio.key);
    const ctl = (job.current = new AbortController());
    const patch = (p: Partial<AudioInfo>) => !ctl.signal.aborted && setAudio((a) => (a ? { ...a, ...p } : a));
    setAudio({ file, sent: 0, isWav: kind === 'wav', duration: null, peaks: null, measured: false, key: null, failed: false });

    const { duration, peaks } = await measureAudio(file);
    if (ctl.signal.aborted) return;
    if (!duration) {
      setAudio(null);
      return setFileError("We couldn't read that recording. Try exporting it again as an MP3.");
    }
    patch({ duration, peaks, measured: true });
    const r = await sendFile('audio', file, ctl.signal, (sent) => patch({ sent }));
    if (ctl.signal.aborted) return;
    if (r.ok) patch({ key: r.key });
    else {
      patch({ failed: true });
      setFileError(r.error);
    }
  };

  const remove = () => {
    job.current?.abort();
    if (audio?.key) void discardUpload(audio.key);
    setAudio(null);
    setFileError(null);
  };

  const pct = audio ? Math.min(audio.key ? 100 : 99, Math.floor((audio.sent / audio.file.size) * 100)) : 0;
  const selected = songs.find((s) => s.id === songId);

  const submit = () => {
    setError(null);
    const fd = new FormData(formRef.current!);
    if (mode === 'version' && !songId) return setError('Choose which song this is a new version of.');
    if (!audio?.key || !audio.duration) return setError('Choose an audio file and wait for it to finish.');
    if (chartBusy) return setError('The chord chart is still uploading. Give it a moment.');
    const title = String(fd.get('title') ?? '').trim();
    if (mode === 'song' && !title) return setError('Give the song a title.');
    const tempoRaw = String(fd.get('tempo') ?? '').trim();
    start(async () => {
      const r = await shareSong({
        mode,
        songId: mode === 'version' ? songId : undefined,
        title,
        key: String(fd.get('key') ?? ''),
        tempo: tempoRaw ? Number(tempoRaw) : null,
        lyrics: String(fd.get('lyrics') ?? ''),
        feedbackFocus: String(fd.get('focus') ?? ''),
        status: fd.get('status') === 'draft' ? 'draft' : 'in_review',
        durationSeconds: audio.duration!,
        fileName: audio.file.name,
        audioKey: audio.key!,
        peaks: audio.peaks,
        chart,
      });
      if (!r.ok) setError(r.error);
      else router.push(`/songs/${r.id}`);
    });
  };

  return (
    <div className="screen" style={{ paddingBottom: 140 }}>
      <header className="row between" style={{ padding: '12px 0' }}>
        <Link href="/songs" className="text-link" style={{ color: 'var(--text)', fontWeight: 400, fontSize: 15, marginLeft: -4 }}>
          Cancel
        </Link>
        <h1 style={{ fontWeight: 600, fontSize: 16 }}>{mode === 'song' ? 'New song' : 'New version'}</h1>
        <span style={{ width: 56 }} aria-hidden="true" />
      </header>

      <form
        ref={formRef}
        aria-label="Upload a song"
        className="stack gap-18"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div role="group" aria-label="Upload type" className="segmented">
          <button type="button" aria-pressed={mode === 'song'} onClick={() => setMode('song')}>New song</button>
          <button type="button" aria-pressed={mode === 'version'} onClick={() => setMode('version')}>New version</button>
        </div>

        {mode === 'version' && (
          <div className="stack" style={{ gap: 6 }}>
            <label htmlFor="song" className="field-label">Which song?</label>
            {songs.length === 0 ? (
              <p className="warn-box">You haven&apos;t shared any songs yet. Start with “New song”.</p>
            ) : (
              <select id="song" className="select" value={songId} onChange={(e) => setSongId(e.target.value)} required>
                <option value="">Choose one of your songs</option>
                {songs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} (now v{s.latest})
                  </option>
                ))}
              </select>
            )}
            {selected && <span className="helper">This will be v{selected.latest + 1}.</span>}
          </div>
        )}

        <section aria-label="Audio file" className="stack gap-10">
          <div
            className={`dropzone${drag ? ' drag' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files?.[0]);
            }}
          >
            <span className="round-tint" aria-hidden="true">
              <Upload size={22} strokeWidth={2} />
            </span>
            <input ref={fileRef} id="audio" type="file" aria-label="Audio file" accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav" className="sr-only" tabIndex={-1} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} data-testid="audio-input" />
            <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>
              Choose audio file
            </button>
            <p className="meta">MP3 or M4A recommended, up to 100 MB. WAV works but is about 7× larger.</p>
          </div>
          {fileError && <div className="error-box" role="alert">{fileError}</div>}
          {audio && (
            <div className="card card-14 stack" style={{ padding: '12px 14px', gap: 8 }} data-testid="upload-progress">
              <div className="row" style={{ gap: 10 }}>
                <Music size={20} strokeWidth={2} aria-hidden="true" style={{ color: 'var(--accent)' }} />
                <span className="min0 ellipsis" style={{ fontSize: 14, fontWeight: 500 }}>{audio.file.name}</span>
                <span className="meta tabular">
                  {formatMB(audio.sent)} of {formatMB(audio.file.size)} MB
                </span>
              </div>
              <div className="progress" role="progressbar" aria-label="Upload progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${pct}%` }} />
              </div>
              <div className="row between" style={{ gap: 8 }}>
                <span className="helper">
                {audio.key ? 'Ready to share.' : audio.failed ? 'Upload stopped.' : !audio.measured ? 'Checking the file…' : `Uploading… ${pct}%. You can keep filling in details.`}
                </span>
                <button type="button" className="ghost-btn" onClick={remove}>{audio.key || audio.failed ? 'Remove' : 'Cancel upload'}</button>
              </div>
              {audio.failed && (
                <button type="button" className="btn btn-outline" style={{ alignSelf: 'flex-start' }} onClick={() => pick(audio.file)}>Try again</button>
              )}
              {audio.isWav && <div className="warn-box">WAV files are large. An MP3 export uploads about 7× faster.</div>}
            </div>
          )}
        </section>

        {mode === 'song' && (
          <div className="stack" style={{ gap: 6 }}>
            <label htmlFor="title" className="field-label">Song title</label>
            <input id="title" name="title" className="input" maxLength={120} required autoComplete="off" />
          </div>
        )}

        <KeyAndTempo blank={mode === 'version' ? 'Keep current' : 'Choose'} />

        <div className="stack" style={{ gap: 6 }}>
          <label htmlFor="lyrics" className="field-label">Lyrics</label>
          <textarea id="lyrics" name="lyrics" rows={6} maxLength={20000} className="textarea" placeholder={mode === 'version' ? 'Leave blank to keep the current lyrics' : 'Paste lyrics with verse and chorus labels'} />
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <label htmlFor="focus" className="field-label">Feedback focus</label>
          <textarea id="focus" name="focus" rows={3} className="textarea" placeholder="What feedback are you looking for?" aria-describedby="focus-help" maxLength={1000} />
          <span id="focus-help" className="helper">Shown above the player so listeners know what to listen for.</span>
        </div>

        <ChartPicker current={null} onChange={(c) => setChart(c ?? null)} onBusy={setChartBusy} />

        <fieldset className="stack" style={{ border: 0, margin: 0, padding: 0, gap: 8 }}>
          <legend className="field-label" style={{ marginBottom: 8 }}>Status</legend>
          <label className="radio-card">
            <input type="radio" name="status" value="in_review" defaultChecked />
            <span>
              <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>In review</span>
              <span className="meta">Everyone is asked for feedback</span>
            </span>
          </label>
          <label className="radio-card">
            <input type="radio" name="status" value="draft" />
            <span>
              <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>Draft</span>
              <span className="meta">Visible in the library, no feedback request</span>
            </span>
          </label>
        </fieldset>

        {error && <div className="error-box" role="alert">{error}</div>}
        <button type="submit" className="btn btn-primary btn-lg" style={{ alignSelf: 'center' }} disabled={pending}>
          {pending ? 'Sharing…' : 'Share song'}
        </button>
      </form>
    </div>
  );
}
