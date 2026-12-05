-- Read a session by id and sync it over Realtime Broadcast, and tighten session inserts.
-- First half of closing session enumeration (docs/decisions/0014-sessions-read-by-id.md).
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0016 and BEFORE deploying the frontend that
-- calls get_session. It only adds to what the old frontend uses, so live play keeps working. 0018 then
-- closes the open read; run it after the deploy.
-- Idempotent: safe to run more than once. Re-run it after re-running 0000 (which restores the looser insert
-- policy), then run 0018 again.

-- 1. A version number clients can order states by ------------------------------
-- updated_at cannot do this: now() is the transaction's start, and a later writer may have started earlier.
-- The row lock makes revision strictly increasing.
alter table solver_sessions
  add column if not exists revision bigint not null default 0;

create or replace function solver_sessions_bump_revision()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;

drop trigger if exists solver_sessions_revision on solver_sessions;
create trigger solver_sessions_revision before update on solver_sessions
  for each row execute function solver_sessions_bump_revision();

-- 2. Read one session, by its id only ------------------------------------------
create or replace function get_session(p_session_id uuid)
returns setof solver_sessions
language sql
stable
security definer
set search_path = public
as $$
  select * from solver_sessions where id = p_session_id;
$$;

revoke execute on function get_session(uuid) from public;
grant  execute on function get_session(uuid) to anon, authenticated;

-- 3. Tell the session's channel about every change ------------------------------
-- A public channel named after the session: knowing the id is what grants access, as for the writes.
-- The last argument (private) must match the client channel, which is public.
create or replace function solver_sessions_broadcast()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform realtime.send(
    jsonb_build_object(
      'filled_cells',  new.filled_cells,
      'pencil_cells',  new.pencil_cells,
      'checked_cells', new.checked_cells,
      'completed_at',  new.completed_at,
      'revision',      new.revision
    ),
    'state',
    'session-' || new.id,
    false
  );
  return null;
end;
$$;

drop trigger if exists solver_sessions_state on solver_sessions;
create trigger solver_sessions_state after update on solver_sessions
  for each row execute function solver_sessions_broadcast();

revoke execute on function solver_sessions_bump_revision() from public, anon, authenticated;
revoke execute on function solver_sessions_broadcast()     from public, anon, authenticated;

-- 4. A new session is empty and belongs to a published board --------------------
-- Clients may name only these three columns; everything else takes its default.
revoke insert on solver_sessions from anon, authenticated;
grant  insert (id, board_id, filled_cells) on solver_sessions to anon, authenticated;

drop policy if exists "Anon can create solver sessions" on solver_sessions;
create policy "Anon can create solver sessions"
  on solver_sessions for insert
  with check (
    filled_cells      = '{}'::jsonb
    and pencil_cells  = '{}'::jsonb
    and checked_cells = '{}'::jsonb
    and completed_at is null
    and exists (select 1 from boards b where b.id = board_id and b.status = 'published')
  );

-- 5. A cap on how large a session can grow --------------------------------------
-- A full 21x21 board is about 7 KB per map; the cell keys the RPCs accept reach far past any board.
-- not valid: existing rows are not checked now, every later insert and update is.
alter table solver_sessions drop constraint if exists solver_sessions_size_check;
alter table solver_sessions add constraint solver_sessions_size_check check (
      octet_length(filled_cells::text)  <= 20000
  and octet_length(pencil_cells::text)  <= 20000
  and octet_length(checked_cells::text) <= 20000
) not valid;
