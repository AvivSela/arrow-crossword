-- Picture clues: boards.images and the storage bucket their files live in.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0019_clue_bank_quota.sql, and before deploying the frontend that writes the column.
-- Idempotent: safe to run more than once. Re-run it after re-running 0002 (whose
-- revoke drops the column grants), 0015 or 0016 (which restore an older admin_boards()).
--
-- Depends on is_author() from 0002, on the admin tables and is_admin() from 0015 and on
-- boards.description from 0016.

begin;

-- 1. boards.images ------------------------------------------------------------
-- [{ "r": 0, "c": 0, "src": "<uid>/<uuid>.webp", "alt": "..." }], (r, c) being the top-left
-- cell of a 2x2 picture. The geometry itself is checked by the editor only, like placements.
alter table boards add column if not exists images jsonb not null default '[]';

alter table boards drop constraint if exists boards_images_check;
alter table boards add  constraint boards_images_check check (
      jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 6
  and octet_length(images::text) <= 4000
);

grant insert (images), update (images) on boards to authenticated;

-- 2. admin_boards -------------------------------------------------------------
-- As in 0016, plus `images`. The return type changes, so drop first.
drop function if exists admin_boards();

create function admin_boards()
returns table (
  id text, title text, description text, rows int, cols int, status text, listed boolean,
  published_at timestamptz, reviewed_at timestamptz, updated_at timestamptz,
  placements jsonb, images jsonb, owner_short text
)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;

  return query
    select b.id, b.title, b.description, b.rows, b.cols, b.status, b.listed,
           b.published_at, b.reviewed_at, b.updated_at,
           b.placements, b.images, left(b.owner_id::text, 8)
      from boards b
     where b.status <> 'draft'
     order by (b.status = 'published' and b.reviewed_at is null) desc,
              case when b.status = 'published' and b.reviewed_at is null then b.published_at end,
              b.published_at desc nulls last,
              b.id;
end $$;

revoke execute on function admin_boards() from public, anon;
grant  execute on function admin_boards() to authenticated;

-- 3. Storage ------------------------------------------------------------------
-- A public bucket: anyone with a file's URL can read it. There is no update or delete
-- policy, so a picture cannot be swapped after its board was published and reviewed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('board-images', 'board-images', true, 307200, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- At most 200 files per author. Definer, so the count does not depend on a select policy.
-- Race-tolerant, like the board quota.
create or replace function board_images_under_quota()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select count(*) < 200 from storage.objects
   where bucket_id = 'board-images' and (storage.foldername(name))[1] = auth.uid()::text
$$;
revoke execute on function board_images_under_quota() from public, anon;
grant  execute on function board_images_under_quota() to authenticated;

drop policy if exists board_images_insert_own on storage.objects;
create policy board_images_insert_own on storage.objects for insert to authenticated
  with check (
        bucket_id = 'board-images'
    and public.is_author()
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.board_images_under_quota()
  );

commit;
