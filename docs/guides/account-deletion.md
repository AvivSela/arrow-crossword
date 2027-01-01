# Deleting an account on request

> **Status:** current how-to.

There is no self-service deletion: the request arrives through `/contact`, and the operator runs these steps in the Supabase dashboard (SQL editor and Authentication). Reply within the time the privacy policy states (one month). Likes, clue bank, drafts and unused pictures are deleted; published boards stay playable without an owner, unless the requester asks to take them down.

Do all four steps in one sitting.

## 1. Find the user and list their data

Check that the request comes from the account's email address. Then:

```sql
select id, email, created_at from auth.users where lower(email) = lower('<email>');
```

Exactly one row, or stop. Use its `id` as `<uid>`:

```sql
select id, title, status, listed from boards where owner_id = '<uid>' order by status, id;
select (select count(*) from board_likes where user_id = '<uid>') as likes,
       (select count(*) from clue_bank where owner_id = '<uid>') as clues;
```

The SQL editor may show only the last result, so run each query on its own. **Save the uid and the board ids.**

## 2. Delete their drafts, before deleting the user

Once the user is gone, `owner_id` is null and their boards can no longer be found.

First check whether the backup made by migration `0007` still exists (it holds copies of draft placements):

```sql
select to_regclass('public.boards_backup_0007');
```

If the result is null (the normal case once `0028` has run), skip the backup queries here and in step 4. If it is not null and the backup is no longer wanted by anyone, `drop table boards_backup_0007;` (this also removes copies of drafts the user deleted earlier). Otherwise delete this user's rows from it, together with every row whose board no longer exists (the backup has no owner column, so drafts this user deleted earlier cannot be told apart from other deleted ones):

```sql
delete from boards_backup_0007
 where id in (select id from boards where owner_id = '<uid>')
    or id not in (select id from boards);
```

Then delete the drafts. A session row blocks deleting its board (the foreign key has no cascade), so any sessions on a draft go first:

```sql
begin;
delete from solver_sessions
 where board_id in (select id from boards where owner_id = '<uid>' and status = 'draft');
delete from boards where owner_id = '<uid>' and status = 'draft';
commit;
```

Published and removed boards need no step. **Only if the requester asked** to take published boards down:

```sql
update boards set status = 'removed', listed = false
 where owner_id = '<uid>' and status = 'published';
```

`moderation_log` keeps the titles of moderated boards. For every requester who owns boards, if the request covers titles, check it now, while `owner_id` still identifies them:

```sql
select board_id, board_title, action, created_at from moderation_log
 where board_id in (select id from boards where owner_id = '<uid>') order by created_at;
```

A board taken down here in SQL cannot be restored from `/admin`.

If the requester was a moderator, deleting the user (step 4) also removes their `admins` row. Their rows in `moderation_log` stay with `admin_id` null.

## 3. Delete their pictures that nothing else uses

Copies of a board use the original author's files, so only files with no other use go. After step 2, on `/admin`, **Pictures**: find the author in the storage list (after step 2 the account is gone, so the row shows the first 8 characters of `<uid>`; before that it shows the name or email, with the 8 characters beside it) and choose **Delete unused pictures of …**. It shows how many files and how much space, and deletes them after you confirm; the files are logged in `moderation_log`. A file that a clue of another author or a board that is not taken down still uses stays.

Without `/admin`, the same list in SQL (an author can have up to 200 files; remove the editor's row limit):

```sql
select o.name from storage.objects o
 where o.bucket_id = 'board-images' and o.name like '<uid>/%'
   and not exists (select 1 from clue_bank c where c.image = o.name and c.owner_id is distinct from '<uid>')
   and not exists (select 1 from boards b
                    where b.status <> 'removed' and b.placements::text like '%' || o.name || '%')
 order by o.name;
```

Delete the listed files in the dashboard, under **Storage**, `board-images` ([pictures](pictures.md)). Deleting rows with SQL does not delete the files.

Each deleted file leaves a `moderation_log` row whose `picture` is the file name, which starts with `<uid>`. Those rows go after the user is deleted (step 4).

## 4. Delete the user, then verify

In **Authentication → Users**, delete the user. Supabase may refuse to delete a user who still owns files (those kept in step 3). If it does, release them and delete again:

```sql
update storage.objects set owner = null, owner_id = null
 where bucket_id = 'board-images' and name like '<uid>/%';
```

Their `board_likes`, `clue_bank` and `removed_clues` rows are deleted with them (cascade); their remaining boards get `owner_id` null.

Then remove the log rows of the files deleted in step 3: `delete from moderation_log where picture like '<uid>/%';`

```sql
select (select count(*) from auth.users  where id = '<uid>')       as users,
       (select count(*) from board_likes where user_id = '<uid>')  as likes,
       (select count(*) from clue_bank   where owner_id = '<uid>') as clues,
       (select count(*) from boards      where owner_id = '<uid>') as owned_boards,
       (select count(*) from boards      where owner_id is null and status = 'draft') as ownerless_drafts;
```

All five should be 0. An ownerless draft means one was missed (for example, created between steps 2 and 4): compare its id and content with the request before deleting it.

If you kept the backup table, also check that it holds no copy of a deleted draft (should be 0):

```sql
select count(*) from boards_backup_0007 where id not in (select id from boards);
```

Not covered here: browser storage is on the user's device, provider logs follow the providers' retention, and session rows are not linked to accounts.
