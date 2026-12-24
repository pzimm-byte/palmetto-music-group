'use client';

import { useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { MAX_CHART_BYTES, formatMB } from '@/lib/format';
import { sendFile } from '@/lib/upload-client';
import { discardUpload } from '@/lib/data/actions';

const KEYS = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B', 'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];

export function KeyAndTempo({ blank, musicalKey = '', tempo = null }: { blank: string; musicalKey?: string; tempo?: number | null }) {
  const keys = musicalKey && !KEYS.includes(musicalKey) ? [musicalKey, ...KEYS] : KEYS;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
      <div className="stack" style={{ gap: 6 }}>
        <label htmlFor="key" className="field-label">Key</label>
        <select id="key" name="key" className="select" defaultValue={musicalKey}>
          <option value="">{blank}</option>
          {keys.map((k) => <option key={k}>{k}</option>)}
        </select>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <label htmlFor="tempo" className="field-label">Tempo (BPM)</label>
        <input id="tempo" name="tempo" type="number" inputMode="numeric" min={20} max={300} className="input" defaultValue={tempo ?? ''} />
      </div>
    </div>
  );
}

export type Chart = { key: string; name: string };

/** Uploads the PDF as soon as it is picked. `onChange(null)` means "no chart", `undefined` means "leave it as it was". */
export function ChartPicker({ current, onChange, onBusy }: { current: string | null; onChange: (c: Chart | null | undefined) => void; onBusy: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const uploaded = useRef<string | null>(null);
  const [name, setName] = useState(current);
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    job.current?.abort();
    if (uploaded.current) void discardUpload(uploaded.current);
    uploaded.current = null;
    if (input.current) input.current.value = '';
    setPct(null);
    setName(null);
    onChange(null);
    onBusy(false);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!/\.pdf$/i.test(file.name)) return setError('Chord charts need to be a PDF.');
    if (file.size > MAX_CHART_BYTES) return setError(`That file is ${formatMB(file.size)} MB. Chord charts can be up to 20 MB.`);
    reset();
    const ctl = (job.current = new AbortController());
    setName(file.name);
    setPct(0);
    onBusy(true);
    const r = await sendFile('chart', file, ctl.signal, (n) => setPct(Math.round((n / file.size) * 100)));
    if (ctl.signal.aborted) return;
    onBusy(false);
    setPct(null);
    if (!r.ok) {
      setName(current); // a failed replacement never loses the chart that was there
      onChange(undefined);
      return setError(r.error);
    }
    uploaded.current = r.key;
    onChange({ key: r.key, name: file.name });
  };

  return (
    <div className="stack" style={{ gap: 6 }}>
      <span className="field-label" id="chart-label">Chord chart (optional)</span>
      <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-labelledby="chart-label" data-testid="chart-input" onChange={(e) => pick(e.target.files?.[0])} />
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="input row min0" style={{ justifyContent: 'center', gap: 8, fontWeight: 500, fontSize: 14 }} onClick={() => input.current?.click()}>
          <FileText size={18} strokeWidth={2} aria-hidden="true" />
          <span className="ellipsis">{pct !== null ? `Uploading ${name}… ${pct}%` : (name ?? 'Attach PDF')}</span>
        </button>
        {name && <button type="button" className="ghost-btn" onClick={reset}>Remove<span className="sr-only"> chord chart</span></button>}
      </div>
      {error && <div className="error-box" role="alert">{error}</div>}
    </div>
  );
}
