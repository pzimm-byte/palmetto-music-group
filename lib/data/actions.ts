'use server';

import { revalidatePath } from 'next/cache';
import { one, query, tx } from '@/lib/db';
import { requireMember } from '@/lib/auth/session';
import { MAX_AUDIO_BYTES, MAX_CHART_BYTES, PEAK_COUNT, isStatus, type SongStatus } from '@/lib/format';
import { deleteFiles, fileSize, uploadUrl } from '@/lib/storage';
import { contentTypeFor, isStorageKey, newKey, type UploadKind } from '@/lib/storage/keys';
import type { PoolClient } from 'pg';
import { isUuid } from './queries';

export type ActionResult = { ok: true; id?: string; at?: number | null } | { ok: false; error: string };

const MAX_BODY = 4000;

function cleanBody(raw: unknown): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || s.length > MAX_BODY) return null;
  return s;
}

async function versionContext(versionId: string) {
  if (!isUuid(versionId)) return null;
  return one<{ song_id: string; writer_id: string; duration_seconds: number }>(
    `select s.id as song_id, s.writer_id, v.duration_seconds from song_versions v join songs s on s.id = v.song_id where v.id = $1`,
    [versionId],
  );
}

/** Top-level feedback. `timestampSeconds` null = applies to the whole song. */
export async function postComment(input: { versionId: string; body: string; timestampSeconds: number | null }): Promise<ActionResult> {
  const me = await requireMember();
  const body = cleanBody(input.body);
  if (!body) return { ok: false, error: 'Write some feedback first (up to 4,000 characters).' };
  const ctx = await versionContext(input.versionId);
  if (!ctx) return { ok: false, error: 'That version no longer exists.' };
  if (ctx.writer_id === me.id) return { ok: false, error: 'Writers reply to feedback on their own songs instead of posting new feedback.' };
  let at: number | null = null;
  if (input.timestampSeconds !== null && input.timestampSeconds !== undefined) {
    const t = Math.round(Number(input.timestampSeconds));
    if (!Number.isFinite(t) || t < 0 || t > ctx.duration_seconds) return { ok: false, error: 'That pin is outside the song.' };
    at = t;
  }
  const row = await one<{ id: string }>(
    'insert into comments (version_id, author_id, timestamp_seconds, body) values ($1, $2, $3, $4) returning id',
    [input.versionId, me.id, at, body],
  );
  revalidatePath(`/songs/${ctx.song_id}`);
  revalidatePath('/');
  return { ok: true, id: row!.id, at };
}

export async function postReply(input: { parentId: string; body: string }): Promise<ActionResult> {
  const me = await requireMember();
  const body = cleanBody(input.body);
  if (!body) return { ok: false, error: 'Write a reply first.' };
  if (!isUuid(input.parentId)) return { ok: false, error: 'That comment no longer exists.' };
  const parent = await one<{ id: string; version_id: string; parent_id: string | null }>(
    'select id, version_id, parent_id from comments where id = $1',
    [input.parentId],
  );
  if (!parent) return { ok: false, error: 'That comment no longer exists.' };
  const rootId = parent.parent_id ?? parent.id; // one level of threading
  const ctx = await versionContext(parent.version_id);
  const row = await one<{ id: string }>(
    'insert into comments (version_id, author_id, parent_id, body) values ($1, $2, $3, $4) returning id',
    [parent.version_id, me.id, rootId, body],
  );
  if (ctx) revalidatePath(`/songs/${ctx.song_id}`);
  return { ok: true, id: row!.id };
}

export async function toggleReaction(commentId: string): Promise<ActionResult & { liked?: boolean; likes?: number }> {
  const me = await requireMember();
  if (!isUuid(commentId)) return { ok: false, error: 'That comment no longer exists.' };
  const exists = await one('select 1 from comments where id = $1', [commentId]);
  if (!exists) return { ok: false, error: 'That comment no longer exists.' };
  const removed = await query('delete from comment_reactions where comment_id = $1 and member_id = $2 returning 1', [commentId, me.id]);
  if (removed.length === 0) {
    await query('insert into comment_reactions (comment_id, member_id) values ($1, $2) on conflict do nothing', [commentId, me.id]);
  }
  const n = await one<{ n: number }>('select count(*)::int as n from comment_reactions where comment_id = $1', [commentId]);
  return { ok: true, liked: removed.length === 0, likes: n?.n ?? 0 };
}

const RATING_COLUMNS = { melody: 'melody', lyrics: 'lyrics', singability: 'singability', theology: 'theology' } as const;
export type RatingCategory = keyof typeof RATING_COLUMNS;

