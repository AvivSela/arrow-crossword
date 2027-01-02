# Uploaded pictures

> **Status:** current how-to.

Picture files live in the public `board-images` bucket, under `<author uid>/`. Authors can add files but cannot change or delete them, and deleting a clue or a board leaves its file. Moderators manage the files on `/admin`, in the **Pictures** tab ([ADR 0053](../adr/0053-moderators-manage-pictures.md), migration `0032`).

## Take a picture down

On `/admin`, **Pictures**: find the file (the list shows what uses it) and choose **Take down**, then confirm. One action takes down the published boards that use it, deletes the clues that carry it from the clue bank (keeping each answer for its author, [ADR 0078](../adr/0078-removed-clues-keep-their-answer.md)), and deletes the file; each board and the file get a row in `moderation_log`. If the message says the file was not deleted, press it again: the first step can be repeated.

Afterwards, check the address: `curl -sI <project-url>/storage/v1/object/public/board-images/<name>` must not answer `200`. A cached copy can last as long as the file's cache time: one hour for files the app uploads, a year for files uploaded before this app version was deployed (or from a tab still running it), and whatever the uploader chose for a file sent outside the app. Browsers that already loaded it keep their copy. A removed name is not reused, and publishing checks picture files ([ADR 0077](../adr/0077-publishing-checks-picture-files.md), migration `0037`). If the upload was deliberate, delete the account ([account deletion](account-deletion.md)).

The same steps in SQL, if `/admin` is not available: find the use with `select id, title, status from boards where placements::text like '%<name>%'` and `select id from clue_bank where image = '<name>'`, take the boards down, run the statement below, and delete the file under **Storage** (deleting its row with SQL does not delete the file). It deletes the clues and keeps their answers for their authors:

```sql
with d as (delete from clue_bank where image = '<name>' returning id, owner_id, answer)
insert into removed_clues (id, owner_id, answer) select id, owner_id, answer from d on conflict (id) do nothing;
```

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

On `/admin`, **Pictures**, tick **Unused pictures only** (files a day old or older that no clue and no board uses, drafts included) and delete them one by one, or delete one author's unused files from the author's line in the storage list. The same list in SQL:

```sql
select o.name, o.created_at from storage.objects o
 where o.bucket_id = 'board-images' and o.created_at < now() - interval '1 day'
   and not exists (select 1 from clue_bank c where c.image = o.name)
   and not exists (select 1 from boards b where b.placements::text like '%' || o.name || '%')
 order by o.name;
```

Delete the files under **Storage** in the dashboard.
