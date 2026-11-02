-- Check: wrong-letter marks, shared across the session.
--
-- Run in the Supabase SQL editor. Safe to run before deploying the frontend
-- (the old frontend ignores the new column). The frontend tolerates the column
-- being absent, but Check fails until this has been run. Idempotent.
--
--   1. Adds solver_sessions.checked_cells, shaped {"r,c": true}: cells a player
--      checked and found wrong. The client decides which cells are wrong.
--   2. Replaces set_cell(): any pen write (or clear) also drops that cell's
--      check mark, so typing over a wrong letter clears it.
--   3. Adds set_checked_cells(): replaces the marks inside p_scope with p_keys.
--      Ignored once the session is completed.
-- Marks never count toward "solved": isSolved only reads filled_cells.

alter table solver_sessions
  add column if not exists checked_cells jsonb not null default '{}'::jsonb;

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

revoke execute on function set_checked_cells(uuid, text[], text[]) from public;
grant  execute on function set_checked_cells(uuid, text[], text[]) to anon, authenticated;
