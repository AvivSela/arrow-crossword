-- Drop boards.images: the old picture list (0020), unused since 0021 (ADR 0035).
-- Run after 0023. No frontend deploy is needed: the frontend no longer reads the column.
--
-- admin_boards() (0020) returned `images`, so it is recreated without it. Nothing in the frontend
-- reads that field. The return type changes, so the function is dropped first.
-- Re-running 0020 re-adds the column and the old admin_boards(): re-run this file after.

begin;

-- 0. Boards that still have pictures in the old format would lose them.
do $$
declare found text;
begin
  select string_agg(id || ' (' || status || ')', ', ') into found from boards where images <> '[]'::jsonb;
  if found is not null then
    raise exception 'boards with pictures in the old format: %. Nothing was changed.', found;
  end if;
exception when undefined_column then null; -- already dropped
end $$;

-- 1. admin_boards without `images` --------------------------------------------
drop function if exists admin_boards();

create function admin_boards()
returns table (
  id text, title text, description text, rows int, cols int, status text, listed boolean,
  published_at timestamptz, reviewed_at timestamptz, updated_at timestamptz,
  placements jsonb, owner_short text
)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;

  return query
    select b.id, b.title, b.description, b.rows, b.cols, b.status, b.listed,
           b.published_at, b.reviewed_at, b.updated_at,
           b.placements, left(b.owner_id::text, 8)
      from boards b
     where b.status <> 'draft'
     order by (b.status = 'published' and b.reviewed_at is null) desc,
              case when b.status = 'published' and b.reviewed_at is null then b.published_at end,
              b.published_at desc nulls last,
              b.id;
end $$;

revoke execute on function admin_boards() from public, anon;
grant  execute on function admin_boards() to authenticated;

-- 2. The column and its constraint ----------------------------------------------
alter table boards drop constraint if exists boards_images_check;
alter table boards drop column if exists images;

commit;
