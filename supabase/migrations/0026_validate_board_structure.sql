-- Server-side board structure check: publish_board rejects a board whose geometry would crash the
-- game page (docs/adr/0039-server-validates-board-structure.md).
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0025. No frontend deploy is needed first:
-- an old frontend shows the server's text. Idempotent: safe to run more than once. Re-run it after
-- re-running 0008, 0009 or 0021 (they restore an older publish_board).
--
-- The rules are those of src/validateBoard.js that protect rendering: structure, in-bounds,
-- blocked-cell, adjacency, length-match, crossing-agreement, clue-cell-capacity, clue-in-path. The
-- shared cases in src/__fixtures__/boardCases.js keep the two in step (supabase/tests/board-structure-check.sql).
-- Text and picture rules stay with the clue bank and F11.
--
-- The last step lists published boards that fail the check. It changes nothing: repair them by hand.

begin;

-- 1. A coordinate {r, c} of two small integers -----------------------------------
create or replace function board_coord_ok(j jsonb)
returns boolean language sql immutable
set search_path = public, pg_temp
as $$
  select jsonb_typeof(j) = 'object'
     and jsonb_typeof(j -> 'r') = 'number' and (j ->> 'r') ~ '^[0-9]{1,6}$'
     and jsonb_typeof(j -> 'c') = 'number' and (j ->> 'c') ~ '^[0-9]{1,6}$'
$$;
revoke execute on function board_coord_ok(jsonb) from public, anon, authenticated;

-- ... and inside a rows x cols grid. CASE keeps the casts from running on a malformed value.
create or replace function board_coord_in(j jsonb, p_rows int, p_cols int)
returns boolean language sql immutable
set search_path = public, pg_temp
as $$
  select case when board_coord_ok(j)
              then (j ->> 'r')::int < p_rows and (j ->> 'c')::int < p_cols
              else false end
$$;
revoke execute on function board_coord_in(jsonb, int, int) from public, anon, authenticated;

-- 2. The check: an array of 'rule: message', empty for a sound board -------------
-- p_placements are frozen placements (snapshot.answer present). Never raises on malformed json.
create or replace function board_structure_errors(p_rows int, p_cols int, p_cells jsonb, p_placements jsonb)
returns text[]
language plpgsql immutable
set search_path = public, pg_temp
as $$
declare
  errs text[] := '{}';
  r int; c int; j int; i int;
  role text;
  p jsonb; path jsonb; pos jsonb; cell jsonb;
  pid text; answer text; letters text; letter text; key text;
  pr int; pc int; qr int; qc int;
  n int;
  path_keys text[] := '{}';
  claims jsonb := '{}';
  clue_counts jsonb := '{}';
  clue_cells jsonb := '[]';    -- [{id, key}]
  bounds_ok boolean[];
  item jsonb;
