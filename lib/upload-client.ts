import { discardUpload, startUpload } from '@/lib/data/actions';
import type { UploadKind } from '@/lib/storage/keys';
import { computePeaks } from '@/lib/format';

export type SendResult = { ok: true; key: string } | { ok: false; error: string; cancelled?: boolean };

/** Sends one file straight to storage, reporting real bytes sent. */
export async function sendFile(kind: UploadKind, file: File, signal: AbortSignal, onProgress: (sent: number) => void): Promise<SendResult> {
  const cancelled: SendResult = { ok: false, error: 'Cancelled', cancelled: true };
  const link = await startUpload({ kind, fileName: file.name, size: file.size }).catch(() => ({ ok: false as const, error: "We couldn't reach the server. Check your connection and try again." }));
  if (!link.ok) return link;
  if (signal.aborted) {
    void discardUpload(link.key);
    return cancelled;
  }
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    const fail = () => resolve({ ok: false, error: 'The upload stopped before it finished. Check your connection and try again.' });
    xhr.open('PUT', link.url);
    xhr.setRequestHeader('Content-Type', link.contentType);
    xhr.upload.onprogress = (e) => onProgress(Math.min(e.loaded, file.size));
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) return fail();
      onProgress(file.size);
      resolve({ ok: true, key: link.key });
    };
    xhr.onerror = fail;
    xhr.onabort = () => {
      void discardUpload(link.key);
      resolve(cancelled);
    };
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

function metadataDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (v: number | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = setTimeout(() => done(null), 8000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : null);
    a.onerror = () => done(null);
    a.src = url;
  });
}

const DECODE_LIMIT_SECONDS = 20 * 60; // decoding holds the whole recording in memory; skip it for very long ones

/** Length and loudness outline, measured on the member's own device. */
export async function measureAudio(file: File): Promise<{ duration: number | null; peaks: number[] | null }> {
  const duration = await metadataDuration(file);
  if (duration && duration > DECODE_LIMIT_SECONDS) return { duration: Math.round(duration), peaks: null };
  try {
    // A low sample rate keeps memory small on phones and is plenty for 60 bars.
    const buffer = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer());
    return { duration: Math.max(1, Math.round(duration ?? buffer.duration)), peaks: computePeaks(buffer.getChannelData(0)) };
  } catch {
    return { duration: duration ? Math.max(1, Math.round(duration)) : null, peaks: null };
  }
}
