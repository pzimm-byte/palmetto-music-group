/** Admin-created sign-ins against a real Postgres with Neon Auth's table shape. Skipped without TEST_DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { changeEmail, passwordMatches, setPassword, temporaryPassword } from '@/lib/auth/accounts';
import { createAdmin } from '../../scripts/create-admin';
import { migrationFiles } from '../../scripts/migrate';

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

it('temporary passwords are readable, long enough and different', () => {
  const all = new Set(Array.from({ length: 200 }, temporaryPassword));
  expect(all.size).toBe(200);
  for (const p of all) expect(p).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d{6}$/);
});

d('accounts', () => {
  const db = new Client({ connectionString: url });
  beforeAll(async () => {
    await db.connect();
    await db.query('drop schema if exists public cascade; create schema public; drop schema if exists neon_auth cascade;');
    for (const f of migrationFiles()) await db.query(f.sql);
    for (const f of migrationFiles()) await db.query(f.sql); // safe to run twice
    await db.query(readFileSync('db/local-auth.sql', 'utf8'));
  });
  afterAll(() => db.end());

  it('creates a sign-in, replaces its password, and follows an email change', async () => {
    const who = { email: 'New.Person@Example.test', name: 'New Person' };
    await setPassword(db, who, 'first-password');
    expect(await passwordMatches(db, 'new.person@example.test', 'first-password')).toBe(true);
    await setPassword(db, who, 'second-password');
    expect(await passwordMatches(db, who.email, 'first-password')).toBe(false);
    expect(await passwordMatches(db, who.email, 'second-password')).toBe(true);
    expect((await db.query('select count(*)::int as n from neon_auth.account')).rows[0].n).toBe(1);
    await changeEmail(db, who.email, 'moved@example.test', 'New Person');
    expect(await passwordMatches(db, 'moved@example.test', 'second-password')).toBe(true);
    expect(await passwordMatches(db, who.email, 'second-password')).toBe(false);
    await expect(setPassword(db, who, 'short')).rejects.toThrow(/at least 8/);
  });

  it('the first admin gets a one-time password and must replace it; running it again is safe', async () => {
    const pw = await createAdmin(db, 'First', 'Admin', ' First@Example.test ');
    expect(await passwordMatches(db, 'first@example.test', pw)).toBe(true);
    const again = await createAdmin(db, 'First', 'Admin', 'first@example.test');
    expect(again).not.toBe(pw);
    const rows = (await db.query(`select role, active, must_change_password from members where email = 'first@example.test'`)).rows;
    expect(rows).toEqual([{ role: 'admin', active: true, must_change_password: true }]);
    await expect(createAdmin(db, 'No', 'Email', 'nope')).rejects.toThrow(/Usage/);
  });
});
