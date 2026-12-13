-- Unlist and take down no longer depend on the version the moderator saw (docs/adr/0043), the board and
-- like limits take turns per user, and publish_board checks picture positions (docs/adr/0044).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0029. No frontend
-- deploy is needed first. Idempotent: safe to run more than once. Re-run it after re-running 0002,
-- 0013, 0015 or 0026.
--
-- The last step lists published boards that fail the structure check. It changes nothing: repair them
-- by hand.

begin;

-- 1. admin_moderate -----------------------------------------------------------
-- As in 0015, except that unlist and remove of a published board do not need the updated_at the
-- moderator saw: they only reduce what is public. A board the moderator has not seen keeps its place in the review queue.
create or replace function admin_moderate(p_board_id text, p_action text, p_seen_updated_at timestamptz)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare b boards%rowtype; seen boolean;
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('list', 'unlist', 'remove') then
    raise exception 'unknown action';
  end if;

  select * into b from boards where id = p_board_id for update;
  if not found or b.status = 'draft' then raise exception 'board not found'; end if;
  seen := b.updated_at is not distinct from p_seen_updated_at;
  if not seen and (p_action = 'list' or b.status <> 'published') then
    raise exception 'the board changed; reload';
  end if;
  if b.status <> 'published' then raise exception 'only a published board can be moderated'; end if;

  update boards
     set status      = case when p_action = 'remove' then 'removed' else status end,
         listed      = (p_action = 'list'),
         reviewed_at = case when p_action = 'remove' or seen then now() else reviewed_at end
   where id = b.id;

  insert into moderation_log (board_id, board_title, admin_id, action)
    values (b.id, b.title, auth.uid(), p_action);
end $$;

-- 2. quotas -------------------------------------------------------------------
-- As in 0002 and 0013, with the per-user lock of clue_bank_quota (0019): inserts of one user take turns.
create or replace function boards_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  if (select count(*) from boards where owner_id = new.owner_id) >= 50 then
    raise exception 'board limit reached (50)' using errcode = '54000';
  end if;
  return new;
end $$;

create or replace function board_likes_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  -- the same board is left out, so re-liking at the limit reports the duplicate, not the limit
  if (select count(*) from board_likes
       where user_id = new.user_id and board_id <> new.board_id) >= 500 then
    raise exception 'like limit reached (500)' using errcode = '54000';
  end if;
  return new;
end $$;

-- 3. board_structure_errors ---------------------------------------------------
-- As in 0026, plus the picture rules.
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
  area text[];                 -- the cells under one picture
  covered text[] := '{}';
  pictures int := 0;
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

  -- pictures, as checkPictures in src/validateBoard.js: 2 x 2 cells from pictureAt
  for i in 0 .. jsonb_array_length(p_placements) - 1 loop
    p := p_placements -> i;
    if coalesce(jsonb_typeof(p -> 'pictureAt'), 'null') = 'null'
       and coalesce(jsonb_typeof(p -> 'snapshot' -> 'image'), 'null') = 'null' then
      continue;
    end if;
    pid := coalesce(p ->> 'id', '#' || i);
    pictures := pictures + 1;
    pos := p -> 'pictureAt';
    if not (board_coord_in(pos, p_rows - 1, p_cols - 1)) then
      errs := errs || format('image-bounds: %s the picture does not fit inside the grid', pid);
      continue;
    end if;
    pr := (pos ->> 'r')::int; pc := (pos ->> 'c')::int;
    area := array[pr || ',' || pc, pr || ',' || (pc + 1), (pr + 1) || ',' || pc, (pr + 1) || ',' || (pc + 1)];
    if exists (select 1 from unnest(area) a
                where p_cells -> split_part(a, ',', 1)::int -> split_part(a, ',', 2)::int ->> 'role' = 'block') then
      errs := errs || format('image-block: %s the picture covers a block cell', pid);
    end if;
    if area && covered then
      errs := errs || format('image-overlap: %s the picture overlaps another one', pid);
    end if;
    if area && path_keys then
      errs := errs || format('image-path: %s the picture covers an answer path', pid);
    end if;
    if not coalesce(((p -> 'clueCellPos' ->> 'r') || ',' || (p -> 'clueCellPos' ->> 'c')) = any (area), false) then
      errs := errs || format('image-clue-cell: %s clueCellPos is not under the picture', pid);
    end if;
    if exists (select 1 from jsonb_array_elements(p_placements) with ordinality q(e, ord)
                where q.ord <> i + 1
                  and ((q.e -> 'clueCellPos' ->> 'r') || ',' || (q.e -> 'clueCellPos' ->> 'c')) = any (area)) then
      errs := errs || format('image-clue: %s another clue starts from under the picture', pid);
    end if;
    covered := covered || area;
  end loop;
  if pictures > 6 then
    errs := errs || format('structure: %s pictures, the maximum is 6', pictures);
  end if;

  return errs;
end $$;
revoke execute on function board_structure_errors(int, int, jsonb, jsonb) from public, anon, authenticated;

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
