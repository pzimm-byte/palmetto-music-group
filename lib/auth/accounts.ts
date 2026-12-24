import { randomInt } from 'node:crypto';
import type { ClientBase, Pool } from 'pg';
import { hashPassword, verifyPassword } from 'better-auth/crypto';

/**
 * Admin-created sign-ins. Neon Auth (Managed Better Auth) keeps users in neon_auth."user" and
 * password hashes in neon_auth.account, in this same database, so accounts are written there with
 * Better Auth's own hashing. Public sign-up stays off.
 *
 * neon_auth.account."updatedAt" has no default in Neon, so it is always set here.
 */
type Db = Pick<Pool | ClientBase, 'query'>;

export const MIN_PASSWORD = 8;

/** Creates the sign-in for an email, or replaces its password if it already exists. Signs that person out everywhere. */
export async function setPassword(db: Db, person: { email: string; name: string }, password: string): Promise<void> {
  if (password.length < MIN_PASSWORD) throw new Error(`Passwords need at least ${MIN_PASSWORD} characters`);
  const hash = await hashPassword(password);
  let id = (await db.query('select id from neon_auth."user" where lower(email) = lower($1)', [person.email])).rows[0]?.id as string | undefined;
  if (!id) {
    id = (await db.query('insert into neon_auth."user" (name, email, "emailVerified") values ($1, lower($2), true) returning id', [person.name, person.email])).rows[0].id as string;
  }
  const updated = await db.query(`update neon_auth.account set password = $1, "updatedAt" = now() where "userId" = $2 and "providerId" = 'credential'`, [hash, id]);
  if (!updated.rowCount) {
    await db.query(`insert into neon_auth.account ("accountId", "providerId", "userId", password, "updatedAt") values ($1::text, 'credential', $1::uuid, $2, now())`, [id, hash]);
  }
  await db.query('delete from neon_auth.session where "userId" = $1', [id]);
}

export async function passwordMatches(db: Db, email: string, password: string): Promise<boolean> {
  const row = (
    await db.query(
      `select a.password from neon_auth."user" u join neon_auth.account a on a."userId" = u.id and a."providerId" = 'credential' where lower(u.email) = lower($1)`,
      [email],
    )
  ).rows[0] as { password: string | null } | undefined;
  return !!row?.password && verifyPassword({ hash: row.password, password });
}

/** Keeps the sign-in email in step when an admin corrects a member's email. */
export async function changeEmail(db: Db, from: string, to: string, name: string): Promise<void> {
  await db.query('update neon_auth."user" set email = lower($2), name = $3, "updatedAt" = now() where lower(email) = lower($1)', [from, to, name]);
}

const WORDS = ['river', 'cedar', 'psalm', 'harbor', 'lantern', 'meadow', 'anthem', 'willow', 'summit', 'garden', 'chorus', 'morning', 'shepherd', 'olive', 'harvest', 'refrain'];

/** Easy to read out over the phone, e.g. "cedar-anthem-river-4821". Replaced at first sign-in. */
export function temporaryPassword(): string {
  const w = () => WORDS[randomInt(WORDS.length)];
  return `${w()}-${w()}-${w()}-${randomInt(100000, 1000000)}`;
}
