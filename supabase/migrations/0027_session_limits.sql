-- Rate limits on solver sessions, and expiry of idle ones (docs/adr/0041-rate-limits-and-session-expiry.md).
--
--   * creating a session: 10 a minute and 60 an hour per client, 200 an hour and 500 a day in total;
--   * writes to a session (every RPC call that changes the row): 1200 a minute per session, 2400 per client;
--   * a session with no write for 90 days is deleted by a daily job. The first run also removes the
--     sessions that are already older.
-- A refused call raises PT429, which the API answers with HTTP 429; the app retries writes later.
-- Calls with no request headers (the SQL editor, cron jobs) are not limited.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0017. No frontend deploy needed.
-- Idempotent: safe to run more than once. Re-running older files does not drop the triggers.
-- To lift the limits: drop the triggers solver_sessions_limit_insert and solver_sessions_limit_write.

do $$
begin
  if to_regprocedure('public.get_session(uuid)') is null then
    raise exception 'run 0017_session_rpc_broadcast.sql first';
  end if;
end $$;

create extension if not exists pg_cron with schema pg_catalog;

begin;

-- 1. Counters. Only the functions below touch these tables ----------------------
create table if not exists rate_limits (
  bucket       text        not null,
  window_start timestamptz not null,
  hits         integer     not null,
  primary key (bucket, window_start)
);
alter table rate_limits enable row level security;
revoke all on rate_limits from anon, authenticated;

-- Client addresses are stored only as a hash with this salt.
create table if not exists rate_limit_salt (
  one  boolean primary key default true check (one),
  salt text    not null    default gen_random_uuid()::text
);
alter table rate_limit_salt enable row level security;
revoke all on rate_limit_salt from anon, authenticated;
insert into rate_limit_salt default values on conflict do nothing;

-- 2. Counting -------------------------------------------------------------------
-- Fixed windows. A refused call is rolled back, so it does not add to the count.
create or replace function rate_limit_hit(p_bucket text, p_limit int, p_window interval)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_size  double precision := extract(epoch from p_window);
  v_start timestamptz      := to_timestamp(floor(extract(epoch from now()) / v_size) * v_size);
  v_hits  int;
begin
  insert into rate_limits as l (bucket, window_start, hits)
  values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = l.hits + 1
  returning l.hits into v_hits;

  if v_hits > p_limit then
    raise sqlstate 'PT429' using message = 'too many requests';
  end if;
end;
$$;

-- The caller's address, hashed; null when there is no API request. An IPv6 client is its /64.
create or replace function rate_limit_client()
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_ip      text;
begin
  if v_headers is null then return null; end if;

  -- Set by the proxy in front of the API, which overwrites whatever the client sent.
  v_ip := coalesce(v_headers ->> 'cf-connecting-ip', 'unknown');
  begin
    if family(v_ip::inet) = 6 then v_ip := host(network(set_masklen(v_ip::inet, 64))); end if;
  exception when invalid_text_representation then
    v_ip := 'unknown';
  end;

  return encode(sha256(convert_to((select salt from rate_limit_salt) || v_ip, 'UTF8')), 'hex');
end;
$$;

-- 3. The limits -----------------------------------------------------------------
create or replace function solver_sessions_limit_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client text := rate_limit_client();
begin
  if v_client is null then return new; end if;

  perform rate_limit_hit('new:client-minute:' || v_client, 10, interval '1 minute');
  perform rate_limit_hit('new:client-hour:' || v_client, 60, interval '1 hour');
  perform rate_limit_hit('new:all-hour', 200, interval '1 hour');
  perform rate_limit_hit('new:all-day', 500, interval '1 day');
  return new;
end;
$$;

-- A full 21x21 board sent at once, after playing offline, fits the per-session limit.
create or replace function solver_sessions_limit_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client text := rate_limit_client();
begin
  if v_client is null then return new; end if;

  perform rate_limit_hit('write:session:' || new.id, 1200, interval '1 minute');
  perform rate_limit_hit('write:client:' || v_client, 2400, interval '1 minute');
  return new;
end;
$$;

drop trigger if exists solver_sessions_limit_insert on solver_sessions;
create trigger solver_sessions_limit_insert before insert on solver_sessions
  for each row execute function solver_sessions_limit_insert();

drop trigger if exists solver_sessions_limit_write on solver_sessions;
create trigger solver_sessions_limit_write before update on solver_sessions
  for each row execute function solver_sessions_limit_write();

revoke execute on function rate_limit_hit(text, int, interval)  from public, anon, authenticated;
revoke execute on function rate_limit_client()                  from public, anon, authenticated;
revoke execute on function solver_sessions_limit_insert()       from public, anon, authenticated;
revoke execute on function solver_sessions_limit_write()        from public, anon, authenticated;

-- 4. Cleanup jobs. Scheduling by name replaces the job of an earlier run --------
select cron.schedule('expire-idle-sessions', '17 3 * * *',
  $job$delete from public.solver_sessions where last_active_at < now() - interval '90 days'$job$);
-- Hourly, so a counter is gone within two days; a day's window is still needed for one.
select cron.schedule('prune-rate-limits', '41 * * * *',
  $job$delete from public.rate_limits where window_start < now() - interval '47 hours'$job$);

commit;
