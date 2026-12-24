/**
 * Creates the first admin (or gives an existing member admin access and a new password).
 * After that, admins add everyone else from Profile > Admin.
 *
 *   DATABASE_URL=... npm run admin:create -- "First" "Last" you@example.com
 *
 * Prints a temporary password. You choose your own the first time you sign in.
 */
import { Client } from 'pg';
import { setPassword, temporaryPassword } from '../lib/auth/accounts';

export async function createAdmin(db: Client, first: string, last: string, rawEmail: string): Promise<string> {
  const email = rawEmail.trim().toLowerCase();
  if (!first.trim() || !last.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Usage: npm run admin:create -- "First" "Last" you@example.com');
  const password = temporaryPassword();
  await db.query('begin');
  try {
    const updated = await db.query(`update members set role = 'admin', active = true, must_change_password = true where lower(email) = $1`, [email]);
    if (!updated.rowCount) {
      await db.query(`insert into members (first_name, last_name, email, role, must_change_password) values ($1, $2, $3, 'admin', true)`, [first.trim(), last.trim(), email]);
    }
    await setPassword(db, { email, name: `${first.trim()} ${last.trim()}` }, password);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback');
    throw e;
  }
  return password;
}

async function main() {
  const [first = '', last = '', email = ''] = process.argv.slice(2);
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const password = await createAdmin(db, first, last, email);
    console.log(`\n  ${email} is now an admin.\n  Temporary password: ${password}\n\n  It won't be shown again. You'll choose your own when you sign in.\n`);
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
