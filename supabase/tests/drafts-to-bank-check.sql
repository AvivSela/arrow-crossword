-- Check for 0007_drafts_to_bank.sql (story B6). Run AFTER 0007 (and 0005), by hand, in the
-- Supabase SQL editor, as the default postgres role. One transaction that ends in
-- `rollback`, so nothing is kept: the fixtures below are fake authors and boards, and the
-- conversion is run on them inside the transaction. A DO block that finishes without an
-- exception means that check PASSED; any exception stops the run, read it.
--
-- It needs boards_backup_0007, which 0028 drops: it cannot pass on a project where 0028 has run.
--
-- The conversion function touches every draft in the database, but real drafts were
-- converted by 0007 already, so this run only changes the fixtures. Assertions look at the
-- fixture ids (prefix 'tb-') and the two fixture authors only.
--
-- If the auth.users insert fails on a NOT NULL column, replace the two ids with two real
-- uids from Authentication -> Users (and in every place they appear below).

begin;
  insert into auth.users (id) values
    ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2');
  -- INSERT 0 2

  -- A bank row that already exists for A: tb-2 reuses it by text (AC3: not counted as new).
  insert into clue_bank (owner_id, clue, answer) values
    ('00000000-0000-0000-0000-0000000000a1', 'קיים', 'קק');
  -- INSERT 0 1

  insert into boards (id, owner_id, status, title, rows, cols, cells, placements)
  select v.id, v.owner::uuid, v.status, 't', 1, 1, '[[{"role":"open"}]]', v.pl::jsonb
    from (values
      -- A: two inline pairs, one finished placement with whitespace around the text, one blank
      ('tb-1', '00000000-0000-0000-0000-0000000000a1', 'draft',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"  רמז ראשון ","answer":" שמש"},
         {"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":2}],"clue":"רמז שני","answer":"דג"},
         {"clueCellPos":{"r":1,"c":0},"path":[],"clue":"","answer":""}]'),
      -- A: the same pair as tb-1 p1 (one bank row for both), the pre-existing row by text,
      --    and a placement that already carries a clueId (left alone)
      ('tb-2', '00000000-0000-0000-0000-0000000000a1', 'draft',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"רמז ראשון","answer":"שמש"},
         {"clueCellPos":{"r":1,"c":0},"path":[{"r":1,"c":1}],"clue":"קיים","answer":"קק"},
         {"clueCellPos":{"r":2,"c":0},"path":[{"r":2,"c":1}],"clueId":"already-linked"}]'),
      -- B: the same text as A's, but a separate bank row for B
      ('tb-3', '00000000-0000-0000-0000-0000000000b2', 'draft',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"רמז ראשון","answer":"שמש"}]'),
      -- skipped: second placement has a Latin answer; the first (valid) pair must NOT reach the bank
      ('tb-bad-answer', '00000000-0000-0000-0000-0000000000a1', 'draft',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"לא יווצר","answer":"ללל"},
         {"clueCellPos":{"r":1,"c":0},"path":[{"r":1,"c":1}],"clue":"x","answer":"abc"}]'),
      -- skipped: a clue without an answer
      ('tb-one-sided', '00000000-0000-0000-0000-0000000000a1', 'draft',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"רק רמז","answer":""}]'),
      -- skipped: an answer with a space inside
      ('tb-space', '00000000-0000-0000-0000-0000000000a1', 'draft',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"רמז","answer":"אב גד"}]'),
      -- skipped: a 201-character clue
      ('tb-long', '00000000-0000-0000-0000-0000000000a1', 'draft',
       ('[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"' || repeat('x', 201) || '","answer":"אב"}]')),
      -- skipped: no owner
      ('tb-ownerless', null, 'draft',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"רמז","answer":"אב"}]'),
      -- never touched: published (frozen snapshot), removed (inline text), legacy ownerless English board
      ('tb-pub', '00000000-0000-0000-0000-0000000000a1', 'published',
       '[{"id":"p1","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"snapshot":{"clue":"רמז ראשון","answer":"שמש","length":1}}]'),
      ('tb-removed', '00000000-0000-0000-0000-0000000000a1', 'removed',
       '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"clue":"נשאר","answer":"אב"}]'),
      ('tb-legacy', null, 'published',
       '[{"id":"p1","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1}],"snapshot":{"clue":"Hello","answer":"HI","length":2}}]')
    ) as v(id, owner, status, pl);
  -- INSERT 0 11

  select set_config('test.before_untouched',
    (select md5(string_agg(id || ':' || placements::text, '|' order by id)) from boards
      where id in ('tb-pub', 'tb-removed', 'tb-legacy', 'tb-ownerless', 'tb-bad-answer', 'tb-one-sided', 'tb-space', 'tb-long')), true);
  -- one row (hash of the boards that must not change)

  -- Run the conversion on the fixtures (and on any real draft still left, which is none after 0007).
  create temp table report as select * from convert_drafts_to_bank_0007();
  -- SELECT n

  -- AC6: every skipped fixture board is reported with a reason; the summary row exists
  do $$ declare r record; begin
    for r in select unnest(array['tb-bad-answer', 'tb-one-sided', 'tb-space', 'tb-long', 'tb-ownerless']) as id loop
      if not exists (select 1 from report where board_id = r.id and outcome = 'skipped' and detail <> '') then
        raise exception 'AC6: % is not reported as skipped with a reason', r.id; end if;
    end loop;
    if exists (select 1 from report where board_id in ('tb-1', 'tb-2', 'tb-3') and outcome = 'skipped') then
      raise exception 'AC6: a convertible board was skipped'; end if;
    if (select count(*) from report where outcome = 'summary') <> 1 then
      raise exception 'AC6: no single summary row'; end if;
    if not exists (select 1 from report where board_id = 'tb-bad-answer' and detail like 'p2:%Hebrew%') then
      raise exception 'AC6: the reason does not name the failing placement: %',
        (select detail from report where board_id = 'tb-bad-answer'); end if;
  end $$;
  -- DO

  -- AC1: no fixture draft keeps inline text without a clueId, except the skipped boards
  do $$ begin
    if exists (
      select 1 from boards b
       where b.id in ('tb-1', 'tb-2', 'tb-3') and exists (
         select 1 from jsonb_array_elements(b.placements) e
          where nullif(btrim(e ->> 'clueId'), '') is null
            and (nullif(btrim(coalesce(e ->> 'clue', '')), '') is not null
              or nullif(btrim(coalesce(e ->> 'answer', '')), '') is not null))) then
      raise exception 'AC1: a converted draft still holds inline text'; end if;
    if (select count(*) from report where board_id in ('tb-1', 'tb-2', 'tb-3') and outcome = 'converted') <> 3 then
      raise exception 'AC1: expected tb-1, tb-2 and tb-3 to be converted'; end if;
  end $$;
  -- DO

  -- Shapes: { clueCellPos, path, clueId }; the blank placement is the pending { clueCellPos, path };
  -- the placement that already had a clueId is unchanged
  do $$ declare pl jsonb; begin
    select placements into pl from boards where id = 'tb-1';
    if jsonb_array_length(pl) <> 3 then raise exception 'tb-1 lost a placement: %', pl; end if;
    if (select array_agg(k order by k) from jsonb_object_keys(pl -> 0) k) <> array['clueCellPos', 'clueId', 'path'] then
      raise exception 'tb-1 p1 shape: %', pl -> 0; end if;
    if pl -> 2 <> '{"clueCellPos":{"r":1,"c":0},"path":[]}'::jsonb then
      raise exception 'tb-1 blank placement shape: %', pl -> 2; end if;
    if (select placements -> 2 from boards where id = 'tb-2') <> '{"clueCellPos":{"r":2,"c":0},"path":[{"r":2,"c":1}],"clueId":"already-linked"}'::jsonb then
      raise exception 'tb-2 p3 (already linked) changed'; end if;
    if pl -> 0 -> 'path' <> '[{"r":0,"c":1}]'::jsonb or pl -> 0 -> 'clueCellPos' <> '{"r":0,"c":0}'::jsonb then
      raise exception 'geometry changed: %', pl -> 0; end if;
  end $$;
  -- DO

  -- AC2: each converted placement resolves to the same (trimmed) text it had before
  do $$ begin
    if (select cb.clue || '/' || cb.answer from boards b, jsonb_array_elements(b.placements) with ordinality t(e, o)
          join clue_bank cb on cb.id = t.e ->> 'clueId' where b.id = 'tb-1' and t.o = 1) <> 'רמז ראשון/שמש' then
      raise exception 'AC2: tb-1 p1 does not resolve to its text'; end if;
    if (select cb.clue || '/' || cb.answer from boards b, jsonb_array_elements(b.placements) with ordinality t(e, o)
          join clue_bank cb on cb.id = t.e ->> 'clueId' where b.id = 'tb-1' and t.o = 2) <> 'רמז שני/דג' then
      raise exception 'AC2: tb-1 p2 does not resolve to its text'; end if;
    if (select cb.clue || '/' || cb.answer from boards b, jsonb_array_elements(b.placements) with ordinality t(e, o)
          join clue_bank cb on cb.id = t.e ->> 'clueId' where b.id = 'tb-2' and t.o = 2) <> 'קיים/קק' then
      raise exception 'AC2: tb-2 p2 does not resolve to the pre-existing row'; end if;
    -- the same pair on two boards points at one bank row
    if (select placements -> 0 ->> 'clueId' from boards where id = 'tb-1')
       is distinct from (select placements -> 0 ->> 'clueId' from boards where id = 'tb-2') then
      raise exception 'AC2: one pair, two bank rows'; end if;
  end $$;
  -- DO

  -- AC3: new bank rows = distinct (owner, clue, answer) pairs, each for the board's own owner,
  -- and nothing for a skipped board
  do $$ begin
    if (select count(*) from clue_bank where owner_id = '00000000-0000-0000-0000-0000000000a1') <> 3 then
      raise exception 'AC3: A has % bank rows, expected 3 (קיים, רמז ראשון, רמז שני)',
        (select count(*) from clue_bank where owner_id = '00000000-0000-0000-0000-0000000000a1'); end if;
    if (select count(*) from clue_bank where owner_id = '00000000-0000-0000-0000-0000000000b2') <> 1 then
      raise exception 'AC3: B should have exactly one bank row'; end if;
    if (select cb.owner_id from boards b join clue_bank cb on cb.id = b.placements -> 0 ->> 'clueId' where b.id = 'tb-3')
       <> '00000000-0000-0000-0000-0000000000b2' then
      raise exception 'AC3: tb-3 points into another author''s bank'; end if;
    if exists (select 1 from clue_bank where clue in ('לא יווצר', 'רק רמז', 'x')) then
      raise exception 'AC3: a skipped board created a bank row'; end if;
    if (select detail from report where outcome = 'summary') not like '%, 3 new bank row(s)' then
      raise exception 'AC3: summary new-row count: %', (select detail from report where outcome = 'summary'); end if;
  end $$;
  -- DO (3 new = A: רמז ראשון, רמז שני; B: רמז ראשון. A's pre-existing קיים is reused, not new)

  -- AC4: published, removed, legacy and skipped boards are byte-identical
  do $$ begin
    if (select md5(string_agg(id || ':' || placements::text, '|' order by id)) from boards
         where id in ('tb-pub', 'tb-removed', 'tb-legacy', 'tb-ownerless', 'tb-bad-answer', 'tb-one-sided', 'tb-space', 'tb-long'))
       <> current_setting('test.before_untouched') then
      raise exception 'AC4: a board that must not change was changed'; end if;
  end $$;
  -- DO

  -- AC5: a second run converts nothing, creates no bank row and changes no placements
  select set_config('test.after_first',
    (select md5(string_agg(id || ':' || placements::text, '|' order by id)) from boards where id like 'tb-%'), true),
         set_config('test.bank_after_first', (select count(*)::text from clue_bank), true);
  -- one row

  create temp table report2 as select * from convert_drafts_to_bank_0007();
  -- SELECT n

  do $$ begin
    if exists (select 1 from report2 where outcome = 'converted' and board_id like 'tb-%') then
      raise exception 'AC5: a second run converted a fixture board again'; end if;
    if (select md5(string_agg(id || ':' || placements::text, '|' order by id)) from boards where id like 'tb-%')
       <> current_setting('test.after_first') then
      raise exception 'AC5: a second run changed placements'; end if;
    if (select count(*) from clue_bank)::text <> current_setting('test.bank_after_first') then
      raise exception 'AC5: a second run created bank rows'; end if;
    if (select count(*) from report2 where outcome = 'skipped' and board_id like 'tb-%') <> (select count(*) from report where outcome = 'skipped' and board_id like 'tb-%') then
      raise exception 'AC5: the skipped boards differ between runs'; end if;
  end $$;
  -- DO

  -- The backup is closed to the API and the function is not callable by API roles
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- returns the claims json

  do $$ begin
    perform count(*) from boards_backup_0007;
    raise exception 'UNEXPECTED SUCCESS: anon read boards_backup_0007';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table boards_backup_0007)

  do $$ begin
    perform convert_drafts_to_bank_0007();
    raise exception 'UNEXPECTED SUCCESS: anon ran the conversion';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for function convert_drafts_to_bank_0007)

  reset role;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  do $$ begin
    perform count(*) from boards_backup_0007;
    raise exception 'UNEXPECTED SUCCESS: an author read boards_backup_0007';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table boards_backup_0007)

  do $$ begin
    perform convert_drafts_to_bank_0007();
    raise exception 'UNEXPECTED SUCCESS: an author ran the conversion';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for function convert_drafts_to_bank_0007)
rollback;
