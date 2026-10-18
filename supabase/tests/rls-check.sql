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
      values ('big', 16, 1, '[]', '[]');
    raise exception 'UNEXPECTED SUCCESS: 16 rows accepted';
  exception when check_violation then null; end $$;
  -- DO (violates boards_limits_check)

  do $$ begin
    insert into boards (title, rows, cols, cells, placements)
      values (E'bad‮title', 1, 1, '[]', '[]');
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
rollback;