begin
  if p_rows is null or p_cols is null or p_rows < 1 or p_cols < 1 or p_rows > 21 or p_cols > 21 then
    return array['structure: rows and cols must be between 1 and 21'];
  end if;
  if (case when jsonb_typeof(p_cells) = 'array' then jsonb_array_length(p_cells) else -1 end) <> p_rows then
    return array['structure: cells must be a rows x cols array'];
  end if;
  for r in 0 .. p_rows - 1 loop
    if (case when jsonb_typeof(p_cells -> r) = 'array' then jsonb_array_length(p_cells -> r) else -1 end) <> p_cols then
      return array['structure: cells must be a rows x cols array'];
    end if;
    for c in 0 .. p_cols - 1 loop
      role := p_cells -> r -> c ->> 'role';
      if role is distinct from 'open' and role is distinct from 'block' then
        errs := errs || format('structure: cell (%s,%s) must have role open or block', r, c);
      end if;
    end loop;
  end loop;
  if jsonb_typeof(p_placements) is distinct from 'array' then
    return errs || 'structure: placements must be an array'::text;
  end if;
  if jsonb_array_length(p_placements) > 150 then
    return errs || 'structure: at most 150 placements'::text;
  end if;

  for i in 0 .. jsonb_array_length(p_placements) - 1 loop
    p := p_placements -> i;
    pid := coalesce(p ->> 'id', '#' || i);
    path := p -> 'path';
    if (case when jsonb_typeof(path) = 'array' then jsonb_array_length(path) else 0 end) not between 1 and 30 then
      errs := errs || format('structure: %s path must be an array of 1 to 30 cells', pid);
      continue;
    end if;

    -- the clue cell
    pos := p -> 'clueCellPos';
    if not board_coord_in(pos, p_rows, p_cols) then
      errs := errs || format('in-bounds: %s clueCellPos is outside the grid or malformed', pid);
      pos := null;
    else
      pr := (pos ->> 'r')::int; pc := (pos ->> 'c')::int;
      key := pr || ',' || pc;
      if p_cells -> pr -> pc ->> 'role' = 'block' then
        errs := errs || format('blocked-cell: %s clueCellPos (%s,%s) is a block cell', pid, pr, pc);
      end if;
      n := coalesce((clue_counts ->> key)::int, 0) + 1;
      clue_counts := jsonb_set(clue_counts, array[key], to_jsonb(n));
      if n = 3 then
        errs := errs || format('clue-cell-capacity: %s more than 2 clues in cell (%s,%s)', pid, pr, pc);
      end if;
      clue_cells := clue_cells || jsonb_build_object('id', pid, 'key', key);
    end if;

    -- the path
    bounds_ok := array_fill(false, array[jsonb_array_length(path)]);
    for j in 0 .. jsonb_array_length(path) - 1 loop
      cell := path -> j;
      if not board_coord_in(cell, p_rows, p_cols) then
        errs := errs || format('in-bounds: %s path[%s] is outside the grid or malformed', pid, j);
        continue;
      end if;
      bounds_ok[j + 1] := true;
      qr := (cell ->> 'r')::int; qc := (cell ->> 'c')::int;
      if p_cells -> qr -> qc ->> 'role' = 'block' then
        errs := errs || format('blocked-cell: %s path[%s] (%s,%s) is a block cell', pid, j, qr, qc);
      end if;
      path_keys := path_keys || (qr || ',' || qc);
    end loop;

    if pos is not null and bounds_ok[1] then
      if abs((path -> 0 ->> 'r')::int - pr) + abs((path -> 0 ->> 'c')::int - pc) <> 1 then
        errs := errs || format('adjacency: %s clueCellPos is not adjacent to path[0]', pid);
      end if;
    end if;
    for j in 1 .. jsonb_array_length(path) - 1 loop
      if bounds_ok[j] and bounds_ok[j + 1] then
        if abs((path -> j ->> 'r')::int - (path -> (j - 1) ->> 'r')::int)
         + abs((path -> j ->> 'c')::int - (path -> (j - 1) ->> 'c')::int) <> 1 then
          errs := errs || format('adjacency: %s path[%s] is not adjacent to path[%s]', pid, j - 1, j);
        end if;
      end if;
    end loop;

    -- the answer: length, then crossings
    answer := p -> 'snapshot' ->> 'answer';
    if jsonb_typeof(p -> 'snapshot' -> 'answer') is distinct from 'string' then
      errs := errs || format('snapshot: %s has no snapshot.answer', pid);
      continue;
    end if;
    letters := regexp_replace(answer, '\s', '', 'g');
    if char_length(letters) <> jsonb_array_length(path) then
      errs := errs || format('length-match: %s answer has %s letters but the path has %s cells',
                             pid, char_length(letters), jsonb_array_length(path));
      continue;
    end if;
    for j in 0 .. jsonb_array_length(path) - 1 loop
      letter := translate(substr(letters, j + 1, 1), 'ךםןףץ', 'כמנפצ');
      if not bounds_ok[j + 1] or letter !~ '^[א-ת]$' then continue; end if;
      key := (path -> j ->> 'r') || ',' || (path -> j ->> 'c');
      if claims ? key then
        if claims ->> key <> letter then
          errs := errs || format('crossing-agreement: %s cell (%s) has "%s" but another answer has "%s"',
                                 pid, key, letter, claims ->> key);
        end if;
      else
        claims := jsonb_set(claims, array[key], to_jsonb(letter));
      end if;
    end loop;
  end loop;

  -- a clue cell that is also an answer cell
  for item in select * from jsonb_array_elements(clue_cells) loop
    if (item ->> 'key') = any (path_keys) then
      errs := errs || format('clue-in-path: %s clueCellPos (%s) is also part of an answer path',
                             item ->> 'id', item ->> 'key');
    end if;
  end loop;

  return errs;
