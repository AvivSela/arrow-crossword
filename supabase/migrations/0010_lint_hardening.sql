-- Fixes two Supabase database linter findings on trigger functions:
-- function_search_path_mutable (set_updated_at) and
-- *_security_definer_function_executable (boards_quota).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0009_refresh_snapshot.sql. Idempotent: safe to run more than once.
--
-- Depends on set_updated_at() from 0001 and boards_quota() from 0002. Re-run this file
-- if set_updated_at() is ever redefined: create or replace drops its search_path setting.

alter function public.set_updated_at() set search_path = public, pg_temp;

-- Both triggers keep firing: Postgres checks EXECUTE when a trigger is created, not when
-- it fires.
revoke execute on function public.boards_quota() from public, anon, authenticated;
