-- A picture that a draft board holds is in use. The unused filter of admin_pictures (and so the "delete this
-- author's unused pictures" batch) skipped drafts, so an author's draft could lose its picture. The drafts are
-- still not listed under the file (boards shows no drafts); they only keep it out of the unused set.
-- This is the guide's rule (docs/guides/pictures.md: any board whose placements hold the name).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0033, before deploying
-- anything that relies on it. Same columns as 0033, so the frontend needs no change. Idempotent.
-- Re-running 0032 or 0033 restores the old admin_pictures: re-run this file after.
-- Afterwards run supabase/tests/rls-check.sql and grants-check.sql.

begin;

drop function if exists admin_pictures(boolean, text, timestamptz, text);

create function admin_pictures(
  p_unused boolean default false, p_owner_short text default null,
  p_after_created timestamptz default null, p_after_name text default null)
returns table (
  name text, size bigint, created_at timestamptz, owner_short text,
  boards jsonb, clues int, owner_name text, owner_email text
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
             exists (select 1 from boards b where b.status = 'draft' and strpos(b.placements::text, f.fname) > 0) as fdraft,
             (select count(*)::int from clue_bank c where c.image = f.fname) as fclues,
             (select count(*)::int from clue_bank c
               where c.image = f.fname and c.owner_id::text = f.folder) as fowner_clues
        from f
    )
    select u.fname, u.fsize, u.fcreated, u.fowner, u.fboards, u.fclues,
           nullif(btrim(coalesce(au.raw_user_meta_data ->> 'full_name', au.raw_user_meta_data ->> 'name')), ''),
           nullif(btrim(au.email), '')
      from u
      left join auth.users au on au.id::text = u.folder
     where not p_unused
        or (not u.fdraft
            and not exists (select 1 from jsonb_array_elements(u.fboards) e where e ->> 'status' <> 'removed')
            and case when p_owner_short is null
                     then u.fclues = 0 and u.fcreated < now() - interval '1 day'
                     else u.fclues = u.fowner_clues end)
     order by u.fcreated desc, u.fname desc
     limit 50;
end $$;

revoke execute on function admin_pictures(boolean, text, timestamptz, text)  from public, anon;
grant  execute on function admin_pictures(boolean, text, timestamptz, text)  to authenticated;

commit;