end $$;
revoke execute on function board_structure_errors(int, int, jsonb, jsonb) from public, anon, authenticated;

-- 3. publish_board --------------------------------------------------------------
-- As in 0021, plus: the frozen board must pass board_structure_errors. A path that is not an array
-- no longer breaks the snapshot length, so that case gets the readable message too.
create or replace function publish_board(p_board_id text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare b boards%rowtype; frozen jsonb; errs text[];
begin
  if not is_author() then raise exception 'sign in required' using errcode = '42501'; end if;

  select * into b from boards where id = p_board_id for update;
  if not found or b.owner_id is distinct from auth.uid() then
    raise exception 'board not found' using errcode = '42501';     -- same message for foreign ids
  end if;
  if b.status <> 'draft' then raise exception 'only a draft can be published'; end if;

  -- Every placement needs a clueId ...
  if exists (select 1 from jsonb_array_elements(b.placements) e
              where coalesce(e ->> 'clueId', '') = '') then
    raise exception 'every clue must come from your clue bank';
  end if;
  -- ... and it must resolve to one of the caller's own bank rows (archived is fine).
  if exists (select 1
               from jsonb_array_elements(b.placements) e
               left join clue_bank cb on cb.id = e ->> 'clueId' and cb.owner_id = auth.uid()
              where cb.id is null) then
    raise exception 'a clue was not found in your clue bank';      -- same message for foreign ids
  end if;
  -- A picture clue has a place on the board, and only a picture clue has one.
  if exists (select 1
               from jsonb_array_elements(b.placements) e
               join clue_bank cb on cb.id = e ->> 'clueId' and cb.owner_id = auth.uid()
              where (cb.image is not null) <> (jsonb_typeof(e -> 'pictureAt') is not distinct from 'object')) then
    raise exception 'a picture clue and its place on the board do not match';
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', 'p' || t.ord,
             'clueCellPos', t.e -> 'clueCellPos',
             'path', t.e -> 'path',
             'snapshot', jsonb_build_object(
               'clue',   cb.clue,
               'answer', cb.answer,
               'length', case when jsonb_typeof(t.e -> 'path') = 'array'
                              then jsonb_array_length(t.e -> 'path') else 0 end)
               || case when cb.image is null then '{}'::jsonb else jsonb_build_object('image', cb.image) end,
             'clueId', cb.id)
           || case when cb.image is null then '{}'::jsonb
                   else jsonb_build_object('pictureAt', t.e -> 'pictureAt') end
           order by t.ord), '[]')
    into frozen
    from jsonb_array_elements(b.placements) with ordinality t(e, ord)
    join clue_bank cb on cb.id = t.e ->> 'clueId' and cb.owner_id = auth.uid();

  if jsonb_array_length(frozen) = 0 then raise exception 'a board needs at least one clue'; end if;
  if exists (select 1 from jsonb_array_elements(frozen) f
              where (f -> 'snapshot' ->> 'image' is null
                     and char_length(f -> 'snapshot' ->> 'clue') not between 1 and 200)
                 or (f -> 'snapshot' ->> 'clue') ~ '[\u0001-\u001F‪-‮⁦-⁩]') then
    raise exception 'clues must be 1-200 characters with no control characters';
  end if;

  errs := board_structure_errors(b.rows, b.cols, b.cells, frozen);
  if cardinality(errs) > 0 then
    raise exception 'invalid board: %', array_to_string(errs[1:5], '; ') using errcode = '22023';
  end if;

  update boards set status = 'published', placements = frozen,
         published_at = now(), listed = false                      -- unlisted until you list it
   where id = b.id;
end $$;

revoke execute on function publish_board(text) from public, anon;
grant  execute on function publish_board(text) to authenticated;

-- 4. Published boards that fail the check (nothing is changed) ------------------
do $$
declare x record; errs text[]; n int := 0;
begin
  for x in select id, rows, cols, cells, placements from boards where status = 'published' order by id loop
    begin
      errs := board_structure_errors(x.rows, x.cols, x.cells, x.placements);
    exception when others then
      errs := array['the check itself failed: ' || sqlerrm];   -- never roll the migration back for one row
    end;
    if cardinality(errs) > 0 then
      n := n + 1;
      raise notice 'board % fails: %', x.id, errs[1];
    end if;
  end loop;
  raise notice '% published board(s) fail the structure check', n;
end $$;

commit;
