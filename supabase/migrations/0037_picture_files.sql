-- Publishing checks picture files, and removed picture names are not reused
-- (docs/adr/0077-publishing-checks-picture-files.md).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0036. No frontend
-- deploy is needed first. Idempotent: safe to run more than once.
--
-- Depends on moderation_log.picture from 0032. The last step is a report and changes nothing.

begin;

-- 1. publishing ---------------------------------------------------------------
-- p<n> is the placement's position, as publish_board numbers them.
create or replace function boards_picture_files()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare missing text;
begin
  select string_agg('p' || t.ord, ' ' order by t.ord) into missing
    from jsonb_array_elements(new.placements) with ordinality t(e, ord)
   where t.e -> 'snapshot' ->> 'image' is not null
     and not exists (select 1 from storage.objects o
                      where o.bucket_id = 'board-images' and o.name = t.e -> 'snapshot' ->> 'image');
  if missing is not null then
    raise exception 'invalid board: picture-missing: %', missing;
  end if;
  return new;
end $$;
revoke execute on function boards_picture_files() from public, anon, authenticated;

drop trigger if exists boards_picture_files on boards;
create trigger boards_picture_files before update on boards
  for each row when (old.status = 'draft' and new.status = 'published')
  execute function boards_picture_files();

-- 2. removed names ------------------------------------------------------------
create index if not exists moderation_log_picture_idx on moderation_log (picture) where action = 'picture_remove';

create or replace function board_images_removed_name()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from moderation_log where action = 'picture_remove' and picture = new.name) then
    raise exception 'removed names are not reused' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function board_images_removed_name() from public, anon, authenticated;

-- After the insert, as the picture limit (0031): the access rules have been checked by then.
drop trigger if exists board_images_removed_name_insert on storage.objects;
create trigger board_images_removed_name_insert after insert on storage.objects
  for each row when (new.bucket_id = 'board-images')
  execute function board_images_removed_name();

commit;

-- 3. report (nothing is changed; no rows means nothing to look at) --------------
select 'published board, picture file missing' as finding, b.id, e -> 'snapshot' ->> 'image' as picture
  from boards b cross join lateral jsonb_array_elements(b.placements) e
 where b.status = 'published' and e -> 'snapshot' ->> 'image' is not null
   and not exists (select 1 from storage.objects o
                    where o.bucket_id = 'board-images' and o.name = e -> 'snapshot' ->> 'image')
union all
select 'removed name that has a file', null, o.name
  from storage.objects o
 where o.bucket_id = 'board-images'
   and exists (select 1 from moderation_log m where m.action = 'picture_remove' and m.picture = o.name)
union all
select 'clue in a bank, picture file missing', c.id::text, c.image
  from clue_bank c
 where c.image is not null
   and not exists (select 1 from storage.objects o where o.bucket_id = 'board-images' and o.name = c.image)
 order by 1, 2, 3;
