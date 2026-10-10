-- Pencil mode: tentative letters, shared across the session.
--
-- Run in the Supabase SQL editor. Safe to run before deploying the frontend
-- (the old frontend ignores the new column). The frontend tolerates the column
-- being absent, but pencil writes fail until this has been run.
--
--   1. Adds solver_sessions.pencil_cells, shaped like filled_cells ({"r,c": letter}).
--   2. Replaces set_cell(): any pen write (or clear) also drops that cell's pencil entry.
--   3. Adds set_pencil_cell(): ignored when the cell already holds a pen letter
--      (a guess never downgrades a committed letter) or the session is completed.
-- Pencil letters never count toward "solved": isSolved only reads filled_cells.

alter table solver_sessions
  add column if not exists pencil_cells jsonb not null default '{}'::jsonb;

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
         updated_at     = now(),
         last_active_at = now()
   where id = p_session_id
     and completed_at is null;
end;
$$;

-- An empty p_letter clears the pencil entry.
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

revoke execute on function set_pencil_cell(uuid, text, text) from public;
grant  execute on function set_pencil_cell(uuid, text, text) to anon, authenticated;