export async function rateVersion(input: { versionId: string; category: RatingCategory; value: number }): Promise<ActionResult> {
  const me = await requireMember();
  const col = RATING_COLUMNS[input.category];
  if (!col) return { ok: false, error: 'Unknown rating.' };
  const v = Math.round(Number(input.value));
  if (!(v >= 1 && v <= 5)) return { ok: false, error: 'Ratings are 1 to 5.' };
  const ctx = await versionContext(input.versionId);
  if (!ctx) return { ok: false, error: 'That version no longer exists.' };
  if (ctx.writer_id === me.id) return { ok: false, error: "Writers don't rate their own songs." };
  await query(
    `insert into ratings (version_id, member_id, ${col}) values ($1, $2, $3)
     on conflict (version_id, member_id) do update set ${col} = excluded.${col}, updated_at = now()`,
    [input.versionId, me.id, v],
  );
  revalidatePath(`/songs/${ctx.song_id}`);
  return { ok: true };
}

/** Writer tools: "Mark complete" / "Reopen". Only the song's writer may change it. */
export async function setReviewComplete(input: { songId: string; complete: boolean }): Promise<ActionResult> {
  const me = await requireMember();
  if (!isUuid(input.songId)) return { ok: false, error: 'Song not found.' };
  const song = await one<{ writer_id: string }>('select writer_id from songs where id = $1', [input.songId]);
  if (!song) return { ok: false, error: 'Song not found.' };
  if (song.writer_id !== me.id) return { ok: false, error: 'Only the writer can change this.' };
  await query('update songs set status = $1 where id = $2', [input.complete ? 'review_complete' : 'in_review', input.songId]);
  revalidatePath(`/songs/${input.songId}`);
  revalidatePath('/songs');
  revalidatePath('/');
  return { ok: true };
}

/** Removes a comment (and its replies). Members may remove their own; admins may remove any, including anonymous ones. */
export async function deleteComment(commentId: string): Promise<ActionResult> {
  const me = await requireMember();
  if (!isUuid(commentId)) return { ok: false, error: 'That comment no longer exists.' };
  const row = await one<{ author_id: string | null; song_id: string }>(
    'select c.author_id, v.song_id from comments c join song_versions v on v.id = c.version_id where c.id = $1',
    [commentId],
  );
  if (!row) return { ok: false, error: 'That comment no longer exists.' };
  if (me.role !== 'admin' && row.author_id !== me.id) return { ok: false, error: 'You can only delete your own comments.' };
  await query('delete from comments where id = $1', [commentId]);
  revalidatePath(`/songs/${row.song_id}`);
  revalidatePath('/');
  return { ok: true };
}

const LIMITS: Record<UploadKind, { bytes: number; error: string; type: string }> = {
  audio: { bytes: MAX_AUDIO_BYTES, error: 'Audio files can be up to 100 MB.', type: 'Choose an MP3, M4A or WAV audio file.' },
  chart: { bytes: MAX_CHART_BYTES, error: 'Chord charts can be up to 20 MB.', type: 'Chord charts need to be a PDF.' },
};

/** Step 1 of an upload: hands the browser a short-lived link to send one file straight to storage. */
export async function startUpload(input: { kind: UploadKind; fileName: string; size: number }): Promise<
  { ok: true; key: string; url: string; contentType: string } | { ok: false; error: string }
> {
  const me = await requireMember();
  const limit = LIMITS[input.kind];
  if (!limit) return { ok: false, error: 'Unknown file.' };
  if (!contentTypeFor(input.kind, String(input.fileName))) return { ok: false, error: limit.type };
  const size = Math.round(Number(input.size));
  if (!(size > 0)) return { ok: false, error: 'That file is empty.' };
  if (size > limit.bytes) return { ok: false, error: limit.error };

  // Files that were sent but never shared are cleaned up after a day.
  const stale = await query<{ key: string }>(`delete from pending_uploads where created_at < now() - interval '1 day' returning key`);
  await deleteFiles(stale.map((r) => r.key));

  const key = newKey(input.kind, input.fileName);
  try {
    const link = await uploadUrl(key);
    await query('insert into pending_uploads (key, member_id, kind, size) values ($1, $2, $3, $4)', [key, me.id, input.kind, size]);
    return { ok: true, key, ...link };
  } catch (e) {
    console.error('startUpload failed', e);
    return { ok: false, error: "File storage isn't available right now. Try again in a few minutes." };
  }
}

/** Throws away a file the member picked and then replaced or removed. */
export async function discardUpload(key: string): Promise<void> {
  const me = await requireMember();
  const rows = await query<{ key: string }>('delete from pending_uploads where key = $1 and member_id = $2 returning key', [key, me.id]);
  await deleteFiles(rows.map((r) => r.key));
}

