# Uploaded pictures

> **Status:** current how-to.

Picture files live in the public `board-images` bucket, under `<author uid>/`. Authors can add files but cannot change or delete them, and deleting a clue or a board leaves its file. Run the queries in the Supabase SQL editor.

## Take a picture down

Do all the steps in one sitting. `<name>` is the object name, `<uid>/<uuid>.webp` or `.jpg`: the end of the picture's address.

1. Find what uses it:

   ```sql
   select id, title, status, listed, owner_id from boards
    where placements::text like '%<name>%' order by status, id;
   select id, owner_id, answer from clue_bank where image = '<name>';
   ```

2. Take down every published board in the list, on `/admin` or with:

   ```sql
   update boards set status = 'removed', listed = false
    where status = 'published' and placements::text like '%<name>%';
   ```

3. Delete the clues that carry it, so it is not picked again: `delete from clue_bank where image = '<name>';`
4. Delete the file in the dashboard, under **Storage**, `board-images`. Deleting its row with SQL does not delete the file.
5. Check the address: `curl -sI <project-url>/storage/v1/object/public/board-images/<name>` must not answer `200`. A cached copy can last as long as the file's cache time: one hour for files the app uploads, a year for files uploaded before this app version was deployed (or from a tab still running it), and whatever the uploader chose for a file sent outside the app. Browsers that already loaded it keep their copy. To see a file's cache time, before step 4: `select metadata->>'cacheControl' from storage.objects where name = '<name>';`
6. The name is free again after step 4, so the same author can upload to it. If the upload was deliberate, delete the account ([account deletion](account-deletion.md)).

## Check the files

The bucket trusts the type an upload declares. `/admin` warns about the pictures on published boards; to check every file, save this list to a file outside the repo (remove the editor's row limit first):

```sql
select name from storage.objects where bucket_id = 'board-images' order by created_at desc;
```

```sh
VITE_SUPABASE_URL=<project-url> node scripts/check-pictures.mjs <file>
```

Take down each file it reports as animated or not a picture.

## Clean up unused files

Files that no clue and no board uses. The day's grace leaves uploads an author has not saved yet.

```sql
select o.name, o.created_at from storage.objects o
 where o.bucket_id = 'board-images' and o.created_at < now() - interval '1 day'
   and not exists (select 1 from clue_bank c where c.image = o.name)
   and not exists (select 1 from boards b where b.placements::text like '%' || o.name || '%')
 order by o.name;
```

Delete them under **Storage** in the dashboard.
