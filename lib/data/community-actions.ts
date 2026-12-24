'use server';

import { revalidatePath } from 'next/cache';
import { one, query, tx } from '@/lib/db';
import { requireMember } from '@/lib/auth/session';
import { changeEmail, setPassword, temporaryPassword } from '@/lib/auth/accounts';
import { isUuid } from './queries';
import type { ActionResult } from './actions';

const NOT_ADMIN = { ok: false as const, error: 'Only an admin can do that.' };
const text = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');

const EMAIL_TAKEN = { ok: false as const, error: 'Someone already has an account with that email.' };
/** Two admins saving the same email at once, or a sign-in that already uses it. */
const isDuplicate = (e: unknown) => (e as { code?: string }).code === '23505';

async function admin() {
  const me = await requireMember();
  return me.role === 'admin' ? me : null;
}

// ---------- announcements ----------

export type AnnouncementInput = { id?: string; title: string; details: string; body: string; eventLocal: string; pinned: boolean; songId: string };

export async function saveAnnouncement(input: AnnouncementInput): Promise<ActionResult> {
  const me = await admin();
  if (!me) return NOT_ADMIN;
  const title = text(input.title, 120);
  if (!title) return { ok: false, error: 'Give the announcement a title.' };
  const when = text(input.eventLocal, 16);
  if (when && !(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) && !Number.isNaN(Date.parse(when)))) return { ok: false, error: 'That date and time is not complete.' };
  const values = [title, text(input.details, 200), text(input.body, 4000), when || null, !!input.pinned, isUuid(input.songId ?? '') ? input.songId : null];
  if (input.id) {
    if (!isUuid(input.id)) return { ok: false, error: 'That announcement no longer exists.' };
    const r = await query(
      `update announcements set title = $1, details = $2, body = $3, event_at = $4::timestamp at time zone 'America/New_York', pinned = $5, song_id = $6
        where id = $7 returning id`,
      [...values, input.id],
    );
    if (!r.length) return { ok: false, error: 'That announcement no longer exists.' };
  } else {
    await query(
      `insert into announcements (title, details, body, event_at, pinned, song_id, author_id)
       values ($1, $2, $3, $4::timestamp at time zone 'America/New_York', $5, $6, $7)`,
      [...values, me.id],
    );
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function deleteAnnouncement(id: string): Promise<ActionResult> {
  if (!(await admin())) return NOT_ADMIN;
  if (isUuid(id)) await query('delete from announcements where id = $1', [id]);
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function toggleAnnouncementLike(id: string): Promise<ActionResult> {
  const me = await requireMember();
  if (!isUuid(id) || !(await one('select 1 from announcements where id = $1', [id]))) return { ok: false, error: 'That announcement no longer exists.' };
  const removed = await query('delete from announcement_reactions where announcement_id = $1 and member_id = $2 returning 1', [id, me.id]);
  if (!removed.length) await query('insert into announcement_reactions (announcement_id, member_id) values ($1, $2) on conflict do nothing', [id, me.id]);
  revalidatePath('/announcements');
  return { ok: true };
}

export async function replyToAnnouncement(id: string, raw: string): Promise<ActionResult> {
  const me = await requireMember();
  const body = text(raw, 2000);
  if (!body) return { ok: false, error: 'Write a reply first.' };
  if (!isUuid(id) || !(await one('select 1 from announcements where id = $1', [id]))) return { ok: false, error: 'That announcement no longer exists.' };
  await query('insert into announcement_replies (announcement_id, author_id, body) values ($1, $2, $3)', [id, me.id, body]);
  revalidatePath('/announcements');
  return { ok: true };
}

export async function deleteAnnouncementReply(id: string): Promise<ActionResult> {
  const me = await requireMember();
  if (isUuid(id)) await query('delete from announcement_replies where id = $1 and (author_id = $2 or $3)', [id, me.id, me.role === 'admin']);
  revalidatePath('/announcements');
  return { ok: true };
}

// ---------- discussion ----------

export async function postMessage(channelId: string, raw: string): Promise<ActionResult> {
  const me = await requireMember();
  const body = typeof raw === 'string' ? raw.trim() : '';
  if (!body) return { ok: false, error: 'Write a message first.' };
  if (body.length > 4000) return { ok: false, error: 'Messages can be up to 4,000 characters.' };
  if (!isUuid(channelId) || !(await one('select 1 from channels where id = $1', [channelId]))) return { ok: false, error: 'That channel no longer exists.' };
  await query('insert into messages (channel_id, author_id, body) values ($1, $2, $3)', [channelId, me.id, body]);
  revalidatePath('/discuss', 'layout');
  return { ok: true };
}

export async function deleteMessage(id: string): Promise<ActionResult> {
  const me = await requireMember();
  if (isUuid(id)) await query('delete from messages where id = $1 and (author_id = $2 or $3)', [id, me.id, me.role === 'admin']);
  revalidatePath('/discuss', 'layout');
  return { ok: true };
}

export async function markChannelRead(channelId: string): Promise<void> {
  const me = await requireMember();
  if (!isUuid(channelId)) return;
  await query(
    `insert into channel_reads (channel_id, member_id) select id, $2 from channels where id = $1
     on conflict (channel_id, member_id) do update set last_read_at = now()`,
    [channelId, me.id],
  );
  revalidatePath('/', 'layout');
}

export async function markNotificationsSeen(): Promise<void> {
  const me = await requireMember();
  await query('update members set notifications_seen_at = now() where id = $1', [me.id]);
}

// ---------- members (admin) ----------

export type MemberInput = { id?: string; first: string; last: string; email: string; role: 'admin' | 'member' };
type MemberResult = { ok: true; tempPassword?: string } | { ok: false; error: string };

export async function saveMember(input: MemberInput): Promise<MemberResult> {
  const me = await admin();
  if (!me) return NOT_ADMIN;
  const first = text(input.first, 80);
  const last = text(input.last, 80);
  const email = text(input.email, 254).toLowerCase();
  const role = input.role === 'admin' ? 'admin' : 'member';
  if (!first || !last) return { ok: false, error: 'Enter a first and last name.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Enter a complete email address.' };
  const taken = await one<{ id: string }>('select id from members where lower(email) = $1', [email]);
  if (taken && taken.id !== input.id) return EMAIL_TAKEN;
  const name = `${first} ${last}`;

  if (input.id) {
    const old = isUuid(input.id) ? await one<{ email: string }>('select email from members where id = $1', [input.id]) : null;
    if (!old) return { ok: false, error: 'That member no longer exists.' };
    if (input.id === me.id && role !== 'admin') return { ok: false, error: "You can't remove your own admin access. Ask another admin." };
    if (input.id === me.id && email !== old.email.toLowerCase()) return { ok: false, error: 'Ask another admin to change your own email, so you never lock yourself out.' };
    try {
      await tx(async (c) => {
        await changeEmail(c, old.email, email, name);
        await c.query('update members set first_name = $2, last_name = $3, email = $4, role = $5 where id = $1', [input.id, first, last, email, role]);
      });
    } catch (e) {
      if (isDuplicate(e)) return EMAIL_TAKEN;
      throw e;
    }
    revalidatePath('/', 'layout');
    return { ok: true };
  }

  const tempPassword = temporaryPassword();
  try {
    await tx(async (c) => {
      await c.query('insert into members (first_name, last_name, email, role, must_change_password) values ($1, $2, $3, $4, true)', [first, last, email, role]);
      await setPassword(c, { email, name }, tempPassword);
    });
  } catch (e) {
    if (isDuplicate(e)) return EMAIL_TAKEN;
    throw e;
  }
  revalidatePath('/admin');
  return { ok: true, tempPassword };
}

export async function setMemberActive(id: string, active: boolean): Promise<ActionResult> {
  const me = await admin();
  if (!me) return NOT_ADMIN;
  if (id === me.id) return { ok: false, error: "You can't turn off your own account." };
  if (isUuid(id)) await query('update members set active = $2 where id = $1', [id, !!active]);
  revalidatePath('/admin');
  return { ok: true };
}

export async function resetMemberPassword(id: string): Promise<MemberResult> {
  const me = await admin();
  if (!me) return NOT_ADMIN;
  if (id === me.id) return { ok: false, error: 'Change your own password from Profile.' };
  const m = isUuid(id) ? await one<{ email: string; first_name: string; last_name: string }>('select email, first_name, last_name from members where id = $1', [id]) : null;
  if (!m) return { ok: false, error: 'That member no longer exists.' };
  const tempPassword = temporaryPassword();
  await tx(async (c) => {
    await setPassword(c, { email: m.email, name: `${m.first_name} ${m.last_name}` }, tempPassword);
    await c.query('update members set must_change_password = true where id = $1', [id]);
  });
  revalidatePath('/admin');
  return { ok: true, tempPassword };
}
