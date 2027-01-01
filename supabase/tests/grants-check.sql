-- Grants check: what the two API roles may do with the tables, columns, sequences and functions in
-- `public`. Select-only: it changes nothing. Paste into the Supabase SQL editor and run it, with every
-- migration in supabase/migrations applied.
--
-- It returns one list, problems first. Pass: every row says `ok`.
--   UNEXPECTED  the role holds a grant that is not in the list below
--   MISSING     a grant in the list below is not there
-- A migration that changes a grant changes the list in the same commit.
--
-- `anon` is a signed-out visitor, `authenticated` a signed-in one; a grant to PUBLIC shows as `PUBLIC`
-- (function rows show what each of the two roles can execute, however it got it). Grants say what a role
-- may try; which rows it reaches is RLS (rls-check.sql). Functions of extensions are left out.

with expected (kind, object, role, privilege) as (
  values
    ('table',    'boards',          'anon',          'SELECT'),
    ('table',    'boards',          'authenticated', 'SELECT'),
    ('table',    'boards',          'authenticated', 'DELETE'),
    ('table',    'clue_bank',       'authenticated', 'SELECT'),
    ('table',    'removed_clues',   'authenticated', 'SELECT'),
    ('table',    'board_likes',     'authenticated', 'SELECT'),
    ('table',    'board_likes',     'authenticated', 'DELETE'),

    ('column',   'boards',          'authenticated', 'INSERT (cells, cols, description, placements, rows, title)'),
    ('column',   'boards',          'authenticated', 'UPDATE (cells, cols, description, placements, rows, title)'),
    ('column',   'clue_bank',       'authenticated', 'INSERT (answer, archived_at, clue, image)'),
    ('column',   'clue_bank',       'authenticated', 'UPDATE (archived_at, clue)'),
    ('column',   'board_likes',     'authenticated', 'INSERT (board_id)'),
    ('column',   'solver_sessions', 'anon',          'INSERT (board_id, filled_cells, id)'),
    ('column',   'solver_sessions', 'authenticated', 'INSERT (board_id, filled_cells, id)'),

    -- Solving works signed out.
    ('function', 'get_session(uuid)',                       'anon',          'EXECUTE'),
    ('function', 'get_session(uuid)',                       'authenticated', 'EXECUTE'),
    ('function', 'set_cell(uuid,text,text)',                'anon',          'EXECUTE'),
    ('function', 'set_cell(uuid,text,text)',                'authenticated', 'EXECUTE'),
    ('function', 'set_pencil_cell(uuid,text,text)',         'anon',          'EXECUTE'),
    ('function', 'set_pencil_cell(uuid,text,text)',         'authenticated', 'EXECUTE'),
    ('function', 'reveal_cell(uuid,text,text)',             'anon',          'EXECUTE'),
    ('function', 'reveal_cell(uuid,text,text)',             'authenticated', 'EXECUTE'),
    ('function', 'set_checked_cells(uuid,text[],text[])',   'anon',          'EXECUTE'),
    ('function', 'set_checked_cells(uuid,text[],text[])',   'authenticated', 'EXECUTE'),
    ('function', 'mark_completed(uuid)',                    'anon',          'EXECUTE'),
    ('function', 'mark_completed(uuid)',                    'authenticated', 'EXECUTE'),

    -- Used by policies, and two trigger functions that cannot be called on their own.
    ('function', 'is_author()',                             'anon',          'EXECUTE'),
    ('function', 'is_author()',                             'authenticated', 'EXECUTE'),
    ('function', 'set_updated_at()',                        'anon',          'EXECUTE'),
    ('function', 'set_updated_at()',                        'authenticated', 'EXECUTE'),
    ('function', 'clue_bank_guard()',                       'anon',          'EXECUTE'),
    ('function', 'clue_bank_guard()',                       'authenticated', 'EXECUTE'),

    -- Signed in only; the functions check ownership or the moderator row themselves.
    ('function', 'publish_board(text)',                     'authenticated', 'EXECUTE'),
    ('function', 'refresh_snapshot(text,text)',             'authenticated', 'EXECUTE'),
    ('function', 'set_board_text(text,text,text)',          'authenticated', 'EXECUTE'),
    ('function', 'is_admin()',                              'authenticated', 'EXECUTE'),
    ('function', 'admin_boards()',                          'authenticated', 'EXECUTE'),
    ('function', 'admin_moderate(text,text,timestamp with time zone)', 'authenticated', 'EXECUTE'),
    ('function', 'board_images_under_quota()',              'authenticated', 'EXECUTE'),
    ('function', 'admin_picture_stats()',                   'authenticated', 'EXECUTE'),
    ('function', 'admin_pictures(boolean,text,timestamp with time zone,text)', 'authenticated', 'EXECUTE'),
    ('function', 'admin_take_down_picture(text)',           'authenticated', 'EXECUTE'),
    ('function', 'admin_log_picture_removals(text[])',      'authenticated', 'EXECUTE')
),
api_roles (oid, role) as (
  select oid, rolname::text from pg_roles where rolname in ('anon', 'authenticated')
  union all
  select 0::oid, 'PUBLIC'
),
relations as (
  select oid, relname::text as object, relkind, relacl
  from pg_class c
  where relnamespace = 'public'::regnamespace
    and relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
),
actual (kind, object, role, privilege) as (
  select case when c.relkind = 'S' then 'sequence' else 'table' end, c.object, r.role, g.privilege_type
  from relations c
  cross join lateral aclexplode(c.relacl) g
  join api_roles r on r.oid = g.grantee
  union all
  select 'column', c.object, r.role,
         g.privilege_type || ' (' || string_agg(a.attname::text, ', ' order by a.attname::text collate "C") || ')'
  from relations c
  join pg_attribute a on a.attrelid = c.oid and not a.attisdropped
  cross join lateral aclexplode(a.attacl) g
  join api_roles r on r.oid = g.grantee
  group by c.object, r.role, g.privilege_type
  union all
  select 'function', p.oid::regprocedure::text, r.role, 'EXECUTE'
  from pg_proc p
  join api_roles r on r.oid <> 0 and has_function_privilege(r.oid, p.oid, 'execute')
  where p.pronamespace = 'public'::regnamespace
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
)
select case when e.kind is null then 'UNEXPECTED' when a.kind is null then 'MISSING' else 'ok' end as result,
       kind, object, role, privilege
from expected e
full join actual a using (kind, object, role, privilege)
order by e.kind is not null and a.kind is not null, kind, object, role, privilege;