/** Confirms the file really arrived, belongs to this member and is within the limit. Returns its true size. */
async function arrived(key: unknown, kind: UploadKind, memberId: string): Promise<{ ok: true; key: string; size: number } | { ok: false; error: string }> {
  if (typeof key !== 'string' || !isStorageKey(key)) return { ok: false, error: kind === 'audio' ? 'Choose an audio file first.' : 'Attach the chord chart again.' };
  const mine = await one('select 1 from pending_uploads where key = $1 and member_id = $2 and kind = $3', [key, memberId, kind]);
  const size = mine ? await fileSize(key) : null;
  if (!size) return { ok: false, error: "That file didn't finish uploading. Choose it again." };
  if (size > LIMITS[kind].bytes) {
    await discardUpload(key);
    return { ok: false, error: LIMITS[kind].error };
  }
  return { ok: true, key, size };
}

class Refused extends Error {}

/** Marks the file as used. Fails if a second tap already used it, so one upload never becomes two versions. */
async function claim(c: PoolClient, key: string, memberId: string) {
  const r = await c.query('delete from pending_uploads where key = $1 and member_id = $2', [key, memberId]);
  if (!r.rowCount) throw new Refused('That file was already shared.');
}

async function refusable(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
}

function cleanTempo(raw: unknown): number | null | 'bad' {
  if (raw === null || raw === undefined || raw === '') return null;
  const t = Math.round(Number(raw));
  return t >= 20 && t <= 300 ? t : 'bad';
}

function cleanPeaks(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length !== PEAK_COUNT) return null;
  const out = raw.map((n) => Math.round(Number(n)));
  return out.every((n) => n >= 0 && n <= 100) ? out : null;
}

const cleanText = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');

export type UploadInput = {
  mode: 'song' | 'version';
  songId?: string;
  title?: string;
  key?: string;
  tempo?: number | null;
  lyrics?: string;
  feedbackFocus?: string;
  status?: 'in_review' | 'draft';
  durationSeconds: number;
  fileName: string;
  audioKey: string;
  peaks: number[] | null;
  chart?: { key: string; name: string } | null;
};

/** Step 2: attaches the uploaded file(s) to a new song or a new version. */
export async function shareSong(input: UploadInput): Promise<ActionResult> {
  const me = await requireMember();
  const duration = Math.round(Number(input.durationSeconds));
  if (!Number.isFinite(duration) || duration < 1) return { ok: false, error: 'Choose an audio file first.' };
  if (duration > 60 * 60) return { ok: false, error: 'Recordings can be up to an hour long.' };
  const status = input.status === 'draft' ? 'draft' : 'in_review';
  const tempo = cleanTempo(input.tempo);
  if (tempo === 'bad') return { ok: false, error: 'Tempo should be between 20 and 300 BPM.' };
  const version = input.mode === 'version';
  if (version && (!input.songId || !isUuid(input.songId))) return { ok: false, error: 'Choose which song this is a new version of.' };
  const title = cleanText(input.title, 1000);
  if (!version && !title) return { ok: false, error: 'Give the song a title.' };
  if (!version && title.length > 120) return { ok: false, error: 'Keep the title under 120 characters.' };

  const audio = await arrived(input.audioKey, 'audio', me.id);
  if (!audio.ok) return audio;
  const chart = input.chart ? await arrived(input.chart.key, 'chart', me.id) : null;
  if (chart && !chart.ok) return chart;
  const chartName = cleanText(input.chart?.name, 200) || 'chord-chart.pdf';
  const peaks = cleanPeaks(input.peaks);
  const fileName = cleanText(input.fileName, 200);
  let replacedChart: string | null = null;

  const result = await refusable(() =>
    tx(async (c) => {
      await claim(c, audio.key, me.id);
      if (chart) await claim(c, chart.key, me.id);
      let songId = input.songId as string;
      let n = 1;
      if (version) {
        const s = await c.query<{ writer_id: string; chord_chart_key: string | null }>('select writer_id, chord_chart_key from songs where id = $1 for update', [songId]);
        if (!s.rows[0]) throw new Refused('Song not found.');
        if (s.rows[0].writer_id !== me.id) throw new Refused('You can only add versions to your own songs.');
        n = (await c.query<{ n: number }>('select coalesce(max(version_number), 0)::int + 1 as n from song_versions where song_id = $1', [songId])).rows[0].n;
        // Blank fields keep what the song already has.
        await c.query(
          `update songs set status = $2,
             feedback_focus = coalesce(nullif($3, ''), feedback_focus), lyrics = coalesce(nullif($4, ''), lyrics),
             key = coalesce(nullif($5, ''), key), tempo = coalesce($6, tempo)
           where id = $1`,
          [songId, status, cleanText(input.feedbackFocus, 1000), cleanText(input.lyrics, 20000), cleanText(input.key, 12), tempo],
        );
        if (chart) replacedChart = s.rows[0].chord_chart_key;
      } else {
        const s = await c.query<{ id: string }>(
          `insert into songs (writer_id, title, key, tempo, lyrics, feedback_focus, status) values ($1, $2, nullif($3, ''), $4, $5, $6, $7) returning id`,
          [me.id, title, cleanText(input.key, 12), tempo, cleanText(input.lyrics, 20000), cleanText(input.feedbackFocus, 1000), status],
        );
        songId = s.rows[0].id;
      }
      if (chart) await setChart(c, songId, chart.key, chartName, chart.size);
      await c.query(
        'insert into song_versions (song_id, version_number, audio_key, duration_seconds, file_size, peaks, notes) values ($1, $2, $3, $4, $5, $6, $7)',
        [songId, n, audio.key, duration, audio.size, peaks, fileName],
      );
      return { ok: true as const, id: songId };
    }),
  );
  if (result.ok) {
    await deleteFiles([replacedChart]);
    revalidatePath('/', 'layout');
  }
  return result;
}

