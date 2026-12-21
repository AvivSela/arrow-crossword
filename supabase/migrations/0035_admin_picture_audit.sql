-- Two gaps found testing 0032-0034 on /admin:
--
-- 1. admin_pictures returns `drafts`: how many draft boards hold the file. No titles or ids (drafts are private),
--    only the count, so the page can warn before a moderator deletes a picture an author is still working with.
--    The unused filter already skips such files (0034).
-- 2. A file deleted through the Storage API is logged with admin_id null: Storage does not run the delete as the
--    signed-in user, so auth.uid() in the trigger is empty. admin_log_picture_removals(names) lets the page name
--    the moderator after a successful delete: it fills admin_id on the null picture_remove rows of the last
--    10 minutes for files that are really gone. Best effort: a row stays null if the call is not made.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0034, and before deploying
-- the frontend that uses it. The old frontend ignores the extra column. Idempotent.
-- Re-running 0032, 0033 or 0034 restores the old admin_pictures: re-run this file after.
-- Afterwards run supabase/tests/grants-check.sql and rls-check.sql.

begin;

drop function if exists admin_pictures(boolean, text, timestamptz, text);

create function admin_pictures(
  p_unused boolean default false, p_owner_short text default null,
  p_after_created timestamptz default null, p_after_name text default null)
returns table (
  name text, size bigint, created_at timestamptz, owner_short text,
  boards jsonb, clues int, owner_name text, owner_email text, drafts int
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
             (select count(*)::int from boards b
               where b.status = 'draft' and strpos(b.placements::text, f.fname) > 0) as fdrafts,
             (select count(*)::int from clue_bank c where c.image = f.fname) as fclues,
             (select count(*)::int from clue_bank c
               where c.image = f.fname and c.owner_id::text = f.folder) as fowner_clues
        from f
    )
    select u.fname, u.fsize, u.fcreated, u.fowner, u.fboards, u.fclues,
           nullif(btrim(coalesce(au.raw_user_meta_data ->> 'full_name', au.raw_user_meta_data ->> 'name')), ''),
           nullif(btrim(au.email), ''), u.fdrafts
      from u
      left join auth.users au on au.id::text = u.folder
     where not p_unused
        or (u.fdrafts = 0
            and not exists (select 1 from jsonb_array_elements(u.fboards) e where e ->> 'status' <> 'removed')
            and case when p_owner_short is null
                     then u.fclues = 0 and u.fcreated < now() - interval '1 day'
                     else u.fclues = u.fowner_clues end)
     order by u.fcreated desc, u.fname desc
     limit 50;
end $$;

create or replace function admin_log_picture_removals(p_names text[])
returns int
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare n int;
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;
  if p_names is null or cardinality(p_names) > 500 then raise exception 'too many names'; end if;

  update moderation_log m
     set admin_id = auth.uid()
   where m.action = 'picture_remove' and m.admin_id is null
     and m.picture = any (p_names)
     and m.created_at > now() - interval '10 minutes'
     and not exists (select 1 from storage.objects o where o.bucket_id = 'board-images' and o.name = m.picture);
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function admin_pictures(boolean, text, timestamptz, text)  from public, anon;
revoke execute on function admin_log_picture_removals(text[])                from public, anon;
grant  execute on function admin_pictures(boolean, text, timestamptz, text)  to authenticated;
grant  execute on function admin_log_picture_removals(text[])                to authenticated;

commit;
