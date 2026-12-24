export type SongStatus = 'draft' | 'in_review' | 'review_complete' | 'archived';

export const STATUS_LABEL: Record<SongStatus, string> = {
  in_review: 'In review',
  review_complete: 'Review complete',
  draft: 'Draft',
  archived: 'Archived',
};

export const STATUS_ORDER: SongStatus[] = ['in_review', 'review_complete', 'draft', 'archived'];

export function isStatus(v: unknown): v is SongStatus {
  return typeof v === 'string' && (STATUS_ORDER as string[]).includes(v);
}

/** 102 -> "1:42" */
export function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

export function formatMB(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb < 10 ? mb.toFixed(1) : String(Math.round(mb));
}

/** The group meets in Greenville, SC, so every date is shown in its time zone, on the server and in the browser alike. */
export const TIME_ZONE = 'America/New_York';

export function formatShortDate(d: Date): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: TIME_ZONE }).format(d);
}

/** Whole calendar days between two moments, as a Greenville wall calendar would count them. */
function calendarDays(from: Date, to: Date): number {
  const day = (d: Date) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d));
  return Math.round((day(to) - day(from)) / 86400000);
}

/** "5 min ago", "3 hours ago", "Yesterday", "3 days ago", or "Oct 14" for older dates. */
export function timeAgo(d: Date, now: Date = new Date()): string {
  const mins = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const days = calendarDays(d, now);
  const hours = Math.floor(mins / 60);
  if (days <= 0) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return formatShortDate(d);
}

export type DateTile = { top: string; main: string; long: string };

/** The calendar tile: "THU / 7 PM" within the coming week, otherwise "DEC / 14". */
export function dateTile(d: Date, now: Date = new Date()): DateTile {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: TIME_ZONE }).format(d);
  const time = part({ hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(/\u202f/g, ' ');
  const long = `${part({ weekday: 'long', month: 'long', day: 'numeric' })} at ${time}`;
  const days = calendarDays(now, d);
  if (days >= 0 && days < 7) return { top: part({ weekday: 'short' }).toUpperCase(), main: time, long };
  return { top: part({ month: 'short' }).toUpperCase(), main: part({ day: 'numeric' }), long };
}

export function initials(first: string, last: string): string {
  return `${first.trim()[0] ?? ''}${last.trim()[0] ?? ''}`.toUpperCase();
}

export function greeting(now: Date = new Date(), timeZone = 'America/New_York'): string {
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone }).format(now)) % 24;
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const PEAK_COUNT = 60;

/** Bar heights (px) for the player. `peaks` are 0-100 loudness values measured from the recording. */
export function barHeights(peaks: number[] | null): number[] {
  if (!peaks?.length) return Array.from({ length: PEAK_COUNT }, () => 14); // outline unknown: say so with a flat line
  return peaks.map((p) => 6 + Math.round((clamp(p, 0, 100) / 100) * 58));
}

/** Loudness outline of a recording: RMS per slice, scaled so the loudest slice is 100. */
export function computePeaks(samples: Float32Array, count = PEAK_COUNT): number[] {
  const size = Math.max(1, Math.floor(samples.length / count));
  const rms: number[] = [];
  for (let i = 0; i < count; i++) {
    let sum = 0;
    const from = i * size;
    const to = Math.min(samples.length, from + size);
    for (let j = from; j < to; j++) sum += samples[j] * samples[j];
    rms.push(Math.sqrt(sum / Math.max(1, to - from)));
  }
  const max = Math.max(...rms);
  return rms.map((r) => (max > 0 ? Math.round((r / max) * 100) : 0));
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Avatar colour pairs as token references (never raw colours). */
const AVATAR_TONES = ['tone-a', 'tone-b', 'tone-c', 'tone-d'] as const;
export function avatarTone(id: string): (typeof AVATAR_TONES)[number] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

export const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
export const MAX_CHART_BYTES = 20 * 1024 * 1024;
