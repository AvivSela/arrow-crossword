-- /admin shows who wrote each board and picture: display name, else email, else the short id. The three
-- moderator functions below return owner_name and owner_email, read from auth.users inside the function
-- after the is_admin() check, so only a moderator ever gets them.
--
-- The display name is the sign-in provider's name (raw_user_meta_data full_name, else name); blank counts as none.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0032, and before
-- deploying the frontend that uses it. The old frontend ignores the extra columns. Idempotent.
-- Re-running 0024 or 0032 restores the old versions: re-run this file after.
-- Afterwards run supabase/tests/grants-check.sql.

begin;

drop function if exists admin_boards();

create function admin_boards()
returns table (
  id text, title text, description text, rows int, cols int, status text, listed boolean,
  published_at timestamptz, reviewed_at timestamptz, updated_at timestamptz,
  placements jsonb, owner_short text, owner_name text, owner_email text
)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;

  return query
    select b.id, b.title, b.description, b.rows, b.cols, b.status, b.listed,
           b.published_at, b.reviewed_at, b.updated_at,
           b.placements, left(b.owner_id::text, 8),
           nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')), ''),
           nullif(btrim(u.email), '')
      from boards b
      left join auth.users u on u.id = b.owner_id
     where b.status <> 'draft'
     order by (b.status = 'published' and b.reviewed_at is null) desc,
              case when b.status = 'published' and b.reviewed_at is null then b.published_at end,
              b.published_at desc nulls last,
              b.id;
end $$;

drop function if exists admin_picture_stats();

create function admin_picture_stats()
returns table (owner_short text, pictures bigint, bytes bigint, owner_name text, owner_email text)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;

  return query
    select left(g.folder, 8), g.n, g.total,
           nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')), ''),
           nullif(btrim(u.email), '')
      from (select (storage.foldername(o.name))[1] as folder,
                   count(*) as n,
                   coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0)), 0)::bigint as total
              from storage.objects o
             where o.bucket_id = 'board-images'
             group by 1) g
      left join auth.users u on u.id::text = g.folder
     order by g.total desc, 1;
end $$;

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
        or (not exists (select 1 from jsonb_array_elements(u.fboards) e where e ->> 'status' <> 'removed')
            and case when p_owner_short is null
                     then u.fclues = 0 and u.fcreated < now() - interval '1 day'
                     else u.fclues = u.fowner_clues end)
     order by u.fcreated desc, u.fname desc
     limit 50;
end $$;

revoke execute on function admin_boards()                                    from public, anon;
revoke execute on function admin_picture_stats()                             from public, anon;
revoke execute on function admin_pictures(boolean, text, timestamptz, text)  from public, anon;
grant  execute on function admin_boards()                                    to authenticated;
grant  execute on function admin_picture_stats()                             to authenticated;
grant  execute on function admin_pictures(boolean, text, timestamptz, text)  to authenticated;

commit;
