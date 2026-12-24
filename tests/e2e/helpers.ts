import { expect, type Page } from '@playwright/test';
import { Client } from 'pg';
import { wavFile } from '../../scripts/demo-audio';

export const DB_URL = process.env.E2E_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/pbc_e2e';
export const STORAGE_DIR = process.env.E2E_STORAGE_DIR ?? '.storage-e2e';
export const PASSWORD = 'e2e-demo-password';

export const USERS = {
  paul: 'paul@pbc-songwriters.test', // admin; writer of "Every Promise" and "Come, Weary Ones"
  sarah: 'sarah.mitchell@pbc-songwriters.test', // writer of "Grace Upon Grace"
  marcus: 'marcus.bell@pbc-songwriters.test', // plain member
  rachel: 'rachel.lin@pbc-songwriters.test', // plain member with songs
  jonathan: 'jonathan@pbc-songwriters.test', // very long name
  emily: 'emily.grace@pbc-songwriters.test', // inactive
};

export async function db<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  try {
    return (await c.query(sql, params)).rows as T[];
  } finally {
    await c.end();
  }
}

export async function songId(title: string): Promise<string> {
  const [r] = await db<{ id: string }>('select id from songs where title = $1', [title]);
  return r.id;
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Every visible interactive element must be at least 44×44 px (rating dots use a 44 px ::after hit area). */
export async function expectTouchTargets(page: Page) {
  const small = await page.evaluate(() => {
    const out: string[] = [];
    const els = document.querySelectorAll<HTMLElement>('a[href], button, input:not([type=hidden]):not(.sr-only), select, textarea, [role=slider], [role=tab]');
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.classList.contains('inline-link')) continue; // links inside a sentence are exempt (WCAG 2.5.8)
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') continue;
      if (el.classList.contains('rate-dot')) {
        const after = getComputedStyle(el, '::after');
        if (after.content !== 'none' && after.position === 'absolute' && r.width >= 40) continue;
      }
      // Waveform dots: 44px tall; width shrinks only when another dot is closer than 44px.
      if (el.classList.contains('marker') && r.height >= 44) continue;
      if (['radio', 'checkbox'].includes((el as HTMLInputElement).type) && el.closest('label.radio-card')) continue; // whole card is the target
      if (r.width < 44 || r.height < 44) out.push(`${el.tagName}.${el.className} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return out;
  });
  expect(small, 'touch targets smaller than 44px').toEqual([]);
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

/** A steady tone, `seconds` long. */
export function wav(seconds = 2, sampleRate = 8000): Buffer {
  return wavFile(Float32Array.from({ length: seconds * sampleRate }, (_, i) => 0.3 * Math.sin((i / sampleRate) * 2 * Math.PI * 220)), sampleRate);
}
