-- Puts pg_temp last in the search_path of the session functions (issue #74, F13).
-- 0000 and 0017 set `search_path = public`, which leaves pg_temp implicit, and Postgres then searches
-- it first: a temporary object could shadow solver_sessions inside a security definer function.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0017 and 0021. No frontend deploy needed.
-- Idempotent: safe to run more than once. Only the setting changes; bodies and grants are kept.
--
-- Re-running 0000 or 0017 restores `search_path = public` on these functions: re-run this file after it.

begin;

alter function public.set_cell(uuid, text, text)                  set search_path = public, pg_temp;
alter function public.set_pencil_cell(uuid, text, text)           set search_path = public, pg_temp;
alter function public.set_checked_cells(uuid, text[], text[])     set search_path = public, pg_temp;
alter function public.mark_completed(uuid)                        set search_path = public, pg_temp;
alter function public.get_session(uuid)                           set search_path = public, pg_temp;
alter function public.solver_sessions_broadcast()                 set search_path = public, pg_temp;
-- Not security definer, but it had the same path.
alter function public.solver_sessions_bump_revision()             set search_path = public, pg_temp;

commit;
