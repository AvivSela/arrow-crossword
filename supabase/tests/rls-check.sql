-- RLS checks. Run by hand in the Supabase SQL editor, with every migration in
-- supabase/migrations applied. Everything happens in one transaction that ends in
-- `rollback`, so nothing is kept.
--
-- A statement that is expected to fail would abort the transaction, so each
-- negative case is wrapped in a DO block that passes when the error is raised
-- and raises 'UNEXPECTED SUCCESS' when it is not. A DO block that finishes
-- without an exception means that check PASSED. Any exception stops the run:
-- read it, fix the policy, run again.
--
-- If the auth.users insert fails on a NOT NULL column, replace the two ids with
-- two real uids from Authentication -> Users (and keep the claims below in sync).
-- refresh_snapshot (story B10) is created by 0009. The trigger that drops likes is created by 0014.
-- publish_board is created by 0003 (bank-only since 0008): before it exists the anon call fails with
-- "function does not exist", afterwards with "permission denied"; both pass.

begin;
  insert into auth.users (id) values
    ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2');
  -- INSERT 0 2

  ---------------------------------------------------------------- author A
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  insert into boards (title, rows, cols, cells, placements)
    values ('t', 1, 1, '[[{"role":"open"}]]', '[]');
  -- INSERT 0 1 (draft owned by A; id comes from the 'b-' default)

  select id, owner_id, status, listed from boards where owner_id = auth.uid();
  -- 1 row: id 'b-' + 10 hex, owner_id ...a1, status 'draft', listed false

  do $$ begin
    insert into boards (title, rows, cols, cells, placements, status)
      values ('p', 1, 1, '[[{"role":"open"}]]', '[]', 'published');
    raise exception 'UNEXPECTED SUCCESS: A inserted a published board';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for column status)

  do $$ begin
    update boards set status = 'published' where title = 't';
    raise exception 'UNEXPECTED SUCCESS: A set status';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for column status)

  do $$ begin
    update boards set owner_id = '00000000-0000-0000-0000-0000000000b2' where title = 't';
    raise exception 'UNEXPECTED SUCCESS: A set owner_id';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for column owner_id)

  do $$ begin
    update boards set listed = true where title = 't';
    raise exception 'UNEXPECTED SUCCESS: A set listed';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for column listed)

  do $$ begin
    insert into boards (title, rows, cols, cells, placements)
      values ('big', 22, 1, '[]', '[]');
    raise exception 'UNEXPECTED SUCCESS: 22 rows accepted';
  exception when check_violation then null; end $$;
  -- DO (violates boards_limits_check)

  do $$ begin
    insert into boards (title, rows, cols, cells, placements)
      values ('bad' || chr(8238) || 'title', 1, 1, '[]', '[]');
    raise exception 'UNEXPECTED SUCCESS: bidi-override title accepted';
  exception when check_violation then null; end $$;
  -- DO (violates boards_limits_check)

  update boards set title = 't2' where title = 't';
  -- UPDATE 1 (own draft is editable); updated_at moves via boards_set_updated_at

  update boards set title = 't' where title = 't2';
  -- UPDATE 1

  ---------------------------------------------------------------- anonymous JWT
  -- An anonymous Supabase user has role = authenticated and is_anonymous = true.
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
  -- returns the claims json

  do $$ begin
    insert into boards (title, rows, cols, cells, placements)
      values ('anon-user', 1, 1, '[]', '[]');
    raise exception 'UNEXPECTED SUCCESS: anonymous user inserted';
  exception when insufficient_privilege then null; end $$;
  -- DO (new row violates row-level security policy)

  do $$ declare n int; begin
    update boards set title = 'x' where title = 't';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: anonymous user updated % row(s)', n; end if;
  end $$;
  -- DO (0 rows updated)

  do $$ declare n int; begin
    delete from boards where title = 't';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: anonymous user deleted % row(s)', n; end if;
  end $$;
  -- DO (0 rows deleted)

  ---------------------------------------------------------------- author B
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  -- returns the claims json

  select count(*) from boards where status = 'draft';
  -- 0 (B cannot see A's draft)

  do $$ declare n int; begin
    update boards set title = 'x' where title = 't';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: B updated % row(s)', n; end if;
  end $$;
  -- DO (UPDATE 0)

  do $$ declare n int; begin
    delete from boards where title = 't';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: B deleted % row(s)', n; end if;
  end $$;
  -- DO (DELETE 0)

  ---------------------------------------------------------------- published rows are locked
  -- Simulate publish_board (0003) as the table owner, then try to edit as A.
  reset role;
  update boards set status = 'published' where title = 't';
  -- UPDATE 1

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  do $$ declare n int; begin
    update boards set title = 'edited' where title = 't';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: owner edited a published board (% row(s))', n; end if;
  end $$;
  -- DO (0 rows updated: the update policy needs the existing row to be a draft)

  do $$ declare n int; begin
    delete from boards where title = 't';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: owner deleted a published board (% row(s))', n; end if;
  end $$;
  -- DO (0 rows deleted)

  select count(*) from boards where title = 't';
  -- 1 (A still reads it: public policy and own policy)

  ---------------------------------------------------------------- anon
  reset role;
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- returns the claims json

  select count(*) filter (where status <> 'published') as non_published, count(*) as total from boards;
  -- non_published = 0; total = the legacy boards plus 't' (visible only because it was published above)

  do $$ begin
    perform publish_board('board-1');
    raise exception 'UNEXPECTED SUCCESS: anon called publish_board';
  exception when insufficient_privilege or undefined_function then null; end $$;
  -- DO (permission denied for function publish_board; or "does not exist" before 0003)

  do $$ begin
    insert into boards (title, rows, cols, cells, placements) values ('x', 1, 1, '[]', '[]');
    raise exception 'UNEXPECTED SUCCESS: anon inserted';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table boards)

  do $$ begin
    update boards set title = title;
    raise exception 'UNEXPECTED SUCCESS: anon updated';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table boards)

  do $$ begin
    delete from boards where false;
    raise exception 'UNEXPECTED SUCCESS: anon deleted';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table boards; checked before any row is looked at)

  ---------------------------------------------------------------- publish_board (0003)
  -- Needs 0008. Author A tries to publish drafts that still hold inline text.
  reset role;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  insert into boards (title, rows, cols, cells, placements) values
    ('pub', 2, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
     '[{"id":"zz","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],"clue":"  first clue  ","answer":"א ב\tג"},
       {"id":"yy","clueCellPos":{"r":1,"c":0},"path":[{"r":1,"c":1},{"r":1,"c":2}],"clue":"second","answer":"דה","snapshot":{"clue":"IGNORED","answer":"X","length":99}}]'),
    ('pub-empty', 1, 1, '[[{"role":"open"}]]', '[]'),
    ('pub-long', 1, 3, '[[{"role":"open"},{"role":"open"},{"role":"open"}]]',
     ('[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2}],"clue":"' || repeat('x', 201) || '","answer":"אב"}]')::jsonb);
  -- INSERT 0 3

  select set_config('test.id_pub',   (select id from boards where title = 'pub'),       true),
         set_config('test.id_empty', (select id from boards where title = 'pub-empty'), true),
         set_config('test.id_long',  (select id from boards where title = 'pub-long'),  true);
  -- one row with the three ids

  -- author B cannot publish A's board (same message as for a missing id)
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  -- returns the claims json

  do $$ begin
    perform publish_board(current_setting('test.id_pub'));
    raise exception 'UNEXPECTED SUCCESS: B published A''s board';
  exception when insufficient_privilege then
    if sqlerrm <> 'board not found' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (board not found)

  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  do $$ begin
    perform publish_board(current_setting('test.id_empty'));
    raise exception 'UNEXPECTED SUCCESS: empty board published';
  exception when raise_exception then
    if sqlerrm <> 'a board needs at least one clue' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (a board needs at least one clue)

  -- 0008 (B7): inline text no longer publishes, so the success path of 0003 is covered by
  -- the bank block below. Both inline boards fail with the same message and stay drafts.
  do $$ begin
    perform publish_board(current_setting('test.id_pub'));
    raise exception 'UNEXPECTED SUCCESS: inline-only board published';
  exception when raise_exception then
    if sqlerrm <> 'every clue must come from your clue bank' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (every clue must come from your clue bank)

  do $$ begin
    perform publish_board(current_setting('test.id_long'));
    raise exception 'UNEXPECTED SUCCESS: inline 201-character clue published';
  exception when raise_exception then
    if sqlerrm <> 'every clue must come from your clue bank' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (every clue must come from your clue bank)

  select count(*) from boards
   where id in (current_setting('test.id_pub'), current_setting('test.id_long')) and status = 'draft';
  -- 2 (both are still drafts)

  ---------------------------------------------------------------- clue_bank (0005)
  -- Needs 0005. Covers B1 AC2 to AC8 (AC1, running 0005 twice, is a manual check).
  -- The fake users above own no bank rows, so counts below are not affected by real data.
  reset role;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  -- AC2: no id, owner_id or length sent; clue is stored trimmed
  insert into clue_bank (clue, answer) values ('  פרי אדום  ', 'תפוח');
  -- INSERT 0 1

  do $$ declare r clue_bank%rowtype; begin
    select * into r from clue_bank where answer = 'תפוח';
    if not found then raise exception 'row not visible to its owner'; end if;
    if r.owner_id <> '00000000-0000-0000-0000-0000000000a1' then raise exception 'owner_id is %', r.owner_id; end if;
    if r.id is null or r.id = '' then raise exception 'no generated id'; end if;
    if r.length <> 4 then raise exception 'length is %', r.length; end if;
    if r.clue <> 'פרי אדום' then raise exception 'clue not trimmed: [%]', r.clue; end if;
  end $$;
  -- DO (owner a1, generated id, length 4, clue trimmed)

  -- AC3: same pair again is a unique violation, an upsert returns the existing row
  do $$ begin
    insert into clue_bank (clue, answer) values ('פרי אדום', 'תפוח');
    raise exception 'UNEXPECTED SUCCESS: duplicate pair inserted';
  exception when unique_violation then null; end $$;
  -- DO (violates clue_bank_owner_clue_answer_key)

  do $$ declare first_id text; again_id text; n int; begin
    select id into first_id from clue_bank where answer = 'תפוח';
    insert into clue_bank (clue, answer) values ('  פרי אדום ', 'תפוח')
      on conflict (owner_id, clue, answer) do update set archived_at = null
      returning id into again_id;
    if again_id is distinct from first_id then raise exception 'upsert returned %, expected %', again_id, first_id; end if;
    select count(*) into n from clue_bank where answer = 'תפוח';
    if n <> 1 then raise exception 'expected 1 row for the pair, found %', n; end if;
  end $$;
  -- DO (upsert returns the existing id, still one row)

  insert into clue_bank (clue, answer) values ('פרי עגול', 'תפוח');
  -- INSERT 0 1 (same answer, different clue)

  -- AC7: rejected values, and the accepted boundaries
  do $$ declare c record; begin
    for c in select * from (values
      ('empty clue',        '',                         'אב'),
      ('blank clue',        '   ',                      'אב'),
      ('201-char clue',     repeat('x', 201),           'אב'),
      ('control character', 'a' || chr(1) || 'b',       'אב'),
      ('bidi override',     'a' || chr(8238) || 'b',    'אב'),
      ('latin answer',      'ok',                       'abc'),
      ('31-letter answer',  'ok',                       repeat('א', 31)),
      ('double space',      'ok',                       'א  ב'),
      ('trailing space',    'ok',                       'א '),
      ('empty answer',      'ok',                       '')
    ) v(label, clue, answer) loop
      begin
        insert into clue_bank (clue, answer) values (c.clue, c.answer);
        raise exception 'UNEXPECTED SUCCESS: % accepted', c.label;
      exception when check_violation then null;
      end;
    end loop;
  end $$;
  -- DO (ten check violations)

  -- a space between words is kept and does not count toward the length
  do $$ declare r clue_bank; begin
    insert into clue_bank (clue, answer) values ('שתי מילים', 'אב גד') returning * into r;
    if r.answer <> 'אב גד' or r.length <> 4 then raise exception 'got [%], length %', r.answer, r.length; end if;
  end $$;
  -- DO (answer kept, length 4; needs 0012)

  insert into clue_bank (clue, answer) values (repeat('x', 200), repeat('א', 30));
  -- INSERT 0 1 (200 characters and 30 letters are the largest accepted values)

  -- AC4: other authors, an anonymous JWT and anon see and change nothing
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  -- returns the claims json

  select count(*) from clue_bank;
  -- 0 (B cannot see A's rows)

  do $$ declare n int; begin
    update clue_bank set clue = 'defaced';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: B updated % row(s)', n; end if;
  end $$;
  -- DO (UPDATE 0)

  do $$ begin
    insert into clue_bank (clue, answer, owner_id)
      values ('forged', 'אב', '00000000-0000-0000-0000-0000000000a1');
    raise exception 'UNEXPECTED SUCCESS: B chose an owner_id';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for column owner_id)

  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
  -- returns the claims json

  select count(*) from clue_bank;
  -- 0 (an anonymous Supabase user is not an author, even with A's uid)

  do $$ begin
    insert into clue_bank (clue, answer) values ('anon-user', 'אב');
    raise exception 'UNEXPECTED SUCCESS: anonymous user inserted';
  exception when insufficient_privilege then null; end $$;
  -- DO (new row violates row-level security policy)

  reset role;
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- returns the claims json

  do $$ declare n int; begin
    select count(*) into n from clue_bank;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: anon read % row(s)', n; end if;
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table clue_bank)

  do $$ begin
    insert into clue_bank (clue, answer) values ('anon', 'אב');
    raise exception 'UNEXPECTED SUCCESS: anon inserted';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table clue_bank)

  -- AC5: clue text is editable and updated_at moves; the answer is not
  -- now() is fixed inside a transaction, so backdate updated_at (trigger off, as table owner) first.
  reset role;
  alter table clue_bank disable trigger clue_bank_set_updated_at;
  update clue_bank set updated_at = now() - interval '1 day' where clue = 'פרי עגול';
  alter table clue_bank enable trigger clue_bank_set_updated_at;
  -- UPDATE 1

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  update clue_bank set clue = '  פרי עגול ומתוק ' where clue = 'פרי עגול';
  -- UPDATE 1

  do $$ declare r clue_bank%rowtype; begin
    select * into r from clue_bank where clue = 'פרי עגול ומתוק';
    if not found then raise exception 'edited clue not found (or not trimmed)'; end if;
    if r.updated_at < now() then raise exception 'updated_at did not move: %', r.updated_at; end if;
  end $$;
  -- DO (clue edited and trimmed, updated_at moved)

  do $$ begin
    update clue_bank set answer = 'אבג' where clue = 'פרי עגול ומתוק';
    raise exception 'UNEXPECTED SUCCESS: A changed an answer';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for column answer)

  reset role;
  do $$ begin
    update clue_bank set answer = 'אבג' where clue = 'פרי עגול ומתוק';
    raise exception 'UNEXPECTED SUCCESS: the trigger let an answer change';
  exception when raise_exception then
    if sqlerrm not like 'the answer of a clue cannot be changed%' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (the trigger refuses it even for the table owner)

  -- AC6: nobody deletes
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  do $$ declare n int; begin
    delete from clue_bank where answer = 'תפוח';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: A deleted % row(s)', n; end if;
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table clue_bank)

  select count(*) from clue_bank where answer = 'תפוח';
  -- 2 (both rows are still there)

  -- AC8: archiving keeps the row readable and the answer unchanged; an upsert brings it back
  update clue_bank set archived_at = now() where clue = 'פרי אדום';
  -- UPDATE 1

  do $$ declare r clue_bank%rowtype; begin
    select * into r from clue_bank where clue = 'פרי אדום';
    if not found then raise exception 'archived row is not readable by its owner'; end if;
    if r.archived_at is null then raise exception 'archived_at not set'; end if;
    if r.answer <> 'תפוח' then raise exception 'answer changed to %', r.answer; end if;
  end $$;
  -- DO (archived, still readable, answer 'תפוח')

  do $$ declare r clue_bank%rowtype; begin
    insert into clue_bank (clue, answer) values ('פרי אדום', 'תפוח')
      on conflict (owner_id, clue, answer) do update set archived_at = null
      returning * into r;
    if r.archived_at is not null then raise exception 'upsert did not un-archive'; end if;
  end $$;
  -- DO (archived_at back to null)

  ---------------------------------------------------------------- publish_board with the bank (0006, bank-only since 0008)
  -- Needs 0008 (and 0003, 0005). Covers B3 AC2 and AC4 to AC8 and B7 AC1 to AC3; the
  -- inline-only B3 AC1 and AC3 now expect failure.
  -- A owns bank rows c1 (3 letters) and c2 (2 letters, archived below); B owns cb.
  reset role;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  -- returns the claims json

  insert into clue_bank (clue, answer) values ('רמז של בי', 'בבב');
  -- INSERT 0 1

  select set_config('test.cb', (select id from clue_bank where clue = 'רמז של בי'), true);
  -- one row with B's bank id

  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  insert into clue_bank (clue, answer) values ('  רמז ראשון ', 'שמש'), ('רמז שני', 'דג');
  -- INSERT 0 2

  select set_config('test.c1', (select id from clue_bank where clue = 'רמז ראשון'), true),
         set_config('test.c2', (select id from clue_bank where clue = 'רמז שני'),  true);
  -- one row with the two ids

  update clue_bank set archived_at = now() where id = current_setting('test.c2');
  -- UPDATE 1 (c2 is archived: AC6 publishes it anyway)

  -- p1 (3 cells) and p2 (2 cells) on a 2 x 4 board
  insert into boards (title, rows, cols, cells, placements) values
    ('b3-bank', 2, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
     ('[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],"clueId":"' || current_setting('test.c1') || '"},
        {"clueCellPos":{"r":1,"c":0},"path":[{"r":1,"c":1},{"r":1,"c":2}],"clueId":"' || current_setting('test.c2') || '","snapshot":{"clue":"IGNORED","answer":"X","length":99},"clue":"IGNORED","answer":"X"}]')::jsonb),
    ('b3-mix', 2, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
     ('[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],"clueId":"' || current_setting('test.c1') || '"},
        {"clueCellPos":{"r":1,"c":0},"path":[{"r":1,"c":1},{"r":1,"c":2}],"clue":"  inline two ","answer":"ד ה"}]')::jsonb),
    ('b3-inline', 2, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
     '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],"clue":"  inline one  ","answer":"שמש"}]'),
    ('b3-foreign', 2, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
     ('[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],"clueId":"' || current_setting('test.cb') || '"}]')::jsonb),
    ('b3-missing', 2, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
     '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],"clueId":"no-such-clue"}]'),
    ('b3-long', 1, 3, '[[{"role":"open"},{"role":"open"},{"role":"open"}]]',
     ('[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2}],"clue":"' || repeat('x', 201) || '","answer":"אב"}]')::jsonb);
  -- INSERT 0 6

  select set_config('test.b_bank',    (select id from boards where title = 'b3-bank'),    true),
         set_config('test.b_mix',     (select id from boards where title = 'b3-mix'),     true),
         set_config('test.b_inline',  (select id from boards where title = 'b3-inline'),  true),
         set_config('test.b_foreign', (select id from boards where title = 'b3-foreign'), true),
         set_config('test.b_missing', (select id from boards where title = 'b3-missing'), true),
         set_config('test.b_long',    (select id from boards where title = 'b3-long'),    true);
  -- one row with the six ids

  -- B7 AC1: inline only now fails, and the board stays a draft
  do $$ begin
    perform publish_board(current_setting('test.b_inline'));
    raise exception 'UNEXPECTED SUCCESS: inline-only board published';
  exception when raise_exception then
    if sqlerrm <> 'every clue must come from your clue bank' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (every clue must come from your clue bank)

  -- AC2 + AC6: bank clues are frozen from the bank (c2 is archived); client text is ignored
  select publish_board(current_setting('test.b_bank'));
  -- 1 row (void)

  do $$ declare pl jsonb; begin
    select placements into pl from boards where id = current_setting('test.b_bank');
    if pl -> 0 ->> 'id' <> 'p1' or pl -> 1 ->> 'id' <> 'p2' then
      raise exception 'ids are %, %', pl -> 0 ->> 'id', pl -> 1 ->> 'id'; end if;
    if pl -> 0 -> 'snapshot' <> jsonb_build_object('clue', 'רמז ראשון', 'answer', 'שמש', 'length', 3)
       or pl -> 1 -> 'snapshot' <> jsonb_build_object('clue', 'רמז שני', 'answer', 'דג', 'length', 2) then
      raise exception 'snapshots are %, %', pl -> 0 -> 'snapshot', pl -> 1 -> 'snapshot'; end if;
    if pl -> 0 ->> 'clueId' <> current_setting('test.c1') or pl -> 1 ->> 'clueId' <> current_setting('test.c2') then
      raise exception 'clueId not kept: %, %', pl -> 0 ->> 'clueId', pl -> 1 ->> 'clueId'; end if;
    if (pl -> 0) ? 'clue' or (pl -> 0) ? 'answer' or (pl -> 1) ? 'clue' or (pl -> 1) ? 'answer' then
      raise exception 'inline clue/answer left on a published placement'; end if;
  end $$;
  -- DO (snapshots from the bank, length = path length, clueId kept, p1/p2)

  -- B7 AC1: one bank clue and one inline clue fails as a whole; nothing is frozen
  do $$ begin
    perform publish_board(current_setting('test.b_mix'));
    raise exception 'UNEXPECTED SUCCESS: mixed board published';
  exception when raise_exception then
    if sqlerrm <> 'every clue must come from your clue bank' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (every clue must come from your clue bank)

  -- the pending shape { clueCellPos, path } and an empty clueId fail the same way
  insert into boards (title, rows, cols, cells, placements) values
    ('b7-pending', 1, 3, '[[{"role":"open"},{"role":"open"},{"role":"open"}]]',
     '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2}]}]'),
    ('b7-emptyid', 1, 3, '[[{"role":"open"},{"role":"open"},{"role":"open"}]]',
     '[{"clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2}],"clueId":""}]');
  -- INSERT 0 2

  do $$ declare t text; begin
    foreach t in array array['b7-pending', 'b7-emptyid'] loop
      begin
        perform publish_board((select id from boards where title = t));
        raise exception 'UNEXPECTED SUCCESS: % published', t;
      exception when raise_exception then
        if sqlerrm <> 'every clue must come from your clue bank' then raise exception 'wrong error for %: %', t, sqlerrm; end if;
      end;
    end loop;
  end $$;
  -- DO (every clue must come from your clue bank, twice)

  -- AC4: B's clueId on A's board fails and the board stays a draft
  do $$ begin
    perform publish_board(current_setting('test.b_foreign'));
    raise exception 'UNEXPECTED SUCCESS: published with another author''s clueId';
  exception when raise_exception then
    if sqlerrm <> 'a clue was not found in your clue bank' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (a clue was not found in your clue bank)

  -- AC5: an unknown clueId fails with the same message and the board stays a draft
  do $$ begin
    perform publish_board(current_setting('test.b_missing'));
    raise exception 'UNEXPECTED SUCCESS: published with an unknown clueId';
  exception when raise_exception then
    if sqlerrm <> 'a clue was not found in your clue bank' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (a clue was not found in your clue bank)

  select count(*) from boards
   where id in (current_setting('test.b_foreign'), current_setting('test.b_missing')) and status = 'draft';
  -- 2 (both boards are still drafts)

  -- AC7: editing the bank text afterwards leaves the published snapshot alone
  update clue_bank set clue = 'טקסט חדש' where id = current_setting('test.c1');
  -- UPDATE 1

  do $$ declare pl jsonb; begin
    select placements into pl from boards where id = current_setting('test.b_bank');
    if pl -> 0 -> 'snapshot' ->> 'clue' <> 'רמז ראשון' then
      raise exception 'snapshot followed the bank edit: %', pl -> 0 -> 'snapshot' ->> 'clue'; end if;
  end $$;
  -- DO (snapshot.clue is still 'רמז ראשון')

  -- AC8: the 0003 checks still fail as before
  do $$ begin
    perform publish_board(current_setting('test.b_bank'));
    raise exception 'UNEXPECTED SUCCESS: published board published again';
  exception when raise_exception then
    if sqlerrm <> 'only a draft can be published' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (only a draft can be published)

  do $$ begin
    perform publish_board(current_setting('test.b_long'));
    raise exception 'UNEXPECTED SUCCESS: 201-character inline clue published';
  exception when raise_exception then
    if sqlerrm <> 'every clue must come from your clue bank' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (every clue must come from your clue bank; the 200-character limit is now enforced by 0005 on the bank)

  -- a published board stays locked for its owner (moved here from the 0003 block)
  do $$ declare n int; begin
    update boards set title = 'x' where id = current_setting('test.b_bank');
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: owner edited the published board (% row(s))', n; end if;
  end $$;
  -- DO (0 rows updated: the published row is locked)

  insert into boards (title, rows, cols, cells, placements)
    values ('b3-empty', 1, 1, '[[{"role":"open"}]]', '[]');
  -- INSERT 0 1

  do $$ begin
    perform publish_board((select id from boards where title = 'b3-empty'));
    raise exception 'UNEXPECTED SUCCESS: empty board published';
  exception when raise_exception then
    if sqlerrm <> 'a board needs at least one clue' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (a board needs at least one clue)

  reset role;
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- returns the claims json

  do $$ begin
    perform publish_board(current_setting('test.b_foreign'));
    raise exception 'UNEXPECTED SUCCESS: anon called publish_board';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for function publish_board)
  ---------------------------------------------------------------- refresh_snapshot (0009, story B10)
  -- Needs 0009. Reuses the published board test.b_bank from the block above: p1 -> c1
  -- (bank text was changed to 'טקסט חדש', snapshot still 'רמז ראשון'), p2 -> c2 (archived).
  -- Boards that cannot be reached through the API (published without clueId, answer
  -- mismatch) are set up as the table owner.
  reset role;
  insert into boards (title, rows, cols, cells, placements, owner_id, status, listed, published_at) values
    ('b10-legacy', 1, 3, '[[{"role":"open"},{"role":"open"},{"role":"open"}]]',
     '[{"id":"p1","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2}],"snapshot":{"clue":"old","answer":"אב","length":2}}]',
     '00000000-0000-0000-0000-0000000000a1', 'published', false, now()),
    ('b10-mismatch', 1, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
     ('[{"id":"p1","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],"clueId":"' || current_setting('test.c1') || '","snapshot":{"clue":"old","answer":"אאא","length":3}}]')::jsonb,
     '00000000-0000-0000-0000-0000000000a1', 'published', false, now());
  -- INSERT 0 2

  select set_config('test.b_legacy',   (select id from boards where title = 'b10-legacy'),   true),
         set_config('test.b_mismatch', (select id from boards where title = 'b10-mismatch'), true);
  -- one row with the two ids

  insert into solver_sessions (id, board_id, filled_cells)
    values ('00000000-0000-0000-0000-0000000010b1', current_setting('test.b_bank'), '{}');
  update solver_sessions set filled_cells = '{"0,1":"ש","0,2":"מ"}' where id = '00000000-0000-0000-0000-0000000010b1';
  -- UPDATE 1 (AC4: a session with letters on the board)

  create temp table b10_before on commit drop as
    select placements, (select filled_cells from solver_sessions where id = '00000000-0000-0000-0000-0000000010b1') as filled
      from boards where id = current_setting('test.b_bank');
  grant select on b10_before to authenticated, anon;

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  -- AC1: the owner refreshes p1; only snapshot.clue of p1 changes
  select refresh_snapshot(current_setting('test.b_bank'), 'p1');
  -- 1 row (void)

  do $$ declare before_pl jsonb; after_pl jsonb; begin
    select placements into before_pl from b10_before;
    select placements into after_pl from boards where id = current_setting('test.b_bank');
    if after_pl -> 0 -> 'snapshot' ->> 'clue' <> 'טקסט חדש' then
      raise exception 'snapshot.clue is %', after_pl -> 0 -> 'snapshot' ->> 'clue'; end if;
    if jsonb_set(after_pl, '{0,snapshot,clue}', before_pl -> 0 -> 'snapshot' -> 'clue') <> before_pl then
      raise exception 'something besides snapshot.clue changed: % vs %', before_pl, after_pl; end if;
  end $$;
  -- DO (only placements[0].snapshot.clue changed; p2, answer, length, path, clueId, ids intact)

  -- AC1: p2 (archived bank entry, text unchanged) refreshes as a no-op
  select refresh_snapshot(current_setting('test.b_bank'), 'p2');
  -- 1 row (void)

  -- AC4: the session is untouched
  do $$ begin
    if (select filled_cells from solver_sessions where id = '00000000-0000-0000-0000-0000000010b1') <> (select filled from b10_before) then
      raise exception 'session filled_cells changed'; end if;
  end $$;
  -- DO

  -- AC2: a draft board, a placement without clueId, an unknown placement
  do $$ begin
    perform refresh_snapshot((select id from boards where title = 'b3-empty'), 'p1');
    raise exception 'UNEXPECTED SUCCESS: refreshed a draft';
  exception when raise_exception then
    if sqlerrm <> 'only a published board can be refreshed' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (only a published board can be refreshed)

  do $$ begin
    perform refresh_snapshot(current_setting('test.b_legacy'), 'p1');
    raise exception 'UNEXPECTED SUCCESS: refreshed a placement without clueId';
  exception when raise_exception then
    if sqlerrm <> 'this clue has no bank entry to refresh from' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (this clue has no bank entry to refresh from)

  do $$ begin
    perform refresh_snapshot(current_setting('test.b_bank'), 'p99');
    raise exception 'UNEXPECTED SUCCESS: refreshed an unknown placement';
  exception when raise_exception then
    if sqlerrm <> 'placement not found' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (placement not found)

  -- AC3: a bank answer that differs from the snapshot's is refused
  do $$ begin
    perform refresh_snapshot(current_setting('test.b_mismatch'), 'p1');
    raise exception 'UNEXPECTED SUCCESS: refreshed despite an answer mismatch';
  exception when raise_exception then
    if sqlerrm not like 'the bank answer differs%' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (the bank answer differs from the board's answer; refresh refused)

  -- AC2: author B cannot refresh A's board
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  -- returns the claims json

  do $$ begin
    perform refresh_snapshot(current_setting('test.b_bank'), 'p1');
    raise exception 'UNEXPECTED SUCCESS: B refreshed A''s board';
  exception when insufficient_privilege then null; end $$;
  -- DO (board not found)

  -- AC2: anon cannot execute the function
  reset role;
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- returns the claims json

  do $$ begin
    perform refresh_snapshot(current_setting('test.b_bank'), 'p1');
    raise exception 'UNEXPECTED SUCCESS: anon called refresh_snapshot';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for function refresh_snapshot)

  ---------------------------------------------------------------- board_likes (0013, accounts story U3)
  -- Likes are private bookmarks. test.b_bank (published above) is a board A never likes, so a
  -- forbidden insert of it cannot be refused as a duplicate. The claims set above survive
  -- `reset role`, so owner_id is spelled out.
  reset role;
  insert into boards (id, title, rows, cols, cells, placements, status, owner_id) values
    ('like-pub',   'like-pub',   1, 1, '[[{"role":"open"}]]', '[]', 'published', null),
    ('like-draft', 'like-draft', 1, 1, '[[{"role":"open"}]]', '[]', 'draft',     '00000000-0000-0000-0000-0000000000a1'),
    ('like-gone',  'like-gone',  1, 1, '[[{"role":"open"}]]', '[]', 'removed',   '00000000-0000-0000-0000-0000000000a1');
  -- INSERT 0 3

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  insert into board_likes (board_id) values ('like-pub');
  -- INSERT 0 1

  do $$ declare n int; begin
    select count(*) into n from board_likes
     where board_id = 'like-pub' and user_id = '00000000-0000-0000-0000-0000000000a1';
    if n <> 1 then raise exception 'expected A''s like with user_id a1, found % row(s)', n; end if;
  end $$;
  -- DO (1 row, user_id filled from auth.uid())

  do $$ begin
    insert into board_likes (board_id) values ('like-pub');
    raise exception 'UNEXPECTED SUCCESS: duplicate like inserted';
  exception when unique_violation then null; end $$;
  -- DO (violates board_likes_pkey)

  -- A owns the draft and the removed board and can read them, so only the status check refuses.
  do $$ declare t text; n int; begin
    select count(*) into n from boards where id in ('like-draft', 'like-gone');
    if n <> 2 then raise exception 'A should read both own boards, found %', n; end if;
    foreach t in array array['like-draft', 'like-gone'] loop
      begin
        insert into board_likes (board_id) values (t);
        raise exception 'UNEXPECTED SUCCESS: A liked own unpublished board %', t;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end $$;
  -- DO (new row violates row-level security policy, twice)

  do $$ begin
    insert into board_likes (user_id, board_id)
      values ('00000000-0000-0000-0000-0000000000a1', current_setting('test.b_bank'));
    raise exception 'UNEXPECTED SUCCESS: A wrote user_id';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table board_likes: no insert grant on user_id)

  do $$ begin
    update board_likes set created_at = now();
    raise exception 'UNEXPECTED SUCCESS: A updated a like';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table board_likes)

  -- author B sees and deletes nothing of A's
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  -- returns the claims json

  do $$ declare n int; begin
    select count(*) into n from board_likes;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: B read % like(s)', n; end if;
  end $$;
  -- DO (0 rows)

  do $$ declare n int; begin
    delete from board_likes where board_id = 'like-pub';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: B deleted % like(s)', n; end if;
    -- no where clause: the delete policy alone has to hold, without help from the select policy
    delete from board_likes;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: B deleted % like(s) without a filter', n; end if;
  end $$;
  -- DO (0 rows deleted)

  insert into board_likes (board_id) values ('like-pub');
  -- INSERT 0 1

  do $$ declare n int; begin
    select count(*) into n from board_likes
     where board_id = 'like-pub' and user_id = '00000000-0000-0000-0000-0000000000b2';
    if n <> 1 then raise exception 'expected B''s own like, found % row(s)', n; end if;
  end $$;
  -- DO (1 row, B's own)

  -- an anonymous JWT with A's uid is not an author
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
  -- returns the claims json

  do $$ declare n int; begin
    select count(*) into n from board_likes;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: anonymous user read % like(s)', n; end if;
  end $$;
  -- DO (0 rows)

  do $$ declare n int; begin
    delete from board_likes;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: anonymous user deleted % like(s)', n; end if;
  end $$;
  -- DO (0 rows deleted)

  do $$ begin
    insert into board_likes (board_id) values (current_setting('test.b_bank'));
    raise exception 'UNEXPECTED SUCCESS: anonymous user liked a board';
  exception when insufficient_privilege then null; end $$;
  -- DO (new row violates row-level security policy)

  reset role;
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- returns the claims json

  do $$ begin
    perform count(*) from board_likes;
    raise exception 'UNEXPECTED SUCCESS: anon read likes';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table board_likes)

  do $$ begin
    insert into board_likes (board_id) values ('like-pub');
    raise exception 'UNEXPECTED SUCCESS: anon liked a board';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table board_likes)

  do $$ begin
    delete from board_likes;
    raise exception 'UNEXPECTED SUCCESS: anon deleted likes';
  exception when insufficient_privilege then null; end $$;
  -- DO (permission denied for table board_likes)

  reset role;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  do $$ declare n int; begin
    select count(*) into n from board_likes;
    if n <> 1 then raise exception 'expected A to see exactly 1 like, found %', n; end if;
  end $$;
  -- DO (A's like survived; B's like of the same board is not visible to A)

  -- A deletes its own like; with no where clause it still takes nothing of B's
  do $$ declare n int; begin
    delete from board_likes;
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'expected A to delete exactly its own like, deleted % row(s)', n; end if;
  end $$;
  -- DO (1 row deleted)

  reset role;
  do $$ declare n int; begin
    select count(*) into n from board_likes
     where board_id = 'like-pub' and user_id = '00000000-0000-0000-0000-0000000000b2';
    if n <> 1 then raise exception 'expected B''s like to survive A''s delete, found % row(s)', n; end if;
  end $$;
  -- DO (B's like of like-pub is still there)

  insert into board_likes (user_id, board_id) values ('00000000-0000-0000-0000-0000000000a1', 'like-pub');
  -- INSERT 0 1 (as the table owner: A's like is back for the user-delete check at the end)

  -- quota: bring B to 500 likes as the table owner (B already has like-pub)
  insert into boards (id, title, rows, cols, cells, placements, status, owner_id)
    select 'like-q-' || g, 'like-q', 1, 1, '[[{"role":"open"}]]'::jsonb, '[]'::jsonb, 'published', null
      from generate_series(1, 500) g;
  -- INSERT 0 500

  insert into board_likes (user_id, board_id)
    select '00000000-0000-0000-0000-0000000000b2'::uuid, 'like-q-' || g
      from generate_series(1, 499) g;
  -- INSERT 0 499

  do $$ declare n int; begin
    select count(*) into n from board_likes where user_id = '00000000-0000-0000-0000-0000000000b2';
    if n <> 500 then raise exception 'expected B to have 500 likes, found %', n; end if;
  end $$;
  -- DO (500)

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  -- returns the claims json

  do $$ begin
    insert into board_likes (board_id) values ('like-q-500');
    raise exception 'UNEXPECTED SUCCESS: like number 501 inserted';
  exception when program_limit_exceeded then null; end $$;
  -- DO (like limit reached (500))

  do $$ begin
    insert into board_likes (board_id) values ('like-pub');
    raise exception 'UNEXPECTED SUCCESS: duplicate like inserted at the limit';
  exception when unique_violation then null; end $$;
  -- DO (violates board_likes_pkey, not the limit)

  -- cascades, as the table owner. The user delete is last: earlier blocks use B.
  reset role;
  do $$ declare n int; begin
    select count(*) into n from board_likes where board_id = 'like-q-1';
    if n <> 1 then raise exception 'expected B''s like of like-q-1 before the delete, found %', n; end if;
    delete from boards where id = 'like-q-1';
    select count(*) into n from board_likes where board_id = 'like-q-1';
    if n <> 0 then raise exception 'like of a deleted board is still there'; end if;
    select count(*) into n from board_likes where user_id = '00000000-0000-0000-0000-0000000000b2';
    if n <> 499 then raise exception 'expected 499 likes left for B, found %', n; end if;
  end $$;
  -- DO (deleting a board removes its likes only)

  do $$ declare n int; begin
    delete from auth.users where id = '00000000-0000-0000-0000-0000000000b2';
    select count(*) into n from board_likes where user_id = '00000000-0000-0000-0000-0000000000b2';
    if n <> 0 then raise exception 'deleted user still has % like(s)', n; end if;
    select count(*) into n from board_likes where user_id = '00000000-0000-0000-0000-0000000000a1';
    if n <> 1 then raise exception 'expected A''s like to remain, found %', n; end if;
  end $$;
  -- DO (deleting a user removes that user's likes only)

  ---------------------------------------------------------------- likes follow publication (0014)
  reset role;
  insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c3');
  -- INSERT 0 1
  insert into boards (id, title, rows, cols, cells, placements, status, owner_id) values
    ('like-down', 'like-down', 1, 1, '[[{"role":"open"}]]', '[]', 'published', null);
  insert into board_likes (user_id, board_id) values
    ('00000000-0000-0000-0000-0000000000a1', 'like-down'),
    ('00000000-0000-0000-0000-0000000000c3', 'like-down');
  -- INSERT 0 1, INSERT 0 2

  update boards set status = 'published', title = 'like-down 2' where id = 'like-down';
  do $$ declare n int; begin
    select count(*) into n from board_likes where board_id = 'like-down';
    if n <> 2 then raise exception 'likes of a board that stayed published: expected 2, found %', n; end if;
  end $$;
  -- DO (both likes kept)

  update boards set status = 'removed', listed = false where id = 'like-down';
  do $$ declare n int; begin
    select count(*) into n from board_likes where board_id = 'like-down';
    if n <> 0 then raise exception 'likes of a taken-down board: expected 0, found %', n; end if;
  end $$;
  -- DO (both likes deleted)

rollback;
