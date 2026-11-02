-- Base schema: the `boards` and `solver_sessions` tables as they stood before 0001, plus the
-- solver RPCs. Written after the fact from the MVP guide (Step 2), supabase/history/add_session_sharing.sql,
-- supabase/history/add_pencil_cells.sql and add_check_marks.sql, so a fresh project can be rebuilt from this folder.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), before 0001.
-- Idempotent: safe to run more than once, and a no-op on a project that already has these objects
-- (create ... if not exists, add column if not exists, drop policy if exists before each policy,
-- create or replace for functions, a guarded block for the realtime publication).
--
-- Not applied to the live project by this repo; compare it first (see docs/stories/quality/README.md, Q19).
--
-- Order matters on a fresh project: this file, then 0001, 0002, ... The boards read policy created
-- here is the MVP one; 0002 drops it in favour of boards_read_public. This file skips it when
-- boards_read_public already exists, so re-running it after 0002 does not bring it back.
-- Board rows themselves come from the supabase/boards/add_board_*.sql scripts, not from here.

-- 1. boards -------------------------------------------------------------------
create table if not exists boards (
  id         text primary key,
  title      text not null,
  status     text not null default 'published',
  rows       int  not null,
  cols       int  not null,
  cells      jsonb not null,
  placements jsonb not null
);

alter table boards enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'boards'
                  and policyname = 'boards_read_public') then
    drop policy if exists "Anyone can read published boards" on boards;
    create policy "Anyone can read published boards"
      on boards for select
      using (status = 'published');
  end if;
end $$;

-- 2. solver_sessions ----------------------------------------------------------
create table if not exists solver_sessions (
  id           uuid primary key default gen_random_uuid(),
  board_id     text references boards (id),
  filled_cells jsonb not null default '{}',
  updated_at   timestamptz not null default now()
);

-- Added after the MVP (add_session_sharing, add_pencil_cells, add_check_marks).
alter table solver_sessions
  add column if not exists created_at     timestamptz not null default now(),
  add column if not exists last_active_at timestamptz not null default now(),
  add column if not exists completed_at   timestamptz,
  add column if not exists pencil_cells   jsonb not null default '{}'::jsonb,
  add column if not exists checked_cells  jsonb not null default '{}'::jsonb;

alter table solver_sessions enable row level security;

-- Open read (realtime postgres_changes needs it); inserts must start empty; no direct UPDATE:
-- every write goes through the RPCs below.
drop policy if exists "Anon can read solver sessions"   on solver_sessions;
drop policy if exists "Anon can create solver sessions" on solver_sessions;
drop policy if exists "Anon can update solver sessions" on solver_sessions;

create policy "Anon can read solver sessions"
  on solver_sessions for select
  using (true);

create policy "Anon can create solver sessions"
  on solver_sessions for insert
  with check (filled_cells = '{}'::jsonb and completed_at is null);

-- 3. Realtime -----------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                  and schemaname = 'public' and tablename = 'solver_sessions') then
    alter publication supabase_realtime add table solver_sessions;
  end if;
end $$;

-- 4. Solver RPCs (final versions: pen writes also drop the pencil entry and the check mark) ----
-- p_key is "r,c", the same keying as filled_cells. An empty p_letter clears the cell. Writes to a
-- completed session are ignored (solved boards are read-only).
create or replace function set_cell(p_session_id uuid, p_key text, p_letter text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_key !~ '^[0-9]{1,3},[0-9]{1,3}$' then
    raise exception 'invalid cell key: %', p_key;
  end if;
  if char_length(coalesce(p_letter, '')) > 1 then
    raise exception 'letter must be a single character';
  end if;

  update solver_sessions
     set filled_cells   = case
                            when coalesce(p_letter, '') = ''
                              then filled_cells - p_key
                            else filled_cells || jsonb_build_object(p_key, p_letter)
                          end,
         pencil_cells   = pencil_cells - p_key,
         checked_cells  = checked_cells - p_key,
         updated_at     = now(),
         last_active_at = now()
   where id = p_session_id
     and completed_at is null;
end;
$$;

-- Ignored when the cell already holds a pen letter or the session is completed.
create or replace function set_pencil_cell(p_session_id uuid, p_key text, p_letter text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_key !~ '^[0-9]{1,3},[0-9]{1,3}$' then
    raise exception 'invalid cell key: %', p_key;
  end if;
  if char_length(coalesce(p_letter, '')) > 1 then
    raise exception 'letter must be a single character';
  end if;

  update solver_sessions
     set pencil_cells   = case
                            when coalesce(p_letter, '') = ''
                              then pencil_cells - p_key
                            else pencil_cells || jsonb_build_object(p_key, p_letter)
                          end,
         updated_at     = now(),
         last_active_at = now()
   where id = p_session_id
     and completed_at is null
     and not (filled_cells ? p_key);
end;
$$;

-- p_scope: every cell that was checked; p_keys: the subset found wrong.
create or replace function set_checked_cells(p_session_id uuid, p_keys text[], p_scope text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
begin
  foreach k in array coalesce(p_keys, '{}') || coalesce(p_scope, '{}') loop
    if k !~ '^[0-9]{1,3},[0-9]{1,3}$' then
      raise exception 'invalid cell key: %', k;
    end if;
  end loop;

  update solver_sessions
     set checked_cells  = (checked_cells - coalesce(p_scope, '{}'))
                          || coalesce(
                               (select jsonb_object_agg(x, true) from unnest(p_keys) as x),
                               '{}'::jsonb),
         updated_at     = now(),
         last_active_at = now()
   where id = p_session_id
     and completed_at is null;
end;
$$;

-- Idempotent "solved" stamp.
create or replace function mark_completed(p_session_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update solver_sessions
     set completed_at = now(), updated_at = now()
   where id = p_session_id
     and completed_at is null;
$$;

revoke execute on function set_cell(uuid, text, text)               from public;
revoke execute on function set_pencil_cell(uuid, text, text)        from public;
revoke execute on function set_checked_cells(uuid, text[], text[])  from public;
revoke execute on function mark_completed(uuid)                     from public;
grant  execute on function set_cell(uuid, text, text)               to anon, authenticated;
grant  execute on function set_pencil_cell(uuid, text, text)        to anon, authenticated;
grant  execute on function set_checked_cells(uuid, text[], text[])  to anon, authenticated;
grant  execute on function mark_completed(uuid)                     to anon, authenticated;
