import 'server-only';
import { mkdir, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { signFileToken } from './local-token';
import { contentTypeOfKey, isStorageKey } from './keys';

/**
 * Private file storage for recordings and chord charts.
 *
 * "s3"    — any S3-compatible bucket: Neon Object Storage, Cloudflare R2, AWS S3. The browser
 *           sends and streams files straight to and from the bucket with short-lived signed links.
 * "local" — files in STORAGE_DIR, for offline development and tests. Refused on Vercel.
 */
export type StorageMode = 's3' | 'local';

const PUT_SECONDS = 60 * 30; // long enough for a 100 MB file on slow church wifi
const GET_SECONDS = 60 * 60 * 2;

export function storageMode(): StorageMode {
  if ((process.env.STORAGE_MODE ?? 's3').toLowerCase() === 'local') {
    if (process.env.VERCEL) throw new Error('STORAGE_MODE=local is not allowed on Vercel deployments');
    return 'local';
  }
  return 's3';
}

export function localPath(key: string): string {
  if (!isStorageKey(key)) throw new Error('Bad storage key');
  return join(resolve(/* turbopackIgnore: true */ process.env.STORAGE_DIR ?? '.storage'), key);
}

let client: S3Client | null = null;
function s3(): { client: S3Client; bucket: string } {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION } = process.env;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    throw new Error('File storage is not set up: S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required');
  }
  client ??= new S3Client({
    endpoint: S3_ENDPOINT,
    region: S3_REGION || 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    // The browser sends the bytes, so the server can't add a checksum to the signed link.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, bucket: S3_BUCKET };
}

/** A short-lived link the browser can PUT exactly one file to. */
export async function uploadUrl(key: string): Promise<{ url: string; contentType: string }> {
  const contentType = contentTypeOfKey(key);
  if (storageMode() === 'local') return { url: `/api/files/${key}?t=${signFileToken('put', key, PUT_SECONDS)}`, contentType };
  const { client, bucket } = s3();
  const url = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), {
    expiresIn: PUT_SECONDS,
    signableHeaders: new Set(['content-type']),
  });
  return { url, contentType };
}

/** A short-lived link to read a file. `fileName` is what the browser shows when saving it. */
export async function downloadUrl(key: string, fileName?: string): Promise<string> {
  if (storageMode() === 'local') return `/api/files/${key}?t=${signFileToken('get', key, GET_SECONDS)}`;
  const { client, bucket } = s3();
  const safe = fileName?.replace(/[^\w .()-]+/g, '_');
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentType: contentTypeOfKey(key),
      ResponseContentDisposition: safe ? `inline; filename="${safe}"` : undefined,
    }),
    { expiresIn: GET_SECONDS },
  );
}

/** Size in bytes, or null when the file isn't there. */
export async function fileSize(key: string): Promise<number | null> {
  try {
    if (storageMode() === 'local') return (await stat(localPath(key))).size;
    const { client, bucket } = s3();
    return (await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))).ContentLength ?? null;
  } catch (e) {
    const err = e as { name?: string; code?: string; $metadata?: { httpStatusCode?: number } };
    if (err.code === 'ENOENT' || err.name === 'NotFound' || err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

/** Best effort: a file that can't be deleted never blocks what the member was doing. */
export async function deleteFiles(keys: (string | null | undefined)[]): Promise<void> {
  await Promise.all(
    keys.filter((k): k is string => !!k).map(async (key) => {
      try {
        if (storageMode() === 'local') await unlink(localPath(key));
        else {
          const { client, bucket } = s3();
          await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
        }
      } catch (e) {
        console.warn(`could not delete ${key}`, e instanceof Error ? e.message : e);
      }
    }),
  );
}

export async function prepareLocalPath(key: string): Promise<string> {
  const p = localPath(key);
  await mkdir(dirname(p), { recursive: true });
  return p;
}
