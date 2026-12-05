-- Authenticated board authoring: schema, privileges, quota and RLS for `boards`.
-- See docs/adr/0016-thin-server-authoring.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner).
-- Idempotent: safe to run more than once (add column if not exists, drop ... if
-- exists before every constraint/trigger/policy, create or replace for functions,
-- and the legacy backfill only touches rows with published_at is null).
--
-- Depends on set_updated_at() from migration 0001, which must already
-- exist. Does not create the publish RPC (that is 0003) and leaves the clue bank alone.
--
-- After this runs, anon can only SELECT published boards; only authenticated
-- (non-anonymous) users can insert/update/delete their own drafts, and status,
-- owner_id, listed and published_at are writable only by defaults and the publish RPC (0003).

create or replace function is_author()
returns boolean language sql stable
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

alter table boards
  add column if not exists owner_id     uuid references auth.users (id) on delete set null,
  add column if not exists created_at   timestamptz not null default now(),
  add column if not exists updated_at   timestamptz not null default now(),
  add column if not exists published_at timestamptz,
  add column if not exists listed       boolean not null default false;

-- Legacy boards (board-1..3) stay on the home page. `published_at is null`
-- marks pre-migration rows, so a re-run never lists a user board.
update boards set listed = true, published_at = now()
 where published_at is null and status = 'published';

alter table boards alter column status   set default 'draft';
alter table boards alter column owner_id set default auth.uid();
alter table boards alter column id       set default
  ('b-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

-- draft | published | removed (moderator take-down: hidden from everyone but its owner)
alter table boards drop constraint if exists boards_status_check;
alter table boards add  constraint boards_status_check
  check (status in ('draft', 'published', 'removed'));

-- Size limits, applied to every write (SQL editor included).
-- The bidi-override range is written as \u escapes (U+202A-202E, U+2066-2069)
-- so the invisible characters cannot be lost when this file is copy-pasted.
alter table boards drop constraint if exists boards_limits_check;
alter table boards add  constraint boards_limits_check check (
      rows between 1 and 15 and cols between 1 and 15
  and char_length(title) between 1 and 80
  and title !~ '[\u0001-\u001F‪-‮⁦-⁩]'   -- control + bidi-override chars
  and jsonb_typeof(cells) = 'array'      and jsonb_array_length(cells) <= 15
  and jsonb_typeof(placements) = 'array' and jsonb_array_length(placements) <= 150
  and octet_length(cells::text) <= 20000
  and octet_length(placements::text) <= 150000
);

-- Explicit privileges (Supabase grants everything by default; RLS alone is not enough).
-- owner_id / status / listed / published_at are set only by defaults and the publish RPC (0003).
revoke all on boards from anon, authenticated;
grant select on boards to anon, authenticated;
grant insert (title, rows, cols, cells, placements) on boards to authenticated;
grant update (title, rows, cols, cells, placements) on boards to authenticated;
grant delete on boards to authenticated;

-- updated_at is also the editor's optimistic-concurrency token.
drop trigger if exists boards_set_updated_at on boards;
create trigger boards_set_updated_at before update on boards
  for each row execute function set_updated_at();               -- defined in 0001

-- One quota: 50 boards per author (about 8.5 MB worst case). Race-tolerant.
create or replace function boards_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if (select count(*) from boards where owner_id = new.owner_id) >= 50 then
    raise exception 'board limit reached (50)' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists boards_quota_insert on boards;
create trigger boards_quota_insert before insert on boards
  for each row when (new.owner_id is not null) execute function boards_quota();

-- RLS
drop policy if exists "Anyone can read published boards" on boards;     -- name from the MVP guide
drop policy if exists boards_read_public      on boards;
drop policy if exists boards_read_own         on boards;
drop policy if exists boards_insert_own       on boards;
drop policy if exists boards_update_own_draft on boards;
drop policy if exists boards_delete_own_draft on boards;

create policy boards_read_public on boards for select to anon, authenticated
  using (status = 'published');
create policy boards_read_own on boards for select to authenticated
  using (owner_id = auth.uid());
create policy boards_insert_own on boards for insert to authenticated
  with check (is_author() and owner_id = auth.uid() and status = 'draft');
create policy boards_update_own_draft on boards for update to authenticated
  using      (is_author() and owner_id = auth.uid() and status = 'draft')
  with check (owner_id = auth.uid() and status = 'draft');
create policy boards_delete_own_draft on boards for delete to authenticated
  using (is_author() and owner_id = auth.uid() and status = 'draft');
