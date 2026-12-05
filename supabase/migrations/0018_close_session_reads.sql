-- Close session enumeration: no API role can list, read, change or delete solver_sessions directly.
-- Second half of 0017 (docs/decisions/0014-sessions-read-by-id.md). Reads go through get_session(id),
-- writes through the solver RPCs, sync over the broadcast 0017 sends.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0017 and AFTER the frontend that calls
-- get_session is deployed. Tabs still open on the older frontend stop loading and syncing until reloaded.
-- Idempotent: safe to run more than once. Re-running 0000 reopens the reads; re-run 0017 and this after it.
--
-- To roll back: re-run 0000, then `grant select on solver_sessions to anon, authenticated;`.

do $$
begin
  if to_regprocedure('public.get_session(uuid)') is null then
    raise exception 'run 0017_session_rpc_broadcast.sql first';
  end if;
end $$;

drop policy if exists "Anon can read solver sessions" on solver_sessions;
revoke select, update, delete, truncate on solver_sessions from anon, authenticated;

-- Nothing subscribes to row changes any more.
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
              and schemaname = 'public' and tablename = 'solver_sessions') then
    alter publication supabase_realtime drop table solver_sessions;
  end if;
end $$;
