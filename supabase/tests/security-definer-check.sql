-- Security-definer check: database-wide settings that make a function, table, policy, job or account
-- unsafe if they drift. Select-only: it changes nothing. Paste into the Supabase SQL editor and run it,
-- with every migration in supabase/migrations applied.
--
-- It returns one list, problems first. Pass: every row says `ok`.
--   UNEXPECTED  something this check does not accept
--   MISSING     something that must exist is not there
-- Each category also returns one `ok` summary row, so an empty category shows that it ran.
--
-- Categories:
--   definer-search-path  SECURITY DEFINER function in `public` without a fixed search_path ending in pg_temp
--   rls-off              table in `public` with row level security off
--   policy-true          policy in `public` or `storage` whose condition is a bare `true`
--   other-schema-exec    function outside `public` and the managed schemas that `anon` can execute
--   cron                 pg_cron jobs and their owners (the two jobs of migration 0027)
--   auth-accounts        sign-in providers and anonymous users, as counts only
--
-- Who may execute the functions in `public` is grants-check.sql; accounts and moderators by name is
-- access-check.sql, whose output holds email addresses. This file never prints one.
-- It needs pg_cron (migration 0027); without it the `cron` query fails and nothing is returned.
-- A migration that adds a cron job or sign-in provider changes the lists below in the same commit.

with
-- Schemas that Supabase manages; their functions are not ours to judge.
managed (schema_name) as (
  values ('auth'), ('storage'), ('realtime'), ('extensions'), ('graphql'), ('graphql_public'),
         ('vault'), ('net'), ('pgbouncer'), ('supabase_functions'), ('cron'), ('pgsodium'),
         ('pgsodium_masks'), ('supabase_migrations'), ('_realtime'), ('_analytics')
),
definer_functions as (
  select p.oid::regprocedure::text as object,
         (select s from unnest(coalesce(p.proconfig, '{}')) s where s like 'search_path=%') as path
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.prosecdef
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
),
expected_jobs (jobname) as (
  values ('expire-idle-sessions'), ('prune-rate-limits')
),
expected_providers (provider) as (
  values ('google')
),
findings (result, category, object, detail) as (
  -- definer-search-path
  select 'UNEXPECTED', 'definer-search-path', object,
         coalesce(path, 'no search_path set')
  from definer_functions
  where path is null or right(path, 7) <> 'pg_temp'
  union all
  select 'ok', 'definer-search-path', 'all SECURITY DEFINER functions in public',
         count(*) || ' checked, ' || count(*) filter (where path is null or right(path, 7) <> 'pg_temp') || ' without a fixed path'
  from definer_functions

  -- rls-off
  union all
  select 'UNEXPECTED', 'rls-off', c.relname::text, 'row level security is off'
  from pg_class c
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r', 'p')
    and not c.relrowsecurity
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
  union all
  select 'ok', 'rls-off', 'all tables in public',
         count(*) || ' tables, ' || count(*) filter (where not c.relrowsecurity) || ' with row level security off'
  from pg_class c
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r', 'p')
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')

  -- policy-true: no policy of ours is meant to be open. A policy that must be, goes in a list here.
  union all
  select 'UNEXPECTED', 'policy-true', schemaname || '.' || tablename || ' / ' || policyname,
         cmd || ' for ' || array_to_string(roles, ', ')
  from pg_policies
  where schemaname in ('public', 'storage')
    and (regexp_replace(coalesce(qual, ''), '[()[:space:]]', '', 'g') = 'true'
         or regexp_replace(coalesce(with_check, ''), '[()[:space:]]', '', 'g') = 'true')
  union all
  select 'ok', 'policy-true', 'all policies in public and storage',
         count(*) || ' policies, ' ||
         count(*) filter (where regexp_replace(coalesce(qual, ''), '[()[:space:]]', '', 'g') = 'true'
                             or regexp_replace(coalesce(with_check, ''), '[()[:space:]]', '', 'g') = 'true')
         || ' with a bare true'
  from pg_policies
  where schemaname in ('public', 'storage')

  -- other-schema-exec
  union all
  select 'UNEXPECTED', 'other-schema-exec', p.oid::regprocedure::text, 'anon can execute'
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('public', 'pg_catalog', 'information_schema')
    and n.nspname not like 'pg\_%'
    and n.nspname not in (select schema_name from managed)
    and has_function_privilege('anon', p.oid, 'execute')
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  union all
  select 'ok', 'other-schema-exec', 'functions in our other schemas', 'checked'

  -- cron
  union all
  select case when e.jobname is null then 'UNEXPECTED' else 'ok' end, 'cron', j.jobname,
         'owner ' || j.username || ', ' || case when j.active then 'active' else 'inactive' end
  from cron.job j
  left join expected_jobs e using (jobname)
  union all
  select 'MISSING', 'cron', e.jobname, 'not scheduled'
  from expected_jobs e
  where not exists (select 1 from cron.job j where j.jobname = e.jobname and j.active)

  -- auth-accounts: every identity counts, so a second provider on a Google account shows up
  union all
  select case when p.provider is null then 'UNEXPECTED' else 'ok' end, 'auth-accounts',
         'provider ' || i.provider, i.accounts || ' account(s)'
  from (select provider, count(distinct user_id) as accounts from auth.identities group by provider) i
  left join expected_providers p on p.provider = i.provider
  union all
  select case when count(*) = 0 then 'ok' else 'UNEXPECTED' end, 'auth-accounts', 'anonymous users',
         count(*) || ' account(s)'
  from auth.users where coalesce(is_anonymous, false)
  union all
  select case when count(*) = 0 then 'ok' else 'UNEXPECTED' end, 'auth-accounts', 'users without an identity',
         count(*) || ' account(s)'
  from auth.users u
  where not exists (select 1 from auth.identities x where x.user_id = u.id)
)
select result, category, object, detail
from findings
order by result = 'ok', category, object;
