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
-- The admin block needs 0015; the description block needs 0016; the session blocks need 0017 and 0018;
-- the clue quota block needs 0019; the picture block needs 0020, 0021 and 0024; the search_path block needs 0022;
-- the session write limit blocks (letter and key limits) need 0023; the unlist-on-change checks need 0025; the board structure block needs 0026;
-- the rate limit block needs 0027; the reveal block needs 0036;
-- the stale unlist and take down, per-user lock and picture rules need 0030; the picture limit needs 0031; picture management needs 0032;
-- the picture file checks need 0037; removed clues need 0038.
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

  do $$ begin
    insert into boards (title, rows, cols, cells, placements)
      values ('bad' || chr(1) || 'title', 1, 1, '[]', '[]');
    raise exception 'UNEXPECTED SUCCESS: control character in a title accepted';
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
  -- DO (violates clue_bank_owner_pair_key)

  do $$ declare first_id text; again_id text; n int; begin
    select id into first_id from clue_bank where answer = 'תפוח';
    insert into clue_bank (clue, answer) values ('  פרי אדום ', 'תפוח')
      on conflict (owner_id, clue, answer, (coalesce(image, ''))) do update set archived_at = null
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
      on conflict (owner_id, clue, answer, (coalesce(image, ''))) do update set archived_at = null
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
  reset role;
  update boards set listed = true, reviewed_at = now() where id = current_setting('test.b_bank');
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json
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

  -- 0025: the changed clue sent the board back to the queue and off the list
  reset role;
  do $$ declare b boards%rowtype; begin
    select * into b from boards where id = current_setting('test.b_bank');
    if b.reviewed_at is not null or b.listed then
      raise exception 'changed clue left the board reviewed or listed'; end if;
  end $$;
  -- DO (queued, unlisted)
  update boards set listed = true, reviewed_at = now() where id = current_setting('test.b_bank');
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  -- AC1: p2 (archived bank entry, text unchanged) refreshes as a no-op
  select refresh_snapshot(current_setting('test.b_bank'), 'p2');
  -- 1 row (void)

  reset role;
  do $$ declare b boards%rowtype; begin
    select * into b from boards where id = current_setting('test.b_bank');
    if b.reviewed_at is null or not b.listed then
      raise exception 'an unchanged clue requeued or unlisted the board'; end if;
  end $$;
  -- DO (still reviewed and listed)
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  -- AC4: the session is untouched
  do $$ begin
    if (select filled_cells from get_session('00000000-0000-0000-0000-0000000010b1')) <> (select filled from b10_before) then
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

  ---------------------------------------------------------------- admin moderation (0015, admin story M1)
  -- Needs 0015. d4 is a moderator, e5 an ordinary author. now() is fixed inside a
  -- transaction, so the boards are inserted with a past updated_at: any later update
  -- moves it, which is what the stale check looks at.
  reset role;
  insert into auth.users (id) values
    ('00000000-0000-0000-0000-0000000000d4'), ('00000000-0000-0000-0000-0000000000e5');
  -- INSERT 0 2
  insert into admins (user_id, note) values ('00000000-0000-0000-0000-0000000000d4', 'rls-check');
  -- INSERT 0 1

  insert into clue_bank (id, owner_id, clue, answer)
    values ('adm-clue', '00000000-0000-0000-0000-0000000000e5', 'new text', 'אב');
  -- INSERT 0 1
  insert into boards (id, title, rows, cols, cells, placements, status, listed, owner_id, published_at, updated_at, reviewed_at)
  select v.id, v.id, 1, 3, '[[{"role":"open"},{"role":"open"},{"role":"open"}]]'::jsonb,
         '[{"id":"p1","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2}],"clueId":"adm-clue","snapshot":{"clue":"old text","answer":"אב","length":2}}]'::jsonb,
         v.status, v.listed, '00000000-0000-0000-0000-0000000000e5', now() - interval '2 days',
         now() - interval '1 day', v.reviewed_at
    from (values
      ('adm-list',    'published', false, null::timestamptz),
      ('adm-unlist',  'published', true,  null),
      ('adm-remove',  'published', true,  null),
      ('adm-removed', 'removed',   false, now()),
      ('adm-refresh', 'published', true,  now()),
      ('adm-draft',   'draft',     false, null)
    ) v(id, status, listed, reviewed_at);
  -- INSERT 0 6
  select set_config('test.seen', (now() - interval '1 day')::text, true);
  -- one row: the updated_at a moderator saw

  -- everyone but a moderator is refused, and nobody reaches the tables directly
  set local role authenticated;
  do $$ declare claims text; stmt text; begin
    foreach claims in array array[
      '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}',
      '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}'
    ] loop
      perform set_config('request.jwt.claims', claims, true);
      if is_admin() then raise exception 'is_admin() true for %', claims; end if;
      foreach stmt in array array[
        'select * from admin_boards()',
        'select admin_moderate(''adm-list'', ''list'', current_setting(''test.seen'')::timestamptz)'
      ] loop
        begin
          execute stmt;
          raise exception 'UNEXPECTED SUCCESS: % ran %', claims, stmt;
        exception when insufficient_privilege then null;
        end;
      end loop;
    end loop;
  end $$;
  -- DO (a non-moderator and an anonymous JWT with the moderator's uid: refused by both functions)

  do $$ declare claims text; stmt text; begin
    foreach claims in array array[
      '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}',
      '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}'
    ] loop
      perform set_config('request.jwt.claims', claims, true);
      foreach stmt in array array[
        'select * from admins',
        'insert into admins (user_id) values (''00000000-0000-0000-0000-0000000000e5'')',
        'delete from admins',
        'select * from moderation_log',
        'insert into moderation_log (board_id, board_title, action) values (''x'', ''x'', ''list'')',
        'update moderation_log set action = ''list''',
        'delete from moderation_log',
        'update boards set reviewed_at = now() where id = ''adm-draft''',
        'insert into boards (title, rows, cols, cells, placements, reviewed_at) values (''x'', 1, 1, ''[]'', ''[]'', now())'
      ] loop
        begin
          execute stmt;
          raise exception 'UNEXPECTED SUCCESS: % ran %', claims, stmt;
        exception when insufficient_privilege then null;
        end;
      end loop;
    end loop;
  end $$;
  -- DO (author and moderator alike: no access to either table, no write of reviewed_at)

  reset role;
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- returns the claims json
  do $$ declare stmt text; begin
    foreach stmt in array array[
      'select is_admin()',
      'select * from admin_boards()',
      'select admin_moderate(''adm-list'', ''list'', now())',
      'select * from admins',
      'select * from moderation_log'
    ] loop
      begin
        execute stmt;
        raise exception 'UNEXPECTED SUCCESS: anon ran %', stmt;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end $$;
  -- DO (permission denied, five times)

  reset role;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
  -- returns the claims json

  do $$ declare n int; drafts int; begin
    if not is_admin() then raise exception 'moderator not recognised'; end if;
    select count(*) filter (where id like 'adm-%'), count(*) filter (where status = 'draft')
      into n, drafts from admin_boards();
    if n <> 5 or drafts <> 0 then raise exception 'expected 5 test boards and no draft, got % and %', n, drafts; end if;
    if (select owner_short from admin_boards() where id = 'adm-list') <> '00000000' then
      raise exception 'owner id is not shortened'; end if;
    if exists (
      with listed_rows as (
        select row_number() over () as pos, (status = 'published' and reviewed_at is null) as waiting, published_at
          from admin_boards()
      )
      select 1 from listed_rows a join listed_rows b on a.pos < b.pos
       where (b.waiting and not a.waiting) or (a.waiting and b.waiting and a.published_at > b.published_at)
    ) then raise exception 'the queue is not returned first, oldest first'; end if;
  end $$;
  -- DO (published and removed boards, never drafts; short owner id)

  -- refused: stale or missing updated_at, a removed board, a draft, an unknown action
  do $$ declare c record; begin
    for c in select * from (values
      ('adm-list',    'list',    now() - interval '3 days',                   'the board changed; reload'),
      ('adm-list',    'list',    null::timestamptz,                           'the board changed; reload'),
      ('adm-removed', 'list',    current_setting('test.seen')::timestamptz,   'only a published board can be moderated'),
      ('adm-removed', 'unlist',  now() - interval '3 days',                   'the board changed; reload'),
      ('adm-draft',   'list',    current_setting('test.seen')::timestamptz,   'board not found'),
      ('adm-list',    'restore', current_setting('test.seen')::timestamptz,   'unknown action'),
      ('adm-list',    null,      current_setting('test.seen')::timestamptz,   'unknown action')
    ) v(id, action, seen, message) loop
      begin
        perform admin_moderate(c.id, c.action, c.seen);
        raise exception using errcode = 'XX000', message = format('UNEXPECTED SUCCESS: %s %s', c.action, c.id);
      exception when raise_exception then
        if sqlerrm <> c.message then raise exception 'wrong error for % %: %', c.action, c.id, sqlerrm; end if;
      end;
    end loop;
  end $$;
  -- DO (seven refusals with their messages)

  select admin_moderate('adm-list',   'list',   current_setting('test.seen')::timestamptz),
         admin_moderate('adm-unlist', 'unlist', current_setting('test.seen')::timestamptz),
         admin_moderate('adm-remove', 'remove', current_setting('test.seen')::timestamptz);
  -- 1 row (void)

  -- a second decision from the same stale page is refused
  do $$ begin
    perform admin_moderate('adm-unlist', 'list', current_setting('test.seen')::timestamptz);
    raise exception using errcode = 'XX000', message = 'UNEXPECTED SUCCESS: stale decision applied';
  exception when raise_exception then
    if sqlerrm <> 'the board changed; reload' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (the board changed; reload)

  reset role;
  do $$ declare got text; n int; begin
    select string_agg(format('%s:%s:%s:%s', id, status, listed, reviewed_at is not null), ' ' order by id) into got
      from boards where id in ('adm-list', 'adm-unlist', 'adm-remove');
    if got <> 'adm-list:published:t:t adm-remove:removed:f:t adm-unlist:published:f:t' then
      raise exception 'boards after the actions: %', got; end if;
    select count(*) into n from moderation_log
     where board_id like 'adm-%' and board_title = board_id and admin_id = '00000000-0000-0000-0000-0000000000d4';
    if n <> 3 then raise exception 'expected 3 log rows (none for refusals), found %', n; end if;
    select string_agg(board_id || ':' || action, ' ' order by board_id) into got
      from moderation_log where board_id like 'adm-%';
    if got <> 'adm-list:list adm-remove:remove adm-unlist:unlist' then raise exception 'log: %', got; end if;
  end $$;
  -- DO (each action applied and logged once)

  -- refresh_snapshot sends a reviewed board back to the queue and unlists it (0025)
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
  -- returns the claims json
  select refresh_snapshot('adm-refresh', 'p1');
  -- 1 row (void)

  reset role;
  do $$ declare b boards%rowtype; begin
    select * into b from boards where id = 'adm-refresh';
    if b.reviewed_at is not null then raise exception 'refreshed board still reviewed'; end if;
    if b.listed then raise exception 'refreshed board is still listed'; end if;
  end $$;
  -- DO (reviewed_at null, unlisted)

  -- and a moderator who loaded it before the refresh cannot decide
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
  -- returns the claims json
  do $$ begin
    perform admin_moderate('adm-refresh', 'list', current_setting('test.seen')::timestamptz);
    raise exception using errcode = 'XX000', message = 'UNEXPECTED SUCCESS: decided on a refreshed board';
  exception when raise_exception then
    if sqlerrm <> 'the board changed; reload' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- DO (the board changed; reload)

  -- unlist does not need the current version (0030), and leaves the unseen board in the queue
  select admin_moderate('adm-refresh', 'unlist', current_setting('test.seen')::timestamptz);
  reset role;
  do $$ begin
    if (select reviewed_at from boards where id = 'adm-refresh') is not null then
      raise exception 'a stale unlist marked the board as reviewed'; end if;
  end $$;
  -- DO (still waiting)
  set local role authenticated;

  -- a refresh that changes nothing does not requeue
  select admin_moderate('adm-refresh', 'list', (select updated_at from admin_boards() where id = 'adm-refresh'));
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
  select refresh_snapshot('adm-refresh', 'p1');
  reset role;
  do $$ begin
    if (select reviewed_at from boards where id = 'adm-refresh') is null then
      raise exception 'an unchanged refresh requeued the board'; end if;
  end $$;
  -- DO (still reviewed)

  -- neither does take down, which also marks the board reviewed
  update boards set reviewed_at = null where id = 'adm-refresh';
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
  select admin_moderate('adm-refresh', 'remove', current_setting('test.seen')::timestamptz);
  reset role;
  do $$ declare b boards%rowtype; begin
    select * into b from boards where id = 'adm-refresh';
    if b.status <> 'removed' or b.listed or b.reviewed_at is null then
      raise exception 'a stale take down did not apply: % % %', b.status, b.listed, b.reviewed_at; end if;
  end $$;
  -- DO (removed)

  -- deleting a moderator removes the admins row and keeps the log
  do $$ declare n int; begin
    delete from auth.users where id = '00000000-0000-0000-0000-0000000000d4';
    select count(*) into n from admins where user_id = '00000000-0000-0000-0000-0000000000d4';
    if n <> 0 then raise exception 'deleted user is still a moderator'; end if;
    select count(*) into n from moderation_log where board_id like 'adm-%' and admin_id is null;
    if n <> 6 then raise exception 'expected 6 kept log rows, found %', n; end if;
  end $$;
  -- DO (admins row gone, 6 log rows with null admin_id)

  ---------------------------------------------------------------- description and set_board_text (0016)
  -- Needs 0016. f6 owns the boards, a7 is another author.
  reset role;
  insert into auth.users (id) values
    ('00000000-0000-0000-0000-0000000000f6'), ('00000000-0000-0000-0000-0000000000a7');
  -- INSERT 0 2
  insert into boards (id, title, rows, cols, cells, placements, status, listed, owner_id, reviewed_at)
  select v.id, v.id, 1, 1, '[[{"role":"open"}]]'::jsonb, '[]'::jsonb, v.status, true,
         '00000000-0000-0000-0000-0000000000f6', now()
    from (values ('desc-pub', 'published'), ('desc-draft', 'draft'), ('desc-removed', 'removed')) v(id, status);
  -- INSERT 0 3

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f6","role":"authenticated"}', true);
  -- returns the claims json

  insert into boards (title, description, rows, cols, cells, placements)
    values ('desc-new', 'about it', 1, 1, '[[{"role":"open"}]]', '[]');
  update boards set description = 'draft text' where id = 'desc-draft';
  -- INSERT 0 1, UPDATE 1 (a draft's description is writable)

  do $$ begin
    update boards set description = repeat('a', 301) where id = 'desc-draft';
    raise exception 'UNEXPECTED SUCCESS: 301-character description accepted';
  exception when check_violation then null; end $$;
  do $$ begin
    update boards set description = 'two' || chr(10) || 'lines' where id = 'desc-draft';
    raise exception 'UNEXPECTED SUCCESS: newline in description accepted';
  exception when check_violation then null; end $$;
  do $$ begin
    perform set_board_text('desc-pub', 'desc-pub', 'bad' || chr(8238));
    raise exception 'UNEXPECTED SUCCESS: bidi-override description accepted';
  exception when check_violation then null; end $$;
  -- DO, three times (violates boards_description_check)

  -- a published board takes no direct update, and set_board_text refuses these
  do $$ declare n int; begin
    update boards set description = 'direct' where id = 'desc-pub';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: direct update of a published board'; end if;
  end $$;
  do $$ declare c record; begin
    for c in select * from (values
      ('desc-draft',   'x',  'only a published board can be edited this way'),
      ('desc-removed', 'x',  'only a published board can be edited this way'),
      ('desc-pub',     '  ', 'a board needs a title')
    ) v(id, title, message) loop
      begin
        perform set_board_text(c.id, c.title, '');
        raise exception using errcode = 'XX000', message = 'UNEXPECTED SUCCESS: set_board_text ' || c.id;
      exception when raise_exception then
        if sqlerrm <> c.message then raise exception 'wrong error for %: %', c.id, sqlerrm; end if;
      end;
    end loop;
  end $$;
  -- DO, DO (UPDATE 0; three refusals with their messages)

  -- unchanged text does not requeue or unlist
  select set_board_text('desc-pub', ' desc-pub ', '');
  reset role;
  do $$ begin
    if (select reviewed_at from boards where id = 'desc-pub') is null then
      raise exception 'unchanged text requeued the board'; end if;
    if not (select listed from boards where id = 'desc-pub') then
      raise exception 'unchanged text unlisted the board'; end if;
  end $$;
  -- DO (still reviewed and listed)

  set local role authenticated;
  select set_board_text('desc-pub', ' New title ', ' New description ');
  reset role;
  do $$ declare b boards%rowtype; begin
    select * into b from boards where id = 'desc-pub';
    if b.title <> 'New title' or b.description <> 'New description' then
      raise exception 'text not saved trimmed: [%] [%]', b.title, b.description; end if;
    if b.reviewed_at is not null then raise exception 'changed board still reviewed'; end if;
    if b.listed then raise exception 'changed board is still listed'; end if;
  end $$;
  -- DO (saved, back in the queue, unlisted (0025))

  -- another author, an anonymous JWT with the owner's uid, and anon are refused
  set local role authenticated;
  do $$ declare claims text; begin
    foreach claims in array array[
      '{"sub":"00000000-0000-0000-0000-0000000000a7","role":"authenticated"}',
      '{"sub":"00000000-0000-0000-0000-0000000000f6","role":"authenticated","is_anonymous":true}'
    ] loop
      perform set_config('request.jwt.claims', claims, true);
      begin
        perform set_board_text('desc-pub', 'x', 'x');
        raise exception 'UNEXPECTED SUCCESS: % ran set_board_text', claims;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end $$;
  reset role;
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  do $$ begin
    perform set_board_text('desc-pub', 'x', 'x');
    raise exception 'UNEXPECTED SUCCESS: anon called set_board_text';
  exception when insufficient_privilege then null; end $$;
  -- DO, DO (permission denied)

  ---------------------------------------------------------------- sessions are read by id only (0017, 0018)
  reset role;
  insert into boards (id, title, status, rows, cols, cells, placements) values
    ('ses-pub',   'ses pub',   'published', 1, 5, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]', '[]'),
    ('ses-draft', 'ses draft', 'draft',     1, 1, '[[{"role":"open"}]]', '[]');
  -- INSERT 0 2

  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  insert into solver_sessions (id, board_id, filled_cells) values
    ('00000000-0000-0000-0000-000000005e51', 'ses-pub', '{}'),
    ('00000000-0000-0000-0000-000000005e52', 'ses-pub', '{}');
  -- INSERT 0 2

  -- no listing, reading, changing or deleting, as anon or signed in
  do $$ declare r text; stmt text; begin
    foreach r in array array['anon', 'authenticated'] loop
      execute format('set local role %I', r);
      foreach stmt in array array[
        'select count(*) from solver_sessions',
        'update solver_sessions set completed_at = now()',
        'delete from solver_sessions'
      ] loop
        begin
          execute stmt;
          raise exception 'UNEXPECTED SUCCESS: % ran %', r, stmt;
        exception when insufficient_privilege then null;
        end;
      end loop;
    end loop;
  end $$;
  -- DO (permission denied)

  set local role anon;
  do $$ declare n int; begin
    select count(*) into n from get_session('00000000-0000-0000-0000-000000005e51');
    if n <> 1 then raise exception 'get_session returned % rows for a known id', n; end if;
    select count(*) into n from get_session('00000000-0000-0000-0000-00000000dead');
    if n <> 0 then raise exception 'get_session returned % rows for an unknown id', n; end if;
    select count(*) into n from get_session(null);
    if n <> 0 then raise exception 'get_session(null) returned % rows', n; end if;
  end $$;
  -- DO (exactly the asked session)

  -- a new session must be empty and on a published board
  do $$ declare stmt text; begin
    foreach stmt in array array[
      $q$insert into solver_sessions (board_id, filled_cells) values ('ses-pub', '{"0,0":"a"}')$q$,
      $q$insert into solver_sessions (board_id, pencil_cells) values ('ses-pub', '{"0,0":"a"}')$q$,
      $q$insert into solver_sessions (board_id, checked_cells) values ('ses-pub', '{"0,0":true}')$q$,
      $q$insert into solver_sessions (board_id, created_at) values ('ses-pub', '2000-01-01')$q$,
      $q$insert into solver_sessions (board_id, revision) values ('ses-pub', 1000)$q$,
      $q$insert into solver_sessions (board_id) values ('ses-draft')$q$,
      $q$insert into solver_sessions (board_id) values ('ses-missing')$q$,
      $q$insert into solver_sessions (board_id) values (null)$q$
    ] loop
      begin
        execute stmt;
        raise exception 'UNEXPECTED SUCCESS: %', stmt;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end $$;
  -- DO (permission denied for the column, or the row violates the policy)

  select set_cell('00000000-0000-0000-0000-000000005e51', '0,0', 'א');
  do $$ declare s solver_sessions%rowtype; begin
    select * into s from get_session('00000000-0000-0000-0000-000000005e51');
    if s.filled_cells ->> '0,0' is distinct from 'א' then raise exception 'letter not written: %', s.filled_cells; end if;
    if s.revision <> 1 then raise exception 'revision is % after one write', s.revision; end if;
  end $$;
  -- DO (written, revision 1)

  -- the change was broadcast on the session's public channel
  reset role;
  do $$ declare n int; begin
    select count(*) into n from realtime.messages
     where topic = 'session-00000000-0000-0000-0000-000000005e51' and event = 'state' and not private
       and payload ->> 'revision' = '1' and payload -> 'filled_cells' ->> '0,0' = 'א';
    if n <> 1 then raise exception 'expected one state broadcast, found %', n; end if;
  end $$;
  -- DO (one message). If it finds 0, look for a warning from realtime.send above.

  -- a session cannot grow without limit
  do $$ begin
    update solver_sessions
       set pencil_cells = (select jsonb_object_agg(i || ',0', 'a') from generate_series(1, 3000) i)
     where id = '00000000-0000-0000-0000-000000005e51';
    raise exception 'UNEXPECTED SUCCESS: oversized pencil_cells';
  exception when check_violation then null; end $$;
  -- DO (violates solver_sessions_size_check)

  ---------------------------------------------------------------- solver writes (0000)
  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);

  -- pencil on an empty cell, then a mark on it and on a second cell
  select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,0', 'ב');
  select set_checked_cells('00000000-0000-0000-0000-000000005e52', array['0,0', '0,1'], array['0,0', '0,1']);
  do $$ declare s solver_sessions%rowtype; begin
    select * into s from get_session('00000000-0000-0000-0000-000000005e52');
    if s.pencil_cells <> '{"0,0":"ב"}' then raise exception 'pencil not written: %', s.pencil_cells; end if;
    if s.checked_cells <> '{"0,0":true,"0,1":true}' then raise exception 'marks not written: %', s.checked_cells; end if;
  end $$;
  -- DO

  -- a pen letter drops the pencil letter and the mark of its cell only; pencil is then ignored there
  select set_cell('00000000-0000-0000-0000-000000005e52', '0,0', 'א');
  select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,0', 'ג');
  do $$ declare s solver_sessions%rowtype; begin
    select * into s from get_session('00000000-0000-0000-0000-000000005e52');
    if s.filled_cells <> '{"0,0":"א"}' then raise exception 'pen not written: %', s.filled_cells; end if;
    if s.pencil_cells <> '{}' then raise exception 'pencil kept or written over pen: %', s.pencil_cells; end if;
    if s.checked_cells <> '{"0,1":true}' then raise exception 'marks are %', s.checked_cells; end if;
  end $$;
  -- DO

  -- a check clears the marks in its scope and keeps the others; an empty letter clears pencil
  select set_checked_cells('00000000-0000-0000-0000-000000005e52', array['0,2'], array['0,2']);
  select set_checked_cells('00000000-0000-0000-0000-000000005e52', array[]::text[], array['0,1']);
  select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,3', 'ד');
  select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,3', '');
  do $$ declare s solver_sessions%rowtype; begin
    select * into s from get_session('00000000-0000-0000-0000-000000005e52');
    if s.checked_cells <> '{"0,2":true}' then raise exception 'marks are %', s.checked_cells; end if;
    if s.pencil_cells <> '{}' then raise exception 'pencil not cleared: %', s.pencil_cells; end if;
  end $$;
  -- DO

  do $$ declare stmt text; begin
    foreach stmt in array array[
      $q$select set_pencil_cell('00000000-0000-0000-0000-000000005e52', 'x', 'א')$q$,
      $q$select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,3', 'אב')$q$,
      $q$select set_checked_cells('00000000-0000-0000-0000-000000005e52', array['x'], array[]::text[])$q$,
      $q$select set_checked_cells('00000000-0000-0000-0000-000000005e52', array[]::text[], array['x'])$q$
    ] loop
      begin
        execute stmt;
        raise exception using errcode = 'XX000', message = 'UNEXPECTED SUCCESS: ' || stmt;
      exception when raise_exception then null;
      end;
    end loop;
  end $$;
  -- DO (invalid cell key / letter must be a single character)

  -- 0023: Hebrew letters only, keys inside the board, bounded arrays
  do $$ declare stmt text; begin
    foreach stmt in array array[
      $q$select set_cell('00000000-0000-0000-0000-000000005e52', '0,1', 'a')$q$,
      $q$select set_cell('00000000-0000-0000-0000-000000005e52', '0,1', '1')$q$,
      $q$select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,1', 'a')$q$,
      $q$select set_cell('00000000-0000-0000-0000-000000005e52', '1,0', 'א')$q$,
      $q$select set_cell('00000000-0000-0000-0000-000000005e52', '0,5', 'א')$q$,
      $q$select set_cell('00000000-0000-0000-0000-000000005e52', '999,999', 'א')$q$,
      $q$select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,5', 'א')$q$,
      $q$select set_checked_cells('00000000-0000-0000-0000-000000005e52', array['0,0', null], array['0,0'])$q$,
      $q$select set_checked_cells('00000000-0000-0000-0000-000000005e52', array[]::text[], array[null]::text[])$q$,
      $q$select set_checked_cells('00000000-0000-0000-0000-000000005e52', array['5,5'], array[]::text[])$q$,
      $q$select set_checked_cells('00000000-0000-0000-0000-000000005e52', array[]::text[],
           (select array_agg('0,0'::text) from generate_series(1, 442)))$q$
    ] loop
      begin
        execute stmt;
        raise exception using errcode = 'XX000', message = 'UNEXPECTED SUCCESS: ' || stmt;
      exception when raise_exception then null;
      end;
    end loop;
  end $$;
  -- DO (rejected)

  -- mark_completed stamps once; every later write is ignored (revision counts the updates)
  select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,3', 'ד');
  select mark_completed('00000000-0000-0000-0000-000000005e52');
  select set_config('test.completed',
    (select to_jsonb(s)::text from get_session('00000000-0000-0000-0000-000000005e52') s), true);
  do $$ begin
    if current_setting('test.completed')::jsonb ->> 'completed_at' is null then
      raise exception 'mark_completed did not stamp'; end if;
  end $$;
  -- DO

  select mark_completed('00000000-0000-0000-0000-000000005e52');
  select set_cell('00000000-0000-0000-0000-000000005e52', '0,0', '');
  select set_pencil_cell('00000000-0000-0000-0000-000000005e52', '0,4', 'ה');
  select set_checked_cells('00000000-0000-0000-0000-000000005e52', array['0,0'], array['0,0', '0,2']);
  do $$ begin
    if (select to_jsonb(s) from get_session('00000000-0000-0000-0000-000000005e52') s)
       <> current_setting('test.completed')::jsonb then
      raise exception 'a completed session was changed'; end if;
  end $$;
  -- DO (nothing changed, revision included)

  -- 0036: a revealed letter is recorded, and set_cell refuses to change it
  reset role;
  insert into solver_sessions (id, board_id) values ('00000000-0000-0000-0000-000000005e53', 'ses-pub');
  set local role anon;
  select set_pencil_cell('00000000-0000-0000-0000-000000005e53', '0,0', 'ב');
  select reveal_cell('00000000-0000-0000-0000-000000005e53', '0,0', 'א');
  select set_cell('00000000-0000-0000-0000-000000005e53', '0,0', 'א'); -- the same letter is no change
  do $$ declare l text; begin
    foreach l in array array['ג', ''] loop
      begin
        perform set_cell('00000000-0000-0000-0000-000000005e53', '0,0', l);
        raise exception 'UNEXPECTED SUCCESS: set_cell changed a revealed letter';
      exception when sqlstate 'PT409' then null;
      end;
    end loop;
  end $$;
  do $$ declare s solver_sessions%rowtype; begin
    select * into s from get_session('00000000-0000-0000-0000-000000005e53');
    if s.filled_cells <> '{"0,0":"א"}' or s.pencil_cells <> '{}' or s.revealed_cells <> '{"0,0":true}' then
      raise exception 'reveal: % % %', s.filled_cells, s.pencil_cells, s.revealed_cells;
    end if;
    if s.revision <> 3 then raise exception 'revision is % after three writes', s.revision; end if;
  end $$;
  do $$ declare stmt text; begin
    foreach stmt in array array[
      $q$select reveal_cell('00000000-0000-0000-0000-000000005e53', '0,1', '')$q$,
      $q$select reveal_cell('00000000-0000-0000-0000-000000005e53', '0,1', 'a')$q$,
      $q$select reveal_cell('00000000-0000-0000-0000-000000005e53', '0,5', 'א')$q$
    ] loop
      begin
        execute stmt;
        raise exception using errcode = 'XX000', message = 'UNEXPECTED SUCCESS: ' || stmt;
      exception when raise_exception then null;
      end;
    end loop;
  end $$;
  -- a completed session takes no reveal
  select reveal_cell('00000000-0000-0000-0000-000000005e52', '0,4', 'א');
  do $$ begin
    if (select to_jsonb(s) from get_session('00000000-0000-0000-0000-000000005e52') s)
       <> current_setting('test.completed')::jsonb then
      raise exception 'a completed session was changed'; end if;
  end $$;
  -- DO (locked, rejected, ignored)

  ---------------------------------------------------------------- board quota (0002)
  -- 49 boards as the table owner, then the 50th and 51st as the author.
  reset role;
  insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c9');
  insert into boards (title, rows, cols, cells, placements, owner_id)
    select 'quota', 1, 1, '[[{"role":"open"}]]'::jsonb, '[]'::jsonb, '00000000-0000-0000-0000-0000000000c9'::uuid
      from generate_series(1, 49);
  -- INSERT 0 49

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c9","role":"authenticated"}', true);
  insert into boards (title, rows, cols, cells, placements) values ('quota', 1, 1, '[[{"role":"open"}]]', '[]');
  -- INSERT 0 1 (the 50th)

  do $$ begin
    insert into boards (title, rows, cols, cells, placements) values ('quota', 1, 1, '[[{"role":"open"}]]', '[]');
    raise exception 'UNEXPECTED SUCCESS: board number 51 inserted';
  exception when program_limit_exceeded then null; end $$;
  -- DO (board limit reached (50))

  -- board and like inserts take the per-user lock (0030). One transaction cannot run them in
  -- parallel, so this looks for the lock itself, with two users who have taken none yet.
  reset role;
  insert into auth.users (id) values
    ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
  insert into boards (id, title, rows, cols, cells, placements, status, owner_id)
    values ('lock-q', 'lock', 1, 1, '[[{"role":"open"}]]', '[]', 'published', '00000000-0000-0000-0000-0000000000f1');
  insert into board_likes (user_id, board_id) values ('00000000-0000-0000-0000-0000000000f2', 'lock-q');
  do $$ declare u text; begin
    foreach u in array array['00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2'] loop
      if not exists (select 1 from pg_locks
                      where locktype = 'advisory' and pid = pg_backend_pid()
                        and ((classid::bigint << 32) | objid::bigint) = hashtextextended(u, 0)) then
        raise exception 'no per-user lock for %', u;
      end if;
    end loop;
  end $$;
  -- DO (both locks held)

  ---------------------------------------------------------------- clue bank quota (0019)
  -- Seeded with the quota trigger off (it counts per row, so 10,000 seeded rows would be slow).
  reset role;
  alter table clue_bank disable trigger clue_bank_quota_insert;
  insert into clue_bank (owner_id, clue, answer)
    select '00000000-0000-0000-0000-0000000000c9'::uuid, 'quota ' || g, 'אב' from generate_series(1, 9999) g;
  -- INSERT 0 9999
  alter table clue_bank enable trigger clue_bank_quota_insert;

  set local role authenticated;
  do $$ begin
    insert into clue_bank (clue, answer) values ('quota two a', 'אב'), ('quota two b', 'אב');
    raise exception 'UNEXPECTED SUCCESS: one insert stepped over the clue limit';
  exception when program_limit_exceeded then null; end $$;
  -- DO (clue limit reached (10000); neither row is kept)

  insert into clue_bank (clue, answer) values ('quota last', 'אב');
  -- INSERT 0 1 (the 10,000th)

  -- archived clues still count
  update clue_bank set archived_at = now() where clue = 'quota 1';
  do $$ begin
    insert into clue_bank (clue, answer) values ('quota over', 'אב');
    raise exception 'UNEXPECTED SUCCESS: clue number 10001 inserted';
  exception when program_limit_exceeded then null; end $$;
  -- UPDATE 1, DO (clue limit reached (10000))

  -- a stored pair is not a new row: an upsert still un-archives it (sent untrimmed on purpose), and a
  -- plain insert reports the duplicate, not the limit
  update clue_bank set archived_at = now() where clue = 'quota 2';
  do $$ declare r clue_bank%rowtype; begin
    insert into clue_bank (clue, answer) values ('  quota 2 ', 'אב')
      on conflict (owner_id, clue, answer, (coalesce(image, ''))) do update set archived_at = null
      returning * into r;
    if r.clue <> 'quota 2' or r.archived_at is not null then
      raise exception 'upsert at the limit returned [%], archived %', r.clue, r.archived_at; end if;
  end $$;
  do $$ begin
    insert into clue_bank (clue, answer) values ('quota 2', 'אב');
    raise exception 'UNEXPECTED SUCCESS: duplicate pair inserted at the limit';
  exception when unique_violation then null; end $$;
  -- UPDATE 1, DO, DO (violates clue_bank_owner_pair_key)

  -- an author already over the limit can still edit and un-archive
  reset role;
  alter table clue_bank disable trigger clue_bank_quota_insert;
  insert into clue_bank (owner_id, clue, answer)
    values ('00000000-0000-0000-0000-0000000000c9', 'quota extra', 'אב');
  alter table clue_bank enable trigger clue_bank_quota_insert;

  set local role authenticated;
  do $$ declare n int; begin
    update clue_bank set clue = 'quota edited', archived_at = null where clue = 'quota 1';
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'over the limit, expected 1 row updated, got %', n; end if;
  end $$;
  -- DO

  ---------------------------------------------------------------- picture clues (0020)
  reset role;
  insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000d4');
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);

  insert into boards (title, rows, cols, cells, placements)
    values ('pic', 1, 1, '[[{"role":"open"}]]', '[]');
  -- INSERT 0 1

  reset role;
  do $$ begin
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'boards' and column_name = 'images') then
      raise exception 'boards.images still exists (0024)';
    end if;
  end $$;
  -- DO (needs 0024)
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);

  insert into storage.objects (bucket_id, name)
    values ('board-images', '00000000-0000-0000-0000-0000000000d4/00000000-0000-0000-0000-000000000001.webp');
  -- INSERT 0 1 (own folder)

  do $$ begin
    insert into storage.objects (bucket_id, name)
      values ('board-images', '00000000-0000-0000-0000-0000000000b2/00000000-0000-0000-0000-000000000002.webp');
    raise exception 'UNEXPECTED SUCCESS: upload into another author''s folder';
  exception when insufficient_privilege then null; end $$;
  -- DO

  do $$ declare n int; begin
    update storage.objects set name = name || 'x' where bucket_id = 'board-images';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: a stored picture was changed'; end if;
  end $$;
  -- DO (no update policy: 0 rows)

  reset role;
  do $$ begin
    if not exists (select 1 from storage.buckets
                    where id = 'board-images' and file_size_limit = 307200
                      and allowed_mime_types @> array['image/webp', 'image/jpeg']
                      and allowed_mime_types <@ array['image/webp', 'image/jpeg']) then
      raise exception 'board-images does not have the expected size and type limits';
    end if;
  end $$;
  do $$ declare found text; begin
    select string_agg(policyname || ' (' || cmd || ')', ', ') into found
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects' and cmd in ('UPDATE', 'DELETE', 'ALL')
       and policyname <> 'board_images_delete_admin';
    if found is not null then raise exception 'stored files can be changed or deleted: %', found; end if;
    if (select count(*) from pg_policies
         where schemaname = 'storage' and tablename = 'objects' and cmd = 'DELETE') <> 1 then
      raise exception 'expected exactly one delete policy (moderators, 0032)';
    end if;
  end $$;
  -- DO, DO (300 KB, WebP or JPEG; only moderators delete a file)
  set local role authenticated;

  -- picture definitions (0021)
  insert into clue_bank (clue, answer, image)
    values ('', 'אריה', '00000000-0000-0000-0000-0000000000d4/00000000-0000-0000-0000-000000000001.webp'),
           ('', 'אריה', '00000000-0000-0000-0000-0000000000d4/00000000-0000-0000-0000-000000000004.webp');
  -- INSERT 0 2 (two pictures may share an empty description and an answer)

  do $$ begin
    insert into clue_bank (clue, answer) values ('', 'אריה');
    raise exception 'UNEXPECTED SUCCESS: an empty text clue';
  exception when check_violation then null; end $$;
  do $$ begin
    insert into clue_bank (clue, answer, image) values ('', 'אריה', 'https://example.com/a.webp');
    raise exception 'UNEXPECTED SUCCESS: a URL as a picture';
  exception when check_violation then null; end $$;
  do $$ begin
    update clue_bank set image = null where image is not null;
    raise exception 'UNEXPECTED SUCCESS: a clue''s picture was changed';
  exception when insufficient_privilege then null; end $$;
  -- DO, DO, DO

  insert into boards (title, rows, cols, cells, placements)
    select 'pic-clue', 3, 3,
           '[[{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"}]]',
           jsonb_build_array(jsonb_build_object(
             'clueCellPos', '{"r":1,"c":1}'::jsonb, 'path', '[{"r":1,"c":2},{"r":2,"c":2},{"r":2,"c":1},{"r":2,"c":0}]'::jsonb, 'clueId', id))
      from clue_bank where image like '%000000000001.webp';
  -- INSERT 0 1 (a picture clue that does not say where its picture is)

  do $$ begin
    perform publish_board((select id from boards where title = 'pic-clue'));
    raise exception 'UNEXPECTED SUCCESS: published a picture clue with no place';
  exception when others then
    if sqlerrm <> 'a picture clue and its place on the board do not match' then raise; end if;
  end $$;
  -- DO

  update boards set placements = jsonb_set(placements, '{0,pictureAt}', '{"r":0,"c":0}') where title = 'pic-clue';
  do $$ declare p jsonb; begin
    perform publish_board((select id from boards where title = 'pic-clue'));
    select placements -> 0 into p from boards where title = 'pic-clue';
    if p -> 'pictureAt' is distinct from '{"r":0,"c":0}'::jsonb
       or p -> 'snapshot' ->> 'image' not like '%000000000001.webp'
       or p -> 'snapshot' ->> 'clue' <> '' then
      raise exception 'published picture clue is wrong: %', p;
    end if;
  end $$;
  -- UPDATE 1, DO

  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  do $$ begin
    insert into storage.objects (bucket_id, name)
      values ('board-images', '00000000-0000-0000-0000-0000000000d4/00000000-0000-0000-0000-000000000003.webp');
    raise exception 'UNEXPECTED SUCCESS: anon uploaded';
  exception when insufficient_privilege then null; end $$;
  -- DO

  ---------------------------------------------------------------- picture limit (0031)
  reset role;
  insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000e7');
  insert into storage.objects (bucket_id, name)
    select 'board-images', '00000000-0000-0000-0000-0000000000e7/00000000-0000-0000-0000-' || lpad(g::text, 12, '0') || '.webp'
      from generate_series(1, 199) g;
  -- INSERT 0 199

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e7","role":"authenticated"}', true);
  insert into storage.objects (bucket_id, name)
    values ('board-images', '00000000-0000-0000-0000-0000000000e7/00000000-0000-0000-0000-000000000200.webp');
  -- INSERT 0 1 (the 200th)

  do $$ begin
    insert into storage.objects (bucket_id, name)
      values ('board-images', '00000000-0000-0000-0000-0000000000e7/00000000-0000-0000-0000-000000000201.webp');
    raise exception 'UNEXPECTED SUCCESS: picture number 201 inserted';
  exception when insufficient_privilege then null; end $$;
  -- DO (refused by the 0020 policy)

  -- an insert that skips RLS, as Storage's own does, is counted too
  reset role;
  select set_config('request.jwt.claims', '', true);
  do $$ begin
    insert into storage.objects (bucket_id, name)
      values ('board-images', '00000000-0000-0000-0000-0000000000e7/00000000-0000-0000-0000-000000000201.webp');
    raise exception 'UNEXPECTED SUCCESS: picture number 201 inserted without RLS';
  exception when program_limit_exceeded then null; end $$;
  -- DO (picture limit reached (200))

  -- writing a stored file again at the limit is not a new file
  insert into storage.objects (bucket_id, name)
    values ('board-images', '00000000-0000-0000-0000-0000000000e7/00000000-0000-0000-0000-000000000001.webp')
    on conflict do nothing;
  -- INSERT 0 0

  -- inserts into one folder take turns: as for the board and like locks, this looks for the lock itself
  do $$ declare u text := '00000000-0000-0000-0000-0000000000e7'; begin
    if not exists (select 1 from pg_locks
                    where locktype = 'advisory' and pid = pg_backend_pid()
                      and ((classid::bigint << 32) | objid::bigint) = hashtextextended(u, 0)) then
      raise exception 'no per-folder lock for %', u;
    end if;
  end $$;
  -- DO

  ---------------------------------------------------------------- session write limits that must still pass (0023)
  reset role;
  insert into boards (id, title, status, rows, cols, cells, placements) values
    ('board-91', 'lim legacy', 'published', 1, 1, '[[{"role":"open"}]]', '[]'),
    ('lim-tv',   'lim tv',     'published', 1, 1, '[[{"role":"open"}]]',
     '[{"snapshot":{"clue":"x","answer":"TV","length":2}}]'),
    ('lim-441',  'lim 441',    'published', 21, 21,
     (select jsonb_agg((select jsonb_agg('{"role":"open"}'::jsonb) from generate_series(1, 21))) from generate_series(1, 21)),
     '[]');
  insert into solver_sessions (id, board_id) values
    ('00000000-0000-0000-0000-000000005e61', 'board-91'),
    ('00000000-0000-0000-0000-000000005e62', 'lim-tv'),
    ('00000000-0000-0000-0000-000000005e63', 'lim-441');
  -- INSERT 0 3, INSERT 0 3

  select set_cell('00000000-0000-0000-0000-000000005e61', '0,0', 'a');      -- legacy board: a Latin letter
  select set_cell('00000000-0000-0000-0000-000000005e62', '0,0', 'T');      -- a letter of the answer "TV"
  select set_cell('00000000-0000-0000-0000-000000005e51', '0,4', 'ך');      -- final letter, last column
  select set_pencil_cell('00000000-0000-0000-0000-000000005e51', '0,3', 'ת');
  select set_checked_cells('00000000-0000-0000-0000-000000005e63',          -- exactly 441 keys, the board's whole grid
    (select array_agg(r || ',' || c) from generate_series(0, 20) r, generate_series(0, 20) c),
    (select array_agg(r || ',' || c) from generate_series(0, 20) r, generate_series(0, 20) c));
  do $$ declare stmt text; begin
    if (select filled_cells ->> '0,0' from get_session('00000000-0000-0000-0000-000000005e61')) <> 'a'
       or (select filled_cells ->> '0,0' from get_session('00000000-0000-0000-0000-000000005e62')) <> 'T'
       or (select filled_cells ->> '0,4' from get_session('00000000-0000-0000-0000-000000005e51')) <> 'ך'
       or (select pencil_cells ->> '0,3' from get_session('00000000-0000-0000-0000-000000005e51')) <> 'ת' then
      raise exception 'an allowed letter was not written';
    end if;
    foreach stmt in array array[
      $q$select set_cell('00000000-0000-0000-0000-000000005e62', '0,0', 'X')$q$,   -- Latin, in no answer, not legacy
      $q$select set_cell('00000000-0000-0000-0000-000000005e63', '0,21', 'א')$q$,   -- one column past the grid
      $q$select set_cell('00000000-0000-0000-0000-000000005e63', '21,0', 'א')$q$
    ] loop
      begin
        execute stmt;
        raise exception using errcode = 'XX000', message = 'UNEXPECTED SUCCESS: ' || stmt;
      exception when raise_exception then null;
      end;
    end loop;
  end $$;
  -- DO (allowed letters written; the three others rejected)

  reset role;
  -- Every security definer function in public has pg_temp as the last search_path entry (0022).
  do $$ declare bad text; begin
    select string_agg(p.proname, ', ') into bad
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c
                        where c like 'search_path=%' and c like '%, pg_temp');
    if bad is not null then
      raise exception 'security definer without pg_temp last in search_path: %', bad;
    end if;
  end $$;
  -- solver_sessions_bump_revision is not security definer, but 0022 fixes it too.
  do $$ begin
    if not exists (select 1 from pg_proc p, unnest(p.proconfig) c
                    where p.oid = 'public.solver_sessions_bump_revision()'::regprocedure
                      and c like 'search_path=%' and c like '%, pg_temp') then
      raise exception 'solver_sessions_bump_revision has no pg_temp last in search_path';
    end if;
  end $$;
  -- DO
  -- DO


  ---------------------------------------------------------------- board structure (0026)
  -- Needs 0026. A owns the bank rows c1 ('שמש') and c2 ('דג') from above. Each board below has a
  -- geometry fault the editor would catch; publish_board must refuse it, and the board stays a draft.
  reset role;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  -- returns the claims json

  insert into boards (title, rows, cols, cells, placements)
    select t.title, t.rows, t.cols, coalesce(t.cells, grid.cells),
           ('[{"clueCellPos":' || t.clue || ',"path":' || t.path || ',"clueId":"' || current_setting(t.bank) || '"}' || t.extra || ']')::jsonb
      from (values
        ('s-bounds',   2, 4, null::jsonb,                                     '{"r":0,"c":0}', '[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":4}]', 'test.c1', ''),
        ('s-block',    2, 4, '[[{"role":"open"},{"role":"open"},{"role":"block"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
                                                                                '{"r":0,"c":0}', '[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}]', 'test.c1', ''),
        ('s-adjacent', 2, 4, null::jsonb,                                     '{"r":0,"c":0}', '[{"r":0,"c":1},{"r":1,"c":2},{"r":1,"c":3}]', 'test.c1', ''),
        ('s-cells',    2, 4, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
                                                                                '{"r":0,"c":0}', '[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}]', 'test.c1', ''),
        ('s-length',   2, 4, null::jsonb,                                     '{"r":0,"c":0}', '[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}]', 'test.c2', ''),
        ('s-start',    2, 4, null::jsonb,                                     '{"r":1,"c":0}', '[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}]', 'test.c1', ''),
        ('s-cross',    2, 4, null::jsonb,                                     '{"r":0,"c":0}', '[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3}]', 'test.c1',
         (',{"clueCellPos":{"r":1,"c":0},"path":[{"r":1,"c":1},{"r":0,"c":1}],"clueId":"' || current_setting('test.c2') || '"}'))
      ) as t(title, rows, cols, cells, clue, path, bank, extra),
      lateral (select jsonb_agg(q.line) as cells
                 from (select jsonb_agg('{"role":"open"}'::jsonb) as line
                         from generate_series(1, t.cols) g, generate_series(1, t.rows) h group by h) q) grid;
  -- INSERT 0 7

  do $$ declare t record; begin
    for t in select * from (values
        ('s-bounds', 'in-bounds'), ('s-block', 'blocked-cell'), ('s-adjacent', 'adjacency'),
        ('s-cells', 'structure'), ('s-length', 'length-match'), ('s-start', 'adjacency'),
        ('s-cross', 'crossing-agreement')) v(title, rule)
    loop
      begin
        perform publish_board((select id from boards where title = t.title));
        raise exception 'UNEXPECTED SUCCESS: % was published', t.title;
      exception when sqlstate '22023' then
        if sqlerrm not like 'invalid board: %' || t.rule || ': %' then
          raise exception 'wrong error for %: %', t.title, sqlerrm;
        end if;
      end;
      if (select status from boards where title = t.title) <> 'draft' then
        raise exception '% is no longer a draft', t.title;
      end if;
    end loop;
  end $$;
  -- DO (each refused with "invalid board: <rule>: ...", all still drafts)

  -- the sound board of the bank block published above
  select count(*) from boards where title = 'b3-bank' and status = 'published';
  -- 1

  ---------------------------------------------------------------- rate limits (0027)
  -- Only calls with request headers are limited, so everything above ran unlimited.
  reset role;
  insert into boards (id, title, status, rows, cols, cells, placements) values
    ('lim-pub', 'lim pub', 'published', 1, 5, '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]', '[]');
  -- INSERT 0 1
  -- Real traffic must not count here; the rollback brings the counters back. Run at a quiet moment:
  -- creating sessions waits until the script ends.
  delete from rate_limits;

  set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.1"}', true);
  do $$ declare n int := 0; begin
    for i in 1..1000 loop
      begin
        insert into solver_sessions (board_id) values ('lim-pub');
        n := n + 1;
      exception when sqlstate 'PT429' then null;
      end;
    end loop;
    if n <> 10 then raise exception '% of 1000 sessions were created', n; end if;
  end $$;
  -- DO (10 created, the other 990 refused)

  -- another client is not affected; an IPv6 client is counted by its /64
  do $$ begin
    perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8::1"}', true);
    for i in 1..10 loop
      insert into solver_sessions (board_id) values ('lim-pub');
    end loop;
    perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8::2"}', true);
    begin
      insert into solver_sessions (board_id) values ('lim-pub');
      raise exception 'UNEXPECTED SUCCESS: a second address of the same /64 was not limited';
    exception when sqlstate 'PT429' then null;
    end;
    perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8:0:1::1"}', true);
    insert into solver_sessions (board_id) values ('lim-pub');
  end $$;
  -- DO

  -- the total per day holds for a client that has created nothing
  reset role;
  do $$ begin
    update rate_limits set hits = 500 where bucket = 'new:all-day';
    if not found then raise exception 'no daily counter'; end if;
  end $$;
  set local role anon;
  select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.2"}', true);
  do $$ begin
    insert into solver_sessions (board_id) values ('lim-pub');
    raise exception 'UNEXPECTED SUCCESS: over the daily total';
  exception when sqlstate 'PT429' then null; end $$;
  -- DO

  -- writes: far more than a board's worth is accepted in one minute, then the session is limited
  select set_config('request.headers', '', true);
  insert into solver_sessions (id, board_id, filled_cells) values
    ('00000000-0000-0000-0000-000000001171', 'lim-pub', '{}'),
    ('00000000-0000-0000-0000-000000001172', 'lim-pub', '{}');
  select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.3"}', true);
  do $$ begin
    for i in 1..1200 loop
      perform set_cell('00000000-0000-0000-0000-000000001171', '0,' || (i % 5), 'א');
    end loop;
    begin
      perform set_cell('00000000-0000-0000-0000-000000001171', '0,0', 'ב');
      raise exception 'UNEXPECTED SUCCESS: write 1201 in a minute';
    exception when sqlstate 'PT429' then null;
    end;
    -- another session of the same client still takes writes
    perform set_cell('00000000-0000-0000-0000-000000001172', '0,0', 'א');
  end $$;
  -- DO (1200 accepted, then refused)

  -- and a client is limited across sessions
  reset role;
  do $$ begin
    update rate_limits set hits = 2400 where bucket like 'write:client:%';
    if not found then raise exception 'no write counter'; end if;
  end $$;
  set local role anon;
  do $$ begin
    perform set_cell('00000000-0000-0000-0000-000000001172', '0,1', 'א');
    raise exception 'UNEXPECTED SUCCESS: over the per-client write limit';
  exception when sqlstate 'PT429' then null; end $$;
  -- DO

  -- the counters are closed to API roles
  do $$ declare stmt text; begin
    foreach stmt in array array[
      'select count(*) from rate_limits',
      'delete from rate_limits',
      'select salt from rate_limit_salt',
      'select rate_limit_hit(''x'', 1, interval ''1 minute'')',
      'select rate_limit_client()'
    ] loop
      begin
        execute stmt;
        raise exception 'UNEXPECTED SUCCESS: %', stmt;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end $$;
  -- DO (permission denied)

  reset role;
  select set_config('request.headers', '', true);
  do $$ declare n int; begin
    if exists (select 1 from rate_limits where bucket like '%203.0.113%' or bucket like '%2001:db8%') then
      raise exception 'an address is stored unhashed'; end if;
    select count(*) into n from cron.job
     where jobname in ('expire-idle-sessions', 'prune-rate-limits') and active;
    if n <> 2 then raise exception 'expected 2 cleanup jobs, found %', n; end if;
  end $$;
  -- DO

  ---------------------------------------------------------------- picture management (0032)
  reset role;
  select set_config('request.jwt.claims', '', true);
  -- Supabase blocks direct deletes on storage.objects (storage.protect_delete); the Storage API sets this flag.
  -- The delete policies are what is under test here, so allow the delete for this transaction.
  select set_config('storage.allow_delete_query', 'true', true);
  insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f3'), ('00000000-0000-0000-0000-0000000000f4');
  insert into admins (user_id, note) values ('00000000-0000-0000-0000-0000000000f3', 'rls-check pictures');
  insert into storage.objects (bucket_id, name, metadata) values
    ('board-images', '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a1.webp', '{"size": 1000}'),
    ('board-images', '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a2.webp', '{"size": 2000}');
  -- an author with no board sees nothing of this, and cannot delete a file
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f4","role":"authenticated"}', true);
  do $$ declare stmt text; n int; begin
    foreach stmt in array array[
      'select * from admin_picture_stats()',
      'select * from admin_pictures()',
      'select * from admin_take_down_picture(''00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a1.webp'')',
      'select * from admin_log_picture_removals(array[''x''])'
    ] loop
      begin
        execute stmt;
        raise exception 'UNEXPECTED SUCCESS: %', stmt;
      exception when insufficient_privilege then null;
      end;
    end loop;
    delete from storage.objects where bucket_id = 'board-images' and name like '%0000000000a1.webp';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: an author deleted a stored picture'; end if;
  end $$;
  -- DO (not a moderator; no delete)

  -- a moderator: stats, list, a refused name, delete and the log
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated"}', true);
  do $$ declare n bigint; begin
    select sum(pictures) into n from admin_picture_stats();
    if n < 2 then raise exception 'stats: expected at least the 2 test pictures, found %', n; end if;
    select count(*) into n from admin_pictures(false);
    if n < 2 then raise exception 'list: expected at least 2 pictures, found %', n; end if;
  end $$;
  do $$ begin
    perform * from admin_pictures(true, '00000000');
    raise exception 'UNEXPECTED SUCCESS: an author prefix that fits several folders';
  exception when raise_exception then
    if sqlerrm <> 'author id is ambiguous' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  do $$ begin
    perform * from admin_take_down_picture('%');
    raise exception 'UNEXPECTED SUCCESS: a name that matches every board';
  exception when raise_exception then
    if sqlerrm <> 'not a picture name' then raise exception 'wrong error: %', sqlerrm; end if;
  end $$;
  -- 0034: a file that only a draft holds is in use, so it is not "unused" (and not in a batch delete); the draft
  -- itself is not listed under the file.
  reset role;
  update storage.objects set created_at = now() - interval '2 days' where name like '%0000000000a2.webp';
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated"}', true);
  do $$ declare n int; begin
    select count(*) into n from admin_pictures(true) where name like '%0000000000a2.webp';
    if n <> 1 then raise exception 'an old file with no use should be unused, found % rows', n; end if;
  end $$;
  reset role;
  insert into boards (id, title, rows, cols, cells, placements, status, owner_id)
    values ('draft-pic', 'draft', 1, 1, '[[{"role":"open"}]]',
            jsonb_build_array('00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a2.webp'),
            'draft', '00000000-0000-0000-0000-0000000000f4');
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated"}', true);
  do $$ declare n int; seen text; begin
    select count(*) into n from admin_pictures(true) where name like '%0000000000a2.webp';
    if n <> 0 then raise exception 'a file held by a draft was listed as unused'; end if;
    -- The earlier sections left many fresh test files; the list is newest first, 50 a page. Read the page
    -- that starts a day back, where the 2-day-old test file is.
    select count(*), string_agg(p.boards::text, ' | ') into n, seen
      from admin_pictures(false, null, now() - interval '1 day', 'z') p
     where p.name like '%0000000000a2.webp';
    if n <> 1 then raise exception 'the file should still be listed once, found % rows', n; end if;
    if seen::jsonb <> '[]'::jsonb then
      raise exception 'no board should be listed under the file (drafts are private), got %', seen;
    end if;
    -- 0035: the count of drafts is returned, nothing else about them
    select count(*) into n from admin_pictures(false, null, now() - interval '1 day', 'z') p
     where p.name like '%0000000000a2.webp' and p.drafts = 1;
    if n <> 1 then raise exception 'the draft count should be 1 for the file a draft holds'; end if;
  end $$;
  -- DO (a draft keeps a file out of the unused set)

  do $$ declare n int; begin
    delete from storage.objects where bucket_id = 'board-images' and name like '%0000000000a1.webp';
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'a moderator could not delete a stored picture'; end if;
  end $$;
  reset role;
  do $$ declare n int; begin
    select count(*) into n from moderation_log
     where action = 'picture_remove' and picture like '%0000000000a1.webp'
       and admin_id = '00000000-0000-0000-0000-0000000000f3' and board_id is null;
    if n <> 1 then raise exception 'expected one log row for the deleted picture, found %', n; end if;
  end $$;
  -- DO (deleting a file logs it)

  -- 0035: the Storage API deletes without the user's identity, so the trigger logs admin_id null; the page then
  -- names the moderator. Delete as the Storage API does (no claims), then name the moderator.
  reset role;
  select set_config('request.jwt.claims', '', true);
  delete from storage.objects where bucket_id = 'board-images' and name like '%0000000000a2.webp';
  do $$ declare n int; begin
    select count(*) into n from moderation_log
     where action = 'picture_remove' and picture like '%0000000000a2.webp' and admin_id is null;
    if n <> 1 then raise exception 'a delete without identity should log admin_id null, found %', n; end if;
  end $$;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated"}', true);
  do $$ declare n int; begin
    -- a row that already names a moderator (the a1 delete above had the identity) is left alone
    select admin_log_picture_removals(array['00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a1.webp']) into n;
    if n <> 0 then raise exception 'a named row must not be renamed, changed %', n; end if;
    select admin_log_picture_removals(array['00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a2.webp']) into n;
    if n <> 1 then raise exception 'the moderator should be named on one row, named %', n; end if;
    select admin_log_picture_removals(array['00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a2.webp']) into n;
    if n <> 0 then raise exception 'a row already named must not be named again, named %', n; end if;
  end $$;
  reset role;
  do $$ declare n int; begin
    select count(*) into n from moderation_log
     where action = 'picture_remove' and picture like '%0000000000a2.webp'
       and admin_id = '00000000-0000-0000-0000-0000000000f3';
    if n <> 1 then raise exception 'the log row should name the moderator, found %', n; end if;
  end $$;
  -- DO (a delete through the Storage API gets its moderator)

  ---------------------------------------------------------------- picture files (0037)
  -- f4/a1 was deleted above, so its name is a removed one
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f4","role":"authenticated"}', true);
  do $$ begin
    insert into storage.objects (bucket_id, name)
      values ('board-images', '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a1.webp');
    raise exception 'UNEXPECTED SUCCESS: a removed name was used again';
  exception when insufficient_privilege then
    if sqlerrm <> 'removed names are not reused' then raise; end if;
  end $$;
  reset role;
  select set_config('request.jwt.claims', '', true);
  do $$ begin
    insert into storage.objects (bucket_id, name)
      values ('board-images', '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a1.webp');
    raise exception 'UNEXPECTED SUCCESS: a removed name was used again without RLS';
  exception when insufficient_privilege then
    if sqlerrm <> 'removed names are not reused' then raise; end if;
  end $$;
  -- DO, DO

  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f4","role":"authenticated"}', true);
  insert into clue_bank (clue, answer, image)
    values ('', 'אריה', '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a3.webp');
  insert into boards (title, rows, cols, cells, placements)
    select 'pic-file', 3, 3,
           '[[{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"}],[{"role":"open"},{"role":"open"},{"role":"open"}]]',
           jsonb_build_array(jsonb_build_object(
             'clueCellPos', '{"r":1,"c":1}'::jsonb, 'path', '[{"r":1,"c":2},{"r":2,"c":2},{"r":2,"c":1},{"r":2,"c":0}]'::jsonb,
             'pictureAt', '{"r":0,"c":0}'::jsonb, 'clueId', id))
      from clue_bank where image like '%0000000000a3.webp';
  do $$ begin
    perform publish_board((select id from boards where title = 'pic-file'));
    raise exception 'UNEXPECTED SUCCESS: published a picture with no file';
  exception when raise_exception then
    if sqlerrm <> 'invalid board: picture-missing: p1' then raise; end if;
  end $$;
  do $$ begin
    if (select status from boards where title = 'pic-file') <> 'draft' then
      raise exception 'the refused board should still be a draft';
    end if;
  end $$;
  -- INSERT 0 1, INSERT 0 1, DO, DO

  insert into storage.objects (bucket_id, name)
    values ('board-images', '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a3.webp');
  do $$ begin
    perform publish_board((select id from boards where title = 'pic-file'));
    if (select status from boards where title = 'pic-file') <> 'published' then
      raise exception 'a board whose picture has a file was not published';
    end if;
  end $$;
  -- INSERT 0 1 (a new name), DO

  ---------------------------------------------------------------- removed clues (0038)
  reset role;
  insert into clue_bank (id, owner_id, clue, answer, image) values
    ('rls-removed', '00000000-0000-0000-0000-0000000000f4', 'תיאור', 'אריה',
     '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a4.webp');
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated"}', true);
  do $$ declare n int; begin
    select clues into n from admin_take_down_picture(
      '00000000-0000-0000-0000-0000000000f4/00000000-0000-0000-0000-0000000000a4.webp');
    if n <> 1 then raise exception 'expected 1 clue taken down, got %', n; end if;
    -- not even the moderator reads another author's row
    select count(*) into n from removed_clues where id = 'rls-removed';
    if n <> 0 then raise exception 'UNEXPECTED SUCCESS: a moderator read an author''s removed clue'; end if;
  end $$;
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f4","role":"authenticated"}', true);
  do $$ declare n int; stmt text; begin
    select count(*) into n from removed_clues where id = 'rls-removed' and answer = 'אריה';
    if n <> 1 then raise exception 'the owner should read the removed clue, found % rows', n; end if;
    foreach stmt in array array[
      'insert into removed_clues (id, owner_id, answer) values (''x'', ''00000000-0000-0000-0000-0000000000f4'', ''א'')',
      'update removed_clues set answer = ''א''',
      'delete from removed_clues'
    ] loop
      begin
        execute stmt;
        raise exception 'UNEXPECTED SUCCESS: %', stmt;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end $$;
  set local role anon;
  select set_config('request.jwt.claims', '', true);
  do $$ begin
    perform 1 from removed_clues;
    raise exception 'UNEXPECTED SUCCESS: anon read removed_clues';
  exception when insufficient_privilege then null;
  end $$;
  reset role;
  do $$ declare n int; begin
    delete from auth.users where id = '00000000-0000-0000-0000-0000000000f4';
    select count(*) into n from removed_clues where id = 'rls-removed';
    if n <> 0 then raise exception 'removed clues should go with their owner'; end if;
  end $$;
  -- DO (a take-down keeps the answer for its owner only)

rollback;
