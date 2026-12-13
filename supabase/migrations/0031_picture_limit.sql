-- The limit of 200 pictures per author (0020) is also enforced when the file's row is inserted, and
-- inserts into one folder take turns (docs/adr/0045).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0030. No frontend
-- deploy is needed first. Idempotent: safe to run more than once. Re-running 0020 keeps it.
--
-- Existing files are not checked or changed. An author already at or over the limit keeps every file;
-- only a new one is refused.

begin;

-- The folder is the author's uid, taken from the name: auth.uid() is empty when Storage itself inserts
-- the row. The lock key is the one of the other per-user limits (0019, 0030).
create or replace function board_images_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare folder text := (storage.foldername(new.name))[1];
begin
  perform pg_advisory_xact_lock(hashtextextended(folder, 0));
  -- the new row is already in the table, so it is left out
  if (select count(*) from storage.objects
       where bucket_id = 'board-images' and (storage.foldername(name))[1] = folder and name <> new.name) >= 200 then
    raise exception 'picture limit reached (200)' using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function board_images_quota() from public, anon, authenticated;

-- After the insert: the access rules have been checked by then, so the trigger runs only for a row the
-- caller may write, and it does not run when a stored file is written again.
drop trigger if exists board_images_quota_insert on storage.objects;
create trigger board_images_quota_insert after insert on storage.objects
  for each row when (new.bucket_id = 'board-images')
  execute function board_images_quota();

commit;
