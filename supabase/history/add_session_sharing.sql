-- Shared-session support for the "share a link and solve together" flow.
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner).
-- Idempotent: safe to run more than once.
--
-- WARNING: this drops the open UPDATE policy on solver_sessions. The current
-- App.jsx writes with `.update({ filled_cells })`, which stops working the
-- moment this runs. Ship the frontend change (supabase.rpc('set_cell', ...))
-- together with this script, or run the script right after deploying it.
--
-- What this does (see "docs/adr/0015-shared-sessions-link-is-the-secret.md"):
--   1. Adds created_at / last_active_at / completed_at to solver_sessions.
--   2. Adds set_cell(): an atomic per-cell merge, so two people typing in
--      different cells at the same time no longer clobber each other.
--   3. Adds mark_completed(): idempotent "Solved!" stamp.
--   4. Removes direct UPDATE from anon; all writes go through the RPCs.
--   5. Tightens INSERT so a new session must start empty.
--
-- Not done here (known hardening step before a public launch): SELECT on
-- solver_sessions stays open because realtime `postgres_changes` needs it, so
-- session ids can be enumerated by anyone holding the anon key.

-- 1. Session metadata ---------------------------------------------------------
alter table solver_sessions
  add column if not exists created_at     timestamptz not null default now(),
  add column if not exists last_active_at timestamptz not null default now(),
  add column if not exists completed_at   timestamptz;

-- 2. Atomic per-cell write ----------------------------------------------------
-- p_key is "r,c" (same keying as filled_cells). An empty p_letter clears the
-- cell. Writes to a completed session are ignored (solved boards are read-only).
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
         updated_at     = now(),
         last_active_at = now()
   where id = p_session_id
     and completed_at is null;
end;
$$;

-- 3. Idempotent completion stamp ----------------------------------------------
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

revoke execute on function set_cell(uuid, text, text) from public;
revoke execute on function mark_completed(uuid)       from public;
grant  execute on function set_cell(uuid, text, text) to anon, authenticated;
grant  execute on function mark_completed(uuid)       to anon, authenticated;

-- 4. No direct UPDATE for anon -------------------------------------------------
drop policy if exists "Anon can update solver sessions" on solver_sessions;

-- 5. New sessions must start empty ---------------------------------------------
drop policy if exists "Anon can create solver sessions" on solver_sessions;
create policy "Anon can create solver sessions"
  on solver_sessions for insert
  with check (filled_cells = '{}'::jsonb and completed_at is null);
