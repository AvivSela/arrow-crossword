-- What was revealed in a game is shared by its players, and a revealed letter is locked
-- (docs/adr/0064-reveals-shared-in-the-session.md):
--   * `solver_sessions.revealed_cells` ({"r,c": true}) records the revealed cells; get_session returns it;
--   * `reveal_cell` writes a letter and records its cell;
--   * `set_cell` no longer changes the letter of a recorded cell. A different letter, or an erase, raises
--     PT409 (HTTP 409), so the writer reads the row instead of taking its letter as saved. (A pencil letter
--     is already ignored on a filled cell, and a recorded cell is always filled.)
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0023 and BEFORE deploying the frontend that
-- calls reveal_cell. The deployed frontend keeps working: it ignores the new column and never calls the new
-- function, so only cells revealed by the new frontend are locked.
-- Idempotent: safe to run more than once. Re-running 0000 or 0023 restores a set_cell without the lock:
-- re-run this after them.

do $$
begin
  if to_regprocedure('public.session_check_cell(uuid,text,text)') is null then
    raise exception 'run 0023_session_write_limits.sql first';
  end if;
end $$;

begin;

alter table solver_sessions
  add column if not exists revealed_cells jsonb not null default '{}'::jsonb;

-- Keys are inside the board, but "0,1" and "000,1" are different keys, so the map is capped too.
alter table solver_sessions drop constraint if exists solver_sessions_revealed_size_check;
alter table solver_sessions add constraint solver_sessions_revealed_size_check
  check (octet_length(revealed_cells::text) <= 20000);

create or replace function set_cell(p_session_id uuid, p_key text, p_letter text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_filled jsonb;
begin
  if char_length(coalesce(p_letter, '')) > 1 then
    raise exception 'letter must be a single character';
  end if;
  perform session_check_cell(p_session_id, p_key, p_letter);

  update solver_sessions
     set filled_cells   = case
                            when revealed_cells ? p_key then filled_cells
                            when coalesce(p_letter, '') = ''
                              then filled_cells - p_key
                            else filled_cells || jsonb_build_object(p_key, p_letter)
                          end,
         pencil_cells   = pencil_cells - p_key,
         checked_cells  = checked_cells - p_key,
         updated_at     = now(),
         last_active_at = now()
   where id = p_session_id
     and completed_at is null
  returning filled_cells into v_filled;

  -- Only a recorded cell can still differ. Raising undoes the update.
  if found and v_filled ->> p_key is distinct from nullif(p_letter, '') then
    raise sqlstate 'PT409' using message = 'cell is revealed';
  end if;
end;
$$;

-- As set_cell with a letter, which may replace an earlier revealed one; ignored when the session is completed.
create or replace function reveal_cell(p_session_id uuid, p_key text, p_letter text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if char_length(coalesce(p_letter, '')) <> 1 then
    raise exception 'letter must be a single character';
  end if;
  perform session_check_cell(p_session_id, p_key, p_letter);

  update solver_sessions
     set filled_cells   = filled_cells || jsonb_build_object(p_key, p_letter),
         pencil_cells   = pencil_cells - p_key,
         checked_cells  = checked_cells - p_key,
         revealed_cells = revealed_cells || jsonb_build_object(p_key, true),
         updated_at     = now(),
         last_active_at = now()
   where id = p_session_id
     and completed_at is null;
end;
$$;

revoke execute on function set_cell(uuid, text, text)    from public;
revoke execute on function reveal_cell(uuid, text, text) from public;
grant  execute on function set_cell(uuid, text, text)    to anon, authenticated;
grant  execute on function reveal_cell(uuid, text, text) to anon, authenticated;

commit;
