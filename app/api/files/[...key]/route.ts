import { createWriteStream } from 'node:fs';
import { open, rename, stat, unlink, type FileHandle } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { MAX_AUDIO_BYTES } from '@/lib/format';
import { localPath, prepareLocalPath, storageMode } from '@/lib/storage';
import { checkFileToken } from '@/lib/storage/local-token';
import { contentTypeOfKey, isStorageKey } from '@/lib/storage/keys';

// Stand-in for the storage bucket when STORAGE_MODE=local. Always 404 in production.
type Ctx = { params: Promise<{ key: string[] }> };
const gone = () => new Response('Not found', { status: 404 });

async function authorize(op: 'get' | 'put', req: Request, ctx: Ctx): Promise<string | null> {
  if (storageMode() !== 'local') return null;
  const key = (await ctx.params).key.join('/');
  return isStorageKey(key) && checkFileToken(op, key, new URL(req.url).searchParams.get('t')) ? key : null;
}

export async function PUT(req: Request, ctx: Ctx) {
  const key = await authorize('put', req, ctx);
  if (!key || !req.body) return gone();
  const path = await prepareLocalPath(key);
  const tmp = `${path}.part`;
  let n = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      n += chunk.length;
      cb(n > MAX_AUDIO_BYTES ? new Error('too large') : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as NodeReadableStream), limit, createWriteStream(tmp));
    await rename(tmp, path);
    return new Response(null, { status: 200 });
  } catch {
    await unlink(tmp).catch(() => {});
    return new Response('Upload failed', { status: 400 });
  }
}

export async function GET(req: Request, ctx: Ctx) {
  const key = await authorize('get', req, ctx);
  if (!key) return gone();
  const path = localPath(key);
  const size = await stat(path).then((s) => s.size, () => null);
  if (size === null) return gone();
  const headers = new Headers({ 'content-type': contentTypeOfKey(key), 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600' });
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  let start = 0;
  let end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) {
      start = Number(m[1]);
      if (m[2]) end = Math.min(end, Number(m[2]));
    } else start = Math.max(0, size - Number(m[2]));
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    headers.set('content-range', `bytes ${start}-${end}/${size}`);
  }
  headers.set('content-length', String(end - start + 1));
  return new Response(fileStream(path, start, end), { status: m ? 206 : 200, headers });
}

/** Reads on demand, so a listener who skips ahead or leaves mid-song just stops the reads. */
function fileStream(path: string, start: number, end: number): ReadableStream<Uint8Array> {
  let file: FileHandle | null = null;
  let at = start;
  return new ReadableStream({
    async start() {
      file = await open(path);
    },
    async pull(c) {
      const want = Math.min(256 * 1024, end - at + 1);
      const { bytesRead, buffer } = want > 0 ? await file!.read(new Uint8Array(want), 0, want, at) : { bytesRead: 0, buffer: new Uint8Array() };
      if (bytesRead) {
        at += bytesRead;
        c.enqueue(buffer.subarray(0, bytesRead));
      } else {
        await file!.close();
        c.close();
      }
    },
    cancel: () => file?.close(),
  });
}
