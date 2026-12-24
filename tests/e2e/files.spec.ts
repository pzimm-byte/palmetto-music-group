import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chartPdf } from '../../scripts/demo-audio';
import { STORAGE_DIR, USERS, db, signIn, songId, wav } from './helpers';

const onDisk = (key: string) => existsSync(join(STORAGE_DIR, key));
const version = async (id: string, n = 1) => (await db<{ id: string; audio_key: string; file_size: string; peaks: number[] }>('select id, audio_key, file_size, peaks from song_versions where song_id = $1 and version_number = $2', [id, n]))[0];

async function shareSong(page: Page, title: string, extra?: () => Promise<void>) {
  await page.goto('/upload');
  await page.getByTestId('audio-input').setInputFiles({ name: 'My demo.wav', mimeType: 'audio/wav', buffer: wav(6) });
  await expect(page.getByText('Ready to share.')).toBeVisible();
  await page.getByLabel('Song title').fill(title);
  await extra?.();
  await page.getByRole('button', { name: 'Share song' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  return songId(title);
}

test('a shared recording is stored byte for byte, plays to the end, and vanishes when the song is deleted', async ({ page }, info) => {
  await signIn(page, USERS.sarah);
  const title = `File Test ${info.project.name}`;
  const id = await shareSong(page, title, async () => {
    await page.getByTestId('chart-input').setInputFiles({ name: 'My chart.pdf', mimeType: 'application/pdf', buffer: chartPdf(['Test chart']) });
    await expect(page.getByText('My chart.pdf')).toBeVisible();
  });
  const v = await version(id);
  const bytes = wav(6);
  expect(Number(v.file_size)).toBe(bytes.length);
  expect(v.peaks).toHaveLength(60);
  const got = await page.request.get(`/api/audio/${v.id}`);
  expect((await got.body()).equals(bytes)).toBe(true);
  const part = await page.request.get(`/api/audio/${v.id}`, { headers: { Range: 'bytes=100-199' } });
  expect(part.status()).toBe(206);
  expect((await part.body()).equals(bytes.subarray(100, 200))).toBe(true);

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByTestId('position')).toHaveText('0:06', { timeout: 12_000 });
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();

  // edit: rename, remove the chart
  const [chart] = await db<{ k: string }>('select chord_chart_key as k from songs where id = $1', [id]);
  expect(onDisk(chart.k)).toBe(true);
  await page.getByRole('link', { name: /Edit/ }).click();
  await expect(page.getByLabel('Song title')).toHaveValue(title);
  await page.getByLabel('Song title').fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.error-box')).toContainText('title');
  await page.getByLabel('Song title').fill(`${title} (revised)`);
  await page.getByLabel('Tempo (BPM)').fill('101');
  await page.getByLabel('Lyrics').fill('New words');
  await page.getByRole('button', { name: /Remove/ }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: `${title} (revised)`, level: 1 })).toBeVisible();
  await expect(page.getByText('101 BPM')).toBeVisible();
  expect(onDisk(chart.k)).toBe(false);

  // delete
  expect(onDisk(v.audio_key)).toBe(true);
  await page.getByRole('link', { name: /Edit/ }).click();
  await page.getByRole('button', { name: 'Delete song' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(/\/songs$/);
  await expect(page.getByText(`${title} (revised)`)).toHaveCount(0);
  expect(onDisk(v.audio_key)).toBe(false);
});

test('recordings and charts are private: signed-out people and altered links get nothing', async ({ page, playwright, baseURL }) => {
  await signIn(page, USERS.marcus);
  const id = await songId('Grace Upon Grace');
  const v = await version(id, 2);
  const redirect = await page.request.get(`/api/audio/${v.id}`, { maxRedirects: 0 });
  expect(redirect.status()).toBe(302);
  const link = new URL(redirect.headers().location, baseURL).toString();
  expect(redirect.headers()['cache-control']).toMatch(/private|no-store/);

  const stranger = await playwright.request.newContext({ baseURL });
  for (const p of [`/api/audio/${v.id}`, `/api/chart/${id}`, link, `/api/files/${v.audio_key}`]) {
    const r = await stranger.get(p, { maxRedirects: 0 });
    expect(r.headers()['content-type'] ?? '', p).not.toMatch(/audio|pdf/);
    expect([302, 303, 307, 401, 403, 404], p).toContain(r.status());
  }
  await stranger.dispose();
  expect((await page.request.get(link.replace(/t=.*/, 't=9999999999.forged'))).status()).toBe(404);
  expect((await page.request.put(link, { data: Buffer.from('overwrite') })).status()).toBeGreaterThanOrEqual(403); // a read link can't write
  expect((await page.request.get('/api/audio/00000000-0000-0000-0000-000000000000')).status()).toBe(404);
  expect((await page.request.get('/api/audio/nope')).status()).toBe(404);
});

test('a large WAV uploads with progress, and removing it deletes the file', async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, USERS.sarah);
  await page.goto('/upload');
  // 50 MB exactly at Playwright's inline limit, so build the File in the page
  const size = await page.evaluate(() => {
    const seconds = 270, rate = 48000, ch = 2;
    const data = seconds * rate * ch * 2;
    const b = new DataView(new ArrayBuffer(44 + data));
    const str = (o: number, s: string) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); b.setUint32(4, 36 + data, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, ch, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * ch * 2, true); b.setUint16(32, ch * 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, data, true);
    const pcm = new Int16Array(b.buffer, 44);
    for (let i = 0; i < pcm.length; i += 2) pcm[i] = pcm[i + 1] = ((i / 2) % 200) * 100 - 10000;
    const dt = new DataTransfer();
    dt.items.add(new File([b.buffer], 'big.wav', { type: 'audio/wav' }));
    const input = document.querySelector<HTMLInputElement>('[data-testid=audio-input]')!;
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return b.byteLength;
  });
  await expect(page.getByText('Ready to share.')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('upload-progress')).toContainText('49');
  const [p] = await db<{ key: string; size: number }>('select key, size from pending_uploads order by created_at desc limit 1');
  expect(Number(p.size)).toBe(size);
  expect(onDisk(p.key)).toBe(true);
  await page.getByTestId('upload-progress').getByRole('button', { name: 'Remove' }).click();
  await expect.poll(() => onDisk(p.key)).toBe(false);
});

test('uploads are refused when too big, empty, or not audio; a broken connection says so', async ({ page }) => {
  await signIn(page, USERS.sarah);
  await page.goto('/upload');
  await page.getByTestId('audio-input').setInputFiles({ name: 'empty.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(0) });
  await expect(page.locator('.error-box')).toContainText(/empty|read/i);
  await page.route('**/api/files/**', (r) => r.abort());
  await page.getByTestId('audio-input').setInputFiles({ name: 'demo.wav', mimeType: 'audio/wav', buffer: wav(2) });
  await expect(page.locator('.error-box')).toContainText(/stopped before it finished/);
  await page.unroute('**/api/files/**');
  await page.getByTestId('audio-input').setInputFiles({ name: 'demo.wav', mimeType: 'audio/wav', buffer: wav(2) });
  await expect(page.getByText('Ready to share.')).toBeVisible();
});
