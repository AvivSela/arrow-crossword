-- Moderators manage uploaded pictures on /admin (docs/adr/0053-moderators-manage-pictures.md): storage use,
-- a paged list with the boards and clues that use each file, take-down, and deleting files through the
-- Storage API. Every file deletion is logged by a trigger.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0031, and before
-- deploying the frontend that uses it. Idempotent: safe to run more than once.
--
-- Depends on is_admin() and moderation_log from 0015, and on the upload name rule of 0021.

begin;

-- 1. moderation_log -----------------------------------------------------------
-- A row is about a board (the old actions) or about a file (`picture`, the object name).
alter table moderation_log add column if not exists picture text;
alter table moderation_log alter column board_id    drop not null;
alter table moderation_log alter column board_title drop not null;

alter table moderation_log drop constraint if exists moderation_log_action_check;
alter table moderation_log add  constraint moderation_log_action_check
  check (action in ('list', 'unlist', 'remove', 'picture_remove'));

alter table moderation_log drop constraint if exists moderation_log_subject_check;
alter table moderation_log add  constraint moderation_log_subject_check check (
  (action = 'picture_remove' and picture is not null and board_id is null and board_title is null)
  or (action <> 'picture_remove' and picture is null and board_id is not null and board_title is not null)
);

-- 2. reading ------------------------------------------------------------------
-- Pictures per author folder. A missing size counts as 0.
create or replace function admin_picture_stats()
returns table (owner_short text, pictures bigint, bytes bigint)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;

  return query
    select left((storage.foldername(o.name))[1], 8),
           count(*),
           coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0)::bigint
      from storage.objects o
     where o.bucket_id = 'board-images'
     group by 1
     order by 3 desc, 1;
end $$;

-- One page of files, newest first (keyset: pass the last row's created_at and name for the next page).
-- p_unused: files that no clue and no board uses and that are a day old (the grace for an upload the author
-- has not saved yet). p_owner_short: one author's files; then "unused" is the account-deletion rule (the
-- author's own clues do not count, and there is no grace), and a prefix that fits two authors is refused
-- because a batch delete follows.
create or replace function admin_pictures(
  p_unused boolean default false, p_owner_short text default null,
  p_after_created timestamptz default null, p_after_name text default null)
returns table (
  name text, size bigint, created_at timestamptz, owner_short text,
  boards jsonb, clues int
)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;
  if p_owner_short is not null then
    if p_owner_short !~ '^[0-9a-f]{8}$' then raise exception 'bad author id'; end if;
    if (select count(distinct (storage.foldername(o.name))[1]) from storage.objects o
         where o.bucket_id = 'board-images' and o.name like p_owner_short || '%') > 1 then
      raise exception 'author id is ambiguous';
    end if;
  end if;

  return query
    with f as (
      select o.name as fname, coalesce((o.metadata ->> 'size')::bigint, 0) as fsize, o.created_at as fcreated,
             left((storage.foldername(o.name))[1], 8) as fowner,
             (storage.foldername(o.name))[1] as folder
        from storage.objects o
       where o.bucket_id = 'board-images'
         and (p_owner_short is null or o.name like p_owner_short || '%')
         and (p_after_created is null or (o.created_at, o.name) < (p_after_created, p_after_name))
    ), u as (
      select f.*,
             coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'status', b.status)
                                        order by b.id)
                         from boards b
                        where b.status <> 'draft' and strpos(b.placements::text, f.fname) > 0), '[]') as fboards,
             (select count(*)::int from clue_bank c where c.image = f.fname) as fclues,
             (select count(*)::int from clue_bank c
               where c.image = f.fname and c.owner_id::text = f.folder) as fowner_clues
        from f
    )
    select u.fname, u.fsize, u.fcreated, u.fowner, u.fboards, u.fclues
      from u
     where not p_unused
        or (not exists (select 1 from jsonb_array_elements(u.fboards) e where e ->> 'status' <> 'removed')
            and case when p_owner_short is null
                     then u.fclues = 0 and u.fcreated < now() - interval '1 day'
                     else u.fclues = u.fowner_clues end)
     order by u.fcreated desc, u.fname desc
     limit 50;
end $$;

-- 3. taking a picture down ----------------------------------------------------
-- Published boards that use the file are removed, and the clues that carry it are deleted so it is not picked
-- again. The file itself goes through the Storage API afterwards (the delete policy below); this step can be
-- repeated if that fails. Returns how many boards and clues it changed.
create or replace function admin_take_down_picture(p_name text)
returns table (boards int, clues int)
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare nb int; nc int;
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;
  -- The name is matched inside placements: anything but an upload name could match every board.
  if p_name is null or p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$' then
    raise exception 'not a picture name';
  end if;

  with gone as (
    update boards b
       set status = 'removed', listed = false, reviewed_at = now()
     where b.status = 'published' and strpos(b.placements::text, p_name) > 0
    returning b.id, b.title
  ), logged as (
    insert into moderation_log (board_id, board_title, admin_id, action)
      select g.id, g.title, auth.uid(), 'remove' from gone g
  )
  select count(*)::int into nb from gone;

  with d as (delete from clue_bank where image = p_name returning 1)
  select count(*)::int into nc from d;

  return query select nb, nc;
end $$;

-- 4. deleting files -----------------------------------------------------------
-- Only moderators delete a file. The Storage API reads the row before it deletes it, hence the select policy.
-- Authors still cannot change or delete a file (0020).
drop policy if exists board_images_select_admin on storage.objects;
create policy board_images_select_admin on storage.objects for select to authenticated
  using (bucket_id = 'board-images' and public.is_admin());

drop policy if exists board_images_delete_admin on storage.objects;
create policy board_images_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'board-images' and public.is_admin());

-- Every deleted file is logged, whoever deletes it (admin_id is null for the dashboard).
create or replace function log_picture_removal()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  insert into moderation_log (admin_id, action, picture) values (auth.uid(), 'picture_remove', old.name);
  return old;
end $$;

drop trigger if exists board_images_removal_log on storage.objects;
create trigger board_images_removal_log after delete on storage.objects
  for each row when (old.bucket_id = 'board-images')
  execute function log_picture_removal();

-- 5. grants -------------------------------------------------------------------
revoke execute on function admin_picture_stats()                                      from public, anon;
revoke execute on function admin_pictures(boolean, text, timestamptz, text)           from public, anon;
revoke execute on function admin_take_down_picture(text)                              from public, anon;
revoke execute on function log_picture_removal()                                      from public, anon, authenticated;
grant  execute on function admin_picture_stats()                                      to authenticated;
grant  execute on function admin_pictures(boolean, text, timestamptz, text)           to authenticated;
grant  execute on function admin_take_down_picture(text)                              to authenticated;

commit;
