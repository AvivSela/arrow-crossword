-- Catalog moderation for /admin. See docs/adr/0010-admin-moderation-page.md and
-- docs/architecture.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0014_likes_follow_publication.sql. Idempotent: safe to run more than once (the
-- reviewed_at backfill happens only in the run that adds the column).
--
-- Depends on is_author() and the boards columns from 0002 and on the clue_bank owner
-- column from 0005. Replaces refresh_snapshot from 0009: re-run this file after
-- re-running 0009.
--
-- Moderators are rows in `admins`, added only here in the SQL editor:
--   insert into admins (user_id, note)
--   select id, '<who>' from auth.users where lower(email) = lower('<email>')
--   returning user_id;   -- no row back means no such user
--
-- After this runs, anon and authenticated have no access to `admins` or
-- `moderation_log`; a moderator reads non-draft boards through admin_boards() and
-- decides on published ones through admin_moderate(). Drafts stay private.

begin;

-- 1. boards.reviewed_at -------------------------------------------------------
-- null means "waiting in the review queue" for a published board. Authors cannot write
-- it: the insert and update grants of 0002 name their columns.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'boards' and column_name = 'reviewed_at') then
    alter table boards add column reviewed_at timestamptz;
    -- Boards already in the catalog count as reviewed. Only here: repeating this later
    -- would approve listed boards that changed since.
    update boards set reviewed_at = now() where listed;
  end if;
end $$;

-- 2. tables -------------------------------------------------------------------
create table if not exists admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note    text
);

-- Append-only; written only by admin_moderate. No foreign key on board_id, so the
-- history outlives the board.
create table if not exists moderation_log (
  id          bigint generated always as identity primary key,
  board_id    text        not null,
  board_title text        not null,
  admin_id    uuid        references auth.users (id) on delete set null,
  action      text        not null check (action in ('list', 'unlist', 'remove')),
  created_at  timestamptz not null default now()
);
-- for the admin_id foreign key (database linter)
create index if not exists moderation_log_admin_id_idx on moderation_log (admin_id);

-- RLS on with no policy, and the default Supabase grants revoked: only the functions
-- below (and the SQL editor) touch these.
alter table admins         enable row level security;
alter table moderation_log enable row level security;
revoke all on admins, moderation_log from anon, authenticated;
revoke all on sequence moderation_log_id_seq from anon, authenticated;

-- 3. functions ----------------------------------------------------------------
create or replace function is_admin()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select is_author() and exists (select 1 from admins where user_id = auth.uid())
$$;

-- Every board except drafts. The review queue comes first, oldest first, so the API row limit
-- cuts reviewed boards before waiting ones; the rest follow newest first.
-- Dropped first: 0016 changes the return type (re-run 0016 after re-running this file).
drop function if exists admin_boards();

create or replace function admin_boards()
returns table (
  id text, title text, rows int, cols int, status text, listed boolean,
  published_at timestamptz, reviewed_at timestamptz, updated_at timestamptz,
  placements jsonb, owner_short text
)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;

  return query
    select b.id, b.title, b.rows, b.cols, b.status, b.listed,
           b.published_at, b.reviewed_at, b.updated_at,
           b.placements, left(b.owner_id::text, 8)
      from boards b
     where b.status <> 'draft'
     order by (b.status = 'published' and b.reviewed_at is null) desc,
              case when b.status = 'published' and b.reviewed_at is null then b.published_at end,
              b.published_at desc nulls last,
              b.id;
end $$;

-- p_seen_updated_at is the board's updated_at as the moderator saw it. Every decision and
-- every clue refresh moves it (boards_set_updated_at), so a stale page cannot decide.
create or replace function admin_moderate(p_board_id text, p_action text, p_seen_updated_at timestamptz)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare b boards%rowtype;
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('list', 'unlist', 'remove') then
    raise exception 'unknown action';
  end if;

  select * into b from boards where id = p_board_id for update;
  if not found or b.status = 'draft' then raise exception 'board not found'; end if;
  if b.updated_at is distinct from p_seen_updated_at then raise exception 'the board changed; reload'; end if;
  if b.status <> 'published' then raise exception 'only a published board can be moderated'; end if;

  update boards
     set status      = case when p_action = 'remove' then 'removed' else status end,
         listed      = (p_action = 'list'),
         reviewed_at = now()
   where id = b.id;

  insert into moderation_log (board_id, board_title, admin_id, action)
    values (b.id, b.title, auth.uid(), p_action);
end $$;

-- The 0009 function plus one assignment: reviewed_at = null sends the board back to the
-- review queue. 0025 replaces this function and also unlists the board: re-run 0025 after
-- re-running this file.
create or replace function refresh_snapshot(p_board_id text, p_placement_id text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare b boards%rowtype; idx int; pl jsonb; cb clue_bank%rowtype;
begin
  if not is_author() then raise exception 'sign in required' using errcode = '42501'; end if;

  select * into b from boards where id = p_board_id for update;
  if not found or b.owner_id is distinct from auth.uid() then
    raise exception 'board not found' using errcode = '42501';     -- same message for foreign ids
  end if;
  if b.status <> 'published' then raise exception 'only a published board can be refreshed'; end if;

  select t.ord - 1, t.e into idx, pl
    from jsonb_array_elements(b.placements) with ordinality t(e, ord)
   where t.e ->> 'id' = p_placement_id;
  if not found then raise exception 'placement not found'; end if;

  if coalesce(pl ->> 'clueId', '') = '' then
    raise exception 'this clue has no bank entry to refresh from';
  end if;

  select * into cb from clue_bank where id = pl ->> 'clueId' and owner_id = auth.uid();
  if not found then raise exception 'a clue was not found in your clue bank'; end if;

  if cb.answer is distinct from pl -> 'snapshot' ->> 'answer' then
    raise exception 'the bank answer differs from the board''s answer; refresh refused';
  end if;

  update boards
     set placements  = jsonb_set(placements, array[idx::text, 'snapshot', 'clue'], to_jsonb(cb.clue)),
         reviewed_at = case
                         when pl -> 'snapshot' ->> 'clue' is distinct from cb.clue then null
                         else reviewed_at
                       end
   where id = b.id;
end $$;

revoke execute on function is_admin()                              from public, anon;
revoke execute on function admin_boards()                          from public, anon;
revoke execute on function admin_moderate(text, text, timestamptz) from public, anon;
revoke execute on function refresh_snapshot(text, text)            from public, anon;
grant  execute on function is_admin()                              to authenticated;
grant  execute on function admin_boards()                          to authenticated;
grant  execute on function admin_moderate(text, text, timestamptz) to authenticated;
grant  execute on function refresh_snapshot(text, text)            to authenticated;

commit;
