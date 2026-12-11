-- Session writes accept only real board input (security tracker F9).
-- Before: set_cell and set_pencil_cell took any single character and any key up to 999,999 until the
-- size constraint refused more; set_checked_cells took arrays of any length, null elements included.
-- After:
--   * a letter is one Hebrew letter (א-ת) or empty (empty still erases); the legacy English boards
--     `board-<n>` keep accepting a single Latin letter;
--   * a key must lie inside the session's board (row < boards.rows, column < boards.cols);
--   * set_checked_cells refuses null elements and more than 441 keys (the largest board, 21x21).
-- A write to an unknown or completed session is still ignored. Existing data is not touched.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0000 and 0017. No frontend deploy needed:
-- the app only sends Hebrew letters and keys of its own board, and treats the new errors as permanent.
-- Idempotent: safe to run more than once. Re-running 0000 restores the old function bodies: re-run this after it.

do $$
begin
  if to_regprocedure('public.get_session(uuid)') is null then
    raise exception 'run 0017_session_rpc_broadcast.sql first';
  end if;
end $$;

-- One check for all three RPCs. p_letter null means "no letter to check" (checked-cell marks).
create or replace function session_check_cell(p_session_id uuid, p_key text, p_letter text)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  b record;
begin
  if p_key is null or p_key !~ '^[0-9]{1,3},[0-9]{1,3}$' then
    raise exception 'invalid cell key: %', p_key;
  end if;

  select bd.id, bd.rows, bd.cols into b
    from solver_sessions s join boards bd on bd.id = s.board_id
   where s.id = p_session_id;
  if not found then return; end if;                 -- unknown session: the write is ignored anyway

  if split_part(p_key, ',', 1)::int >= b.rows or split_part(p_key, ',', 2)::int >= b.cols then
    raise exception 'cell key outside the board: %', p_key;
  end if;

  if coalesce(p_letter, '') <> ''
     and p_letter !~ '^[א-ת]$'
     and not (b.id ~ '^board-[0-9]+$' and p_letter ~ '^[A-Za-z]$') then
    raise exception 'letter must be a Hebrew letter';
  end if;
end;
$$;
revoke execute on function session_check_cell(uuid, text, text) from public, anon, authenticated;

create or replace function set_cell(p_session_id uuid, p_key text, p_letter text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if char_length(coalesce(p_letter, '')) > 1 then
    raise exception 'letter must be a single character';
  end if;
  perform session_check_cell(p_session_id, p_key, p_letter);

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
set search_path = public, pg_temp
as $$
begin
  if char_length(coalesce(p_letter, '')) > 1 then
    raise exception 'letter must be a single character';
  end if;
  perform session_check_cell(p_session_id, p_key, p_letter);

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
set search_path = public, pg_temp
as $$
declare
  k text;
begin
  if coalesce(cardinality(p_keys), 0) > 441 or coalesce(cardinality(p_scope), 0) > 441 then
    raise exception 'too many cells';
  end if;
  foreach k in array coalesce(p_keys, '{}') || coalesce(p_scope, '{}') loop
    perform session_check_cell(p_session_id, k, null);   -- a null element fails the key check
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

revoke execute on function set_cell(uuid, text, text)               from public;
revoke execute on function set_pencil_cell(uuid, text, text)        from public;
revoke execute on function set_checked_cells(uuid, text[], text[])  from public;
grant  execute on function set_cell(uuid, text, text)               to anon, authenticated;
grant  execute on function set_pencil_cell(uuid, text, text)        to anon, authenticated;
grant  execute on function set_checked_cells(uuid, text[], text[])  to anon, authenticated;
