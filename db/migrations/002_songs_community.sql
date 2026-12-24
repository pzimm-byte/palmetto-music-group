-- Real files (audio + chord charts), announcements board, discussion, notifications.

-- Loudness outline of the real recording, 0-100 per bar, measured in the browser at upload time.
alter table song_versions add column if not exists peaks smallint[];
alter table songs add column if not exists chord_chart_key text;
alter table songs add column if not exists chord_chart_size bigint;

-- A file that was sent to storage but not yet attached to a song. Rows are removed when the
-- song is shared; leftovers older than a day are cleaned up.
create table if not exists pending_uploads (
  key         text primary key,
  member_id   uuid not null references members(id) on delete cascade,
  kind        text not null check (kind in ('audio', 'chart')),
  size        bigint not null check (size > 0),
  created_at  timestamptz not null default now()
);
create index if not exists pending_uploads_age_idx on pending_uploads (created_at);

alter table members add column if not exists must_change_password boolean not null default false;
alter table members add column if not exists notifications_seen_at timestamptz not null default now();

alter table announcements add column if not exists song_id uuid references songs(id) on delete set null;

create table if not exists announcement_reactions (
  announcement_id uuid not null references announcements(id) on delete cascade,
  member_id       uuid not null references members(id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (announcement_id, member_id)
);

create table if not exists announcement_replies (
  id              uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references announcements(id) on delete cascade,
  author_id       uuid not null references members(id) on delete cascade,
  body            text not null check (length(body) between 1 and 2000),
  created_at      timestamptz not null default now()
);
create index if not exists announcement_replies_idx on announcement_replies (announcement_id, created_at);

create table if not exists channels (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  description text not null default '',
  position    integer not null default 0
);
insert into channels (slug, name, description, position) values
  ('general', 'General', 'Anything on your mind', 1),
  ('lyrics-theology', 'Lyrics & Theology', 'Words, meaning and Scripture', 2),
  ('arranging', 'Arranging', 'Chords, parts and instruments', 3)
on conflict (slug) do nothing;

create table if not exists messages (
  id          uuid primary key default gen_random_uuid(),
  channel_id  uuid not null references channels(id) on delete cascade,
  author_id   uuid not null references members(id) on delete cascade,
  body        text not null check (length(body) between 1 and 4000),
  created_at  timestamptz not null default now()
);
create index if not exists messages_channel_idx on messages (channel_id, created_at desc);

create table if not exists channel_reads (
  channel_id   uuid not null references channels(id) on delete cascade,
  member_id    uuid not null references members(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, member_id)
);
