-- Session writes accept only real board input (security tracker F9).
-- Before: set_cell and set_pencil_cell took any single character and any key up to 999,999 until the
-- size constraint refused more; set_checked_cells took arrays of any length, null elements included.
-- After:
--   * a letter is one Hebrew letter (א-ת) or empty (empty still erases). A letter outside that is
--     accepted only on a legacy `board-<n>` (one Latin letter) or when it occurs in an answer of the
--     board, so a board with an answer such as "TV" stays completable;
--   * a key must lie inside the board's grid (row < number of rows in `cells`, column < length of its
--     first row; `boards.rows` and `boards.cols` are not validated on write, so they are not used);
--   * set_checked_cells refuses null elements and more than 441 keys (the largest board, 21x21).
-- A malformed key or letter raises, even for an unknown or completed session; a well-formed write to
-- such a session is still ignored. Existing data is not touched.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0000, 0017 and 0022. No frontend deploy needed:
-- the app sends only keys of its own board and treats the new errors as permanent.
-- Idempotent: safe to run more than once. Re-running 0000 restores the old function bodies: re-run this after it.

do $$
begin
  if to_regprocedure('public.get_session(uuid)') is null then
    raise exception 'run 0017_session_rpc_broadcast.sql first';
  end if;
end $$;

-- Keys: well formed, and inside the session's board. One lookup for any number of keys.
create or replace function session_check_keys(p_session_id uuid, p_keys text[])
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  r int;
  c int;
begin
  if exists (select 1 from unnest(p_keys) k where k is null or k !~ '^[0-9]{1,3},[0-9]{1,3}$') then
    raise exception 'invalid cell key: %',
      (select k from unnest(p_keys) k where k is null or k !~ '^[0-9]{1,3},[0-9]{1,3}$' limit 1);
  end if;

  select jsonb_array_length(bd.cells), jsonb_array_length(bd.cells -> 0) into r, c
    from solver_sessions s join boards bd on bd.id = s.board_id
   where s.id = p_session_id;
  if not found then return; end if;                 -- unknown session: the write is ignored anyway

  if exists (select 1 from unnest(p_keys) k
              where split_part(k, ',', 1)::int >= r or split_part(k, ',', 2)::int >= c) then
    raise exception 'cell key outside the board';
  end if;
end;
$$;
revoke execute on function session_check_keys(uuid, text[]) from public, anon, authenticated;

-- One key and its letter (null or empty: no letter to check).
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
  perform session_check_keys(p_session_id, array[p_key]);

  -- Hebrew letters written as escapes (U+05D0 to U+05EA), so a paste with the wrong encoding cannot change the rule.
  if coalesce(p_letter, '') = '' or p_letter ~ '^[\u05D0-\u05EA]$' then return; end if;

  select bd.id, bd.placements into b
    from solver_sessions s join boards bd on bd.id = s.board_id
   where s.id = p_session_id;
  if not found then return; end if;

  if (b.id ~ '^board-[0-9]+$' and p_letter ~ '^[A-Za-z]$')
     or exists (select 1 from jsonb_array_elements(b.placements) e
                 where strpos(coalesce(e -> 'snapshot' ->> 'answer', e ->> 'answer', ''), p_letter) > 0) then
    return;
  end if;
  raise exception 'letter must be a Hebrew letter';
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
begin
  if coalesce(cardinality(p_keys), 0) > 441 or coalesce(cardinality(p_scope), 0) > 441 then
    raise exception 'too many cells';
  end if;
  perform session_check_keys(p_session_id, coalesce(p_keys, '{}') || coalesce(p_scope, '{}'));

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
