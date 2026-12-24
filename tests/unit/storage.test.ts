import { beforeAll, describe, expect, it } from 'vitest';
import { contentTypeFor, contentTypeOfKey, isStorageKey, newKey } from '@/lib/storage/keys';
import { checkFileToken, signFileToken } from '@/lib/storage/local-token';
import { downloadUrl, storageMode, uploadUrl } from '@/lib/storage';

beforeAll(() => {
  process.env.NEON_AUTH_COOKIE_SECRET = 'unit-test-secret-0123456789-abcdefghijkl';
});

describe('storage keys', () => {
  it('accepts only the file types the app supports, by extension', () => {
    expect(contentTypeFor('audio', 'Take 3.MP3')).toBe('audio/mpeg');
    expect(contentTypeFor('audio', 'voice memo.m4a')).toBe('audio/mp4');
    expect(contentTypeFor('chart', 'chart.pdf')).toBe('application/pdf');
    for (const bad of ['page.html', 'x.svg', 'song.mp3.exe', 'noextension', '']) expect(contentTypeFor('audio', bad)).toBeNull();
    expect(contentTypeFor('chart', 'song.mp3')).toBeNull();
  });
  it('keys never contain the original file name and reject path tricks', () => {
    const k = newKey('audio', '../../etc/passwd.mp3');
    expect(k).toMatch(/^audio\/[0-9a-f-]{36}\.mp3$/);
    expect(isStorageKey(k)).toBe(true);
    for (const bad of ['audio/../../x.mp3', '/etc/passwd', 'other/' + k.slice(6), k + '/x', k + '\n']) expect(isStorageKey(bad)).toBe(false);
    expect(contentTypeOfKey(k)).toBe('audio/mpeg');
  });
});

describe('local signed links', () => {
  const key = newKey('audio', 'a.mp3');
  it('work only for the same file and action, until they expire', () => {
    const t = signFileToken('get', key, 60);
    expect(checkFileToken('get', key, t)).toBe(true);
    expect(checkFileToken('put', key, t)).toBe(false);
    expect(checkFileToken('get', newKey('audio', 'a.mp3'), t)).toBe(false);
    expect(checkFileToken('get', key, t, Date.now() + 61_000)).toBe(false);
    expect(checkFileToken('get', key, t.slice(0, -1))).toBe(false);
    expect(checkFileToken('get', key, null)).toBe(false);
  });
});

describe('storage mode', () => {
  it('says what is missing when a bucket is not configured, and refuses local files on Vercel', async () => {
    delete process.env.STORAGE_MODE;
    expect(storageMode()).toBe('s3');
    await expect(uploadUrl(newKey('audio', 'a.mp3'))).rejects.toThrow(/S3_ENDPOINT/);
    process.env.STORAGE_MODE = 'local';
    process.env.VERCEL = '1';
    expect(() => storageMode()).toThrow(/not allowed on Vercel/);
    delete process.env.VERCEL;
    delete process.env.STORAGE_MODE;
  });
  it('signs upload links for one key and content type, and names downloads safely', async () => {
    Object.assign(process.env, { S3_ENDPOINT: 'https://bucket.example.test', S3_BUCKET: 'recordings', S3_ACCESS_KEY_ID: 'id', S3_SECRET_ACCESS_KEY: 'secret', S3_REGION: 'us-east-1' });
    const key = newKey('audio', 'a.mp3');
    const up = await uploadUrl(key);
    const u = new URL(up.url);
    expect(up.contentType).toBe('audio/mpeg');
    expect(u.pathname).toBe(`/recordings/${key}`);
    expect(u.searchParams.get('X-Amz-SignedHeaders')).toContain('content-type');
    expect(up.url).not.toContain('secret');
    const down = new URL(await downloadUrl(newKey('chart', 'a.pdf'), 'My "chart"\r\n.pdf'));
    expect(down.searchParams.get('response-content-disposition')).toMatch(/^inline; filename="[\w .()-]+"$/);
  });
});
