import 'server-only';
import { one, query } from '@/lib/db';
import type { Member } from '@/lib/auth/session';

export type Person = { author_id: string | null; author_first: string | null; author_last: string | null };

export type Reply = Person & { id: string; body: string; created_at: Date };
export type Post = Person & {
  id: string;
  title: string;
  details: string;
  body: string;
  event_at: Date | null;
  /** Greenville wall time for <input type="datetime-local"> */
  event_local: string | null;
  pinned: boolean;
  created_at: Date;
  song_id: string | null;
  likes: number;
  liked: boolean;
  past: boolean;
  replies: Reply[];
};

/** Upcoming first by date; posts without a date stay "upcoming" for 30 days (or while pinned). */
export async function announcements(viewerId: string): Promise<Post[]> {
  const [posts, replies] = await Promise.all([
    query<Omit<Post, 'replies'>>(
      `select * from (
         select a.id, a.title, a.details, a.body, a.event_at, a.pinned, a.created_at, a.song_id, a.author_id,
                to_char(a.event_at at time zone 'America/New_York', 'YYYY-MM-DD"T"HH24:MI') as event_local,
                m.first_name as author_first, m.last_name as author_last,
                (select count(*)::int from announcement_reactions r where r.announcement_id = a.id) as likes,
                exists(select 1 from announcement_reactions r where r.announcement_id = a.id and r.member_id = $1) as liked,
                case when a.event_at is not null then a.event_at < now() - interval '3 hours'
                     else not a.pinned and a.created_at < now() - interval '30 days' end as past
           from announcements a left join members m on m.id = a.author_id
       ) p
       order by past, (pinned and not past) desc,
                case when not past then event_at end asc nulls last,
                coalesce(event_at, created_at) desc`,
      [viewerId],
    ),
    query<Reply & { announcement_id: string }>(
      `select r.id, r.announcement_id, r.body, r.created_at, r.author_id, m.first_name as author_first, m.last_name as author_last
         from announcement_replies r join members m on m.id = r.author_id order by r.created_at`,
    ),
  ]);
  const byPost = new Map<string, Reply[]>();
  for (const { announcement_id, ...r } of replies) byPost.set(announcement_id, [...(byPost.get(announcement_id) ?? []), r]);
  return posts.map((p) => ({ ...p, replies: byPost.get(p.id) ?? [] }));
}

export async function songChoices(): Promise<{ id: string; title: string }[]> {
  return query(`select id, title from songs where status <> 'archived' order by title`);
}

export type Channel = { id: string; slug: string; name: string; description: string; unread: number; last_at: Date | null };

export async function channelList(memberId: string): Promise<Channel[]> {
  return query<Channel>(
    `select c.id, c.slug, c.name, c.description,
            (select max(created_at) from messages x where x.channel_id = c.id) as last_at,
            (select count(*)::int from messages x
              where x.channel_id = c.id and x.author_id <> me.id
                and x.created_at > coalesce((select last_read_at from channel_reads r where r.channel_id = c.id and r.member_id = me.id), me.created_at)) as unread
       from channels c join members me on me.id = $1 order by c.position, c.name`,
    [memberId],
  );
}

export type Message = Person & { id: string; body: string; created_at: Date };

/** The latest `limit` messages, oldest first, plus whether there are earlier ones. */
export async function channelMessages(channelId: string, limit: number): Promise<{ messages: Message[]; more: boolean }> {
  const rows = await query<Message>(
    `select x.id, x.body, x.created_at, x.author_id, m.first_name as author_first, m.last_name as author_last
       from messages x join members m on m.id = x.author_id
      where x.channel_id = $1 order by x.created_at desc, x.id limit $2`,
    [channelId, limit + 1],
  );
  return { messages: rows.slice(0, limit).reverse(), more: rows.length > limit };
}

export type Notice = Person & {
  id: string;
  kind: 'comment' | 'reply' | 'upload' | 'announcement';
  at: Date;
  title: string;
  song_id: string | null;
  version_number: number | null;
  unread: boolean;
};

/** Worked out from what already happened rather than stored, so nothing links an anonymous comment to a person. */
export async function notifications(me: Member, limit = 12): Promise<Notice[]> {
  return query<Notice>(
    `select n.*, n.at > (select notifications_seen_at from members where id = $1) as unread,
            m.first_name as author_first, m.last_name as author_last
       from (
         select c.id, case when c.parent_id is null then 'comment' else 'reply' end as kind, c.created_at as at,
                s.title, s.id as song_id, v.version_number, c.author_id
           from comments c
           join song_versions v on v.id = c.version_id
           join songs s on s.id = v.song_id
           left join comments p on p.id = c.parent_id
          where c.author_id is distinct from $1
            and (s.writer_id = $1 or p.author_id = $1)
         union all
         select v.id, 'upload', v.created_at, s.title, s.id, v.version_number, s.writer_id
           from song_versions v join songs s on s.id = v.song_id
          where s.writer_id <> $1 and s.status = 'in_review'
         union all
         select a.id, 'announcement', a.created_at, a.title, null, null, a.author_id
           from announcements a where a.author_id is distinct from $1
       ) n left join members m on m.id = n.author_id
      where n.at > now() - interval '30 days'
      order by n.at desc limit $2`,
    [me.id, limit],
  );
}

export type AdminMember = {
  id: string; first_name: string; last_name: string; email: string; role: 'admin' | 'member'; active: boolean; must_change_password: boolean; songs: number;
};

export async function allMembers(): Promise<AdminMember[]> {
  return query<AdminMember>(
    `select m.id, m.first_name, m.last_name, m.email, m.role, m.active, m.must_change_password,
            (select count(*)::int from songs s where s.writer_id = m.id) as songs
       from members m order by m.active desc, m.first_name, m.last_name`,
  );
}

export async function storageUsed(): Promise<{ bytes: number; files: number }> {
  const r = await one<{ bytes: string; files: number }>(
    `select coalesce(sum(size), 0) as bytes, count(*)::int as files from (
       select file_size as size from song_versions where audio_key is not null
       union all select chord_chart_size from songs where chord_chart_key is not null
       union all select size from pending_uploads
     ) f`,
  );
  return { bytes: Number(r?.bytes ?? 0), files: r?.files ?? 0 };
}

export type RecentComment = Person & { id: string; body: string; created_at: Date; song_id: string; song_title: string; version_number: number };

export async function recentComments(limit: number): Promise<RecentComment[]> {
  return query<RecentComment>(
    `select c.id, c.body, c.created_at, c.author_id, m.first_name as author_first, m.last_name as author_last,
            s.id as song_id, s.title as song_title, v.version_number
       from comments c join song_versions v on v.id = c.version_id join songs s on s.id = v.song_id
       left join members m on m.id = c.author_id order by c.created_at desc limit $1`,
    [limit],
  );
}
