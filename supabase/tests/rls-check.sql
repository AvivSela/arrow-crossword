-- RLS check for 0002_boards_authoring.sql. Run AFTER 0002, by hand, in the
-- Supabase SQL editor. Everything happens in one transaction that ends in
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
-- publish_board is created by 0003: before it exists the anon call fails with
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
  -- Needs 0003. Author A freezes a draft with two inline-text placements.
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

  do $$ begin
    perform publish_board(current_setting('test.id_long'));
    raise exception 'UNEXPECTED SUCCESS: 201-character clue published';
  exception when raise_exception then
    if sqlerrm <> 'clues must be 1-200 characters with no control characters' then
      raise exception 'wrong error: %', sqlerrm;
    end if;
  end $$;
  -- DO (clues must be 1-200 characters with no control characters)

  select publish_board(current_setting('test.id_pub'));
  -- 1 row (void)

  select status, listed, published_at is not null as has_published_at
    from boards where id = current_setting('test.id_pub');
  -- status 'published', listed false, has_published_at true

  do $$ declare pl jsonb; begin
    select placements into pl from boards where id = current_setting('test.id_pub');
    if pl -> 0 ->> 'id' <> 'p1' or pl -> 1 ->> 'id' <> 'p2' then
      raise exception 'ids are %, %', pl -> 0 ->> 'id', pl -> 1 ->> 'id'; end if;
    if pl -> 0 -> 'snapshot' ->> 'clue' <> 'first clue' then
      raise exception 'clue not trimmed: [%]', pl -> 0 -> 'snapshot' ->> 'clue'; end if;
    if pl -> 0 -> 'snapshot' ->> 'answer' <> 'אבג' then
      raise exception 'answer whitespace not stripped: [%]', pl -> 0 -> 'snapshot' ->> 'answer'; end if;
    if (pl -> 0 -> 'snapshot' ->> 'length')::int <> 3 then
      raise exception 'length of p1 is %', pl -> 0 -> 'snapshot' ->> 'length'; end if;
    if pl -> 1 -> 'snapshot' ->> 'clue' <> 'second' or pl -> 1 -> 'snapshot' ->> 'answer' <> 'דה'
       or (pl -> 1 -> 'snapshot' ->> 'length')::int <> 2 then
      raise exception 'client-supplied snapshot was not ignored: %', pl -> 1 -> 'snapshot'; end if;
    if (pl -> 0) ? 'clue' or (pl -> 0) ? 'answer' then
      raise exception 'inline clue/answer left on the published placement'; end if;
  end $$;
  -- DO (p1, p2; snapshot.clue 'first clue'/'second', snapshot.answer 'אבג'/'דה', length 3/2; client snapshot ignored)

  do $$ declare n int; begin
    update boards set title = 'x' where id = current_setting('test.id_pub');
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: owner edited the published board (% row(s))', n; end if;
  end $$;
  -- DO (0 rows updated: the published row is locked)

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
      ('answer with space', 'ok',                       'א ב'),
      ('empty answer',      'ok',                       '')
    ) v(label, clue, answer) loop
      begin
        insert into clue_bank (clue, answer) values (c.clue, c.answer);
        raise exception 'UNEXPECTED SUCCESS: % accepted', c.label;
      exception when check_violation then null;
      end;
    end loop;
  end $$;
  -- DO (nine check violations)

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

  ---------------------------------------------------------------- publish_board with the bank (0006)
  -- Needs 0006 (and 0003, 0005). Covers B3 AC1 to AC8.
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

  -- AC1: inline only -> exactly what 0003 produced (no clueId key, trimmed clue, stripped answer)
  select publish_board(current_setting('test.b_inline'));
  -- 1 row (void)

  do $$ declare pl jsonb; begin
    select placements into pl from boards where id = current_setting('test.b_inline');
    if pl <> '[{"id":"p1","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}],
               "snapshot":{"clue":"inline one","answer":"שמש","length":3}}]'::jsonb then
      raise exception 'inline-only result differs from 0003: %', pl; end if;
  end $$;
  -- DO (identical to the 0003 output)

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

  -- AC3: one bank clue and one inline clue on the same board
  select publish_board(current_setting('test.b_mix'));
  -- 1 row (void)

  do $$ declare pl jsonb; begin
    select placements into pl from boards where id = current_setting('test.b_mix');
    if pl -> 0 -> 'snapshot' <> jsonb_build_object('clue', 'רמז ראשון', 'answer', 'שמש', 'length', 3)
       or pl -> 0 ->> 'clueId' <> current_setting('test.c1') then
      raise exception 'bank placement wrong: %', pl -> 0; end if;
    if pl -> 1 -> 'snapshot' <> jsonb_build_object('clue', 'inline two', 'answer', 'דה', 'length', 2)
       or (pl -> 1) ? 'clueId' then
      raise exception 'inline placement wrong: %', pl -> 1; end if;
  end $$;
  -- DO (p1 from the bank with clueId, p2 frozen inline without one)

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
    if sqlerrm <> 'clues must be 1-200 characters with no control characters' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (clues must be 1-200 characters with no control characters)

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
rollback;