async function setChart(c: PoolClient, songId: string, key: string | null, name: string | null, size: number | null) {
  await c.query('update songs set chord_chart_key = $2, chord_chart_name = $3, chord_chart_size = $4, chord_chart_pages = null where id = $1', [songId, key, name, size]);
}

export type SongEdit = {
  songId: string;
  title: string;
  key: string;
  tempo: number | null;
  lyrics: string;
  feedbackFocus: string;
  status: SongStatus;
  /** undefined = leave it, null = remove it */
  chart?: { key: string; name: string } | null;
};

/** The song's writer or an admin. */
async function editableSong(songId: string) {
  const me = await requireMember();
  if (!isUuid(songId)) return { me, song: null };
  const song = await one<{ id: string; writer_id: string; chord_chart_key: string | null }>('select id, writer_id, chord_chart_key from songs where id = $1', [songId]);
  return { me, song: song && (song.writer_id === me.id || me.role === 'admin') ? song : null };
}

export async function updateSong(input: SongEdit): Promise<ActionResult> {
  const { me, song } = await editableSong(input.songId);
  if (!song) return { ok: false, error: 'Only the writer or an admin can edit this song.' };
  const title = cleanText(input.title, 1000);
  if (!title) return { ok: false, error: 'Give the song a title.' };
  if (title.length > 120) return { ok: false, error: 'Keep the title under 120 characters.' };
  const tempo = cleanTempo(input.tempo);
  if (tempo === 'bad') return { ok: false, error: 'Tempo should be between 20 and 300 BPM.' };
  if (!isStatus(input.status)) return { ok: false, error: 'Choose a status.' };
  const chart = input.chart ? await arrived(input.chart.key, 'chart', me.id) : null;
  if (chart && !chart.ok) return chart;

  const result = await refusable(() =>
    tx(async (c) => {
      await c.query(
        `update songs set title = $2, key = nullif($3, ''), tempo = $4, lyrics = $5, feedback_focus = $6, status = $7 where id = $1`,
        [song.id, title, cleanText(input.key, 12), tempo, cleanText(input.lyrics, 20000), cleanText(input.feedbackFocus, 1000), input.status],
      );
      if (chart) {
        await claim(c, chart.key, me.id);
        await setChart(c, song.id, chart.key, cleanText(input.chart?.name, 200) || 'chord-chart.pdf', chart.size);
      } else if (input.chart === null) await setChart(c, song.id, null, null, null);
      return { ok: true as const, id: song.id };
    }),
  );
  if (result.ok) {
    if (input.chart !== undefined) await deleteFiles([song.chord_chart_key]);
    revalidatePath('/', 'layout');
  }
  return result;
}

/** Deletes the song with every version, comment and rating, then its files. */
export async function deleteSong(songId: string): Promise<ActionResult> {
  const { song } = await editableSong(songId);
  if (!song) return { ok: false, error: 'Only the writer or an admin can delete this song.' };
  const files = await query<{ audio_key: string | null }>('select audio_key from song_versions where song_id = $1', [song.id]);
  await query('delete from songs where id = $1', [song.id]);
  await deleteFiles([song.chord_chart_key, ...files.map((f) => f.audio_key)]);
  revalidatePath('/', 'layout');
  return { ok: true };
}
