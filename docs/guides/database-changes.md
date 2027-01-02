# Database changes

> **Status:** current how-to.

There is no Supabase CLI or migration runner ([ADR 0004](../adr/0004-sql-applied-by-hand.md)). Write schema or board changes as a file and run it by hand in the Supabase SQL editor; the anon key can't apply it. For what to check afterwards, see [SQL and merge order](#sql-and-merge-order) and [testing](testing.md).

## Folders

| Folder | Contents |
| --- | --- |
| `supabase/migrations/` | Numbered files, run in number order |
| `supabase/boards/` | One-off board scripts; use them as templates. `boards` has no anon write policy, so the app can't do this |
| `supabase/history/` | The original session scripts, now included in `0000` |
| `supabase/tests/` | SQL checks to paste into the same editor: `rls-check.sql` after a policy change, `grants-check.sql` after a change to grants or functions, `access-check.sql` to review accounts and moderators, `security-definer-check.sql` after adding a function, table, policy, cron job or sign-in provider |

## SQL and merge order

Merging to `main` publishes the frontend once CI passes and the owner approves the deploy ([deploy](deploy.md)); SQL never runs by itself. So:

- **Code that depends on a migration:** run the migration on production, and its checks, **before** merging. The migration must keep the deployed code working.
- **SQL that removes or tightens something the deployed code uses:** run it **after** the code that stops using it is deployed. `0018` is such a case: `0017` runs before the frontend that calls `get_session`, `0018` after it.
- Rolling the frontend back does not undo SQL, so keep the previous version working too.
- Say in the pull request which migration it needs and whether it runs before the merge or after the deploy.

Checks to re-run: `rls-check.sql` after a policy change, `grants-check.sql` after a change to grants or functions, `board-structure-check.sql` after a change to `publish_board`, `security-definer-check.sql` after adding a function, table, policy, cron job or sign-in provider (all in `supabase/tests/`).

A new project is different: run every migration before the first deploy ([below](#a-new-project)).

## A new project

Turn off "Automatically expose new tables", run every migration in number order, open one Realtime client connection (Realtime, Inspector), then `tests/rls-check.sql`, `tests/board-structure-check.sql`, `tests/grants-check.sql`, `tests/security-definer-check.sql` and the Security Advisor. Without the Realtime connection first, `rls-check.sql` fails with "expected one state broadcast, found 0".

Then, as needed:

1. **A sample puzzle:** run `supabase/boards/add_board_4_6x6.sql`, the board script that shows on `/play`.
2. **Sign-in:** create a Google OAuth client with the callback URL Supabase shows, enable the Google provider (Authentication, Providers), and add the site's origin with `/**` to the redirect URLs (Authentication, URL Configuration); locally that is `http://localhost:5173/**`.
3. **Close sign-up:** sign in once, then turn "Allow new users to sign up" off ([operator queries](#operator-queries)).
4. **`/admin`:** add yourself to `admins` ([operator queries](#operator-queries)).

## Migrations

| File | What it does | Notes |
| --- | --- | --- |
| `0000_base_schema` | Rebuilds `boards`, `solver_sessions` and the solver RPCs on a fresh project | Columns compared with the live schema on 2026-11-01; constraints, policies, indexes and function bodies were not. Re-running it reopens session reads: re-run `0017`, `0018` and `0022` |
| `0001_create_clue_bank` | Original clue bank | Open read; superseded by `0005` |
| `0002_boards_authoring` | Ownership, limits, grants, RLS, quota | Its 15x15 limit is superseded by `0004`. Re-running it fails once a board is larger than that; otherwise re-run `0004`, `0011`, `0016`, `0020`, `0024` and `0030` |
| `0003_publish_board` | `publish_board` | Function replaced by `0006` and `0008`. Re-running it requires re-running `0008` |
| `0004_raise_max_board_size` | 21x21 limit | |
| `0005_clue_bank_owner` | Private per-author bank, immutable answer, unique per owner | Read its header first if the bank has rows |
| `0006_publish_board_bank` | Publish resolves `clueId` from the caller's bank | Re-running it requires re-running `0008` |
| `0007_drafts_to_bank` | One-off conversion of inline drafts | Creates `boards_backup_0007`, which `0028` drops. `tests/drafts-to-bank-check.sql` needs it, so it is not a routine check |
| `0008_publish_board_bank_only` | Every placement needs a resolvable `clueId` | |
| `0009_refresh_snapshot` | Owner refreshes one published clue's text | Re-running it requires re-running `0015` |
| `0010_lint_hardening` | Clears database linter warnings | |
| `0011_rls_initplan` | Evaluates `auth.uid()` once per query in owner policies | Re-run after re-running `0002` or `0005` |
| `0012_answer_spaces` | Spaces in answers; `length` counts letters | Re-run after re-running `0005` |
| `0013_board_likes` | `board_likes`, RLS, 500-like limit | Re-running it requires re-running `0030` |
| `0014_likes_follow_publication` | Deletes likes when a board stops being published | |
| `0015_admin` | Moderation: `reviewed_at`, `admins`, `moderation_log`, admin functions | Re-run after re-running `0009`; then re-run `0016`, `0020`, `0024` and `0030` |
| `0016_board_description` | `description` and `set_board_text` | Run before deploying a frontend that reads the column. Re-run after re-running `0002` or `0015`; then re-run `0020` and `0024` |
| `0017_session_rpc_broadcast` | `get_session`, change broadcast, stricter session inserts | Run **before** deploying the frontend that calls `get_session`. Re-running it requires re-running `0022` |
| `0018_close_session_reads` | Removes direct select, update and delete on sessions | Run **after** that deploy; tabs on the old frontend need a reload |
| `0019_clue_bank_quota` | 10,000 clues per author, archived ones included | No frontend deploy needed; rows already over the limit are kept |
| `0020_board_images` | `boards.images`, the `board-images` bucket and its upload policy | Run **before** deploying. Re-run after re-running `0002`, `0015` or `0016`; `0024` then drops `boards.images` again |
| `0021_picture_definitions` | `clue_bank.image` and picture clues in `publish_board` | Run **before** deploying. Stops if a board has `boards.images` (skipped once `0024` dropped it). Re-run after re-running `0008`, `0009` or `0019`. Once a picture clue exists, `0005` and `0012` must not be re-run |
| `0022_session_search_path` | `pg_temp` last in the `search_path` of the session functions | No frontend deploy needed. Re-run after re-running `0000` or `0017` |
| `0023_session_write_limits` | Session writes accept only a Hebrew letter (or empty) and a key inside the board's grid; bounded `set_checked_cells` arrays | No frontend deploy needed. Re-running `0000` restores the old bodies: re-run it after. A Latin letter is accepted on legacy `board-<n>` and when it occurs in an answer of the board |
| `0024_drop_boards_images` | Drops `boards.images` and its check; `admin_boards()` no longer returns `images` | No frontend deploy needed. Stops if a board still has `images`. Re-running `0020` re-adds the column: re-run `0024` after |
| `0025_unlist_on_text_change` | `set_board_text` and `refresh_snapshot` also unlist the board when text changes | No frontend deploy needed. Re-run after re-running `0009`, `0015` or `0016` |
| `0026_validate_board_structure` | `publish_board` refuses a board with a bad grid, path, length or crossing; lists published boards that fail it | No frontend deploy needed. Re-run after re-running `0008`, `0009` or `0021`. Re-running it requires re-running `0030`. Check with `tests/board-structure-check.sql` |
| `0027_session_limits` | Rate limits on creating and writing sessions; `pg_cron` jobs that delete sessions idle for 90 days and old counters | No frontend deploy needed. The first expiry run deletes sessions that are already older. To lift the limits, drop the two `solver_sessions_limit_*` triggers |
| `0028_drop_boards_backup` | Drops `boards_backup_0007` | No frontend deploy needed. Deletes the pre-conversion copies of drafts for good. Re-running `0007` re-creates it: re-run `0028` after |
| `0029_session_table_grants` | `anon` and `authenticated` keep only the column inserts on `solver_sessions` | No frontend deploy needed |
| `0030_moderation_quotas_picture_checks` | `unlist` and `remove` need no current version; board and like limits lock per user; `publish_board` checks picture positions; lists published boards that fail | No frontend deploy needed. Re-run after re-running `0002`, `0013`, `0015` or `0026` |
| `0031_picture_limit` | A trigger on `storage.objects` holds the 200-picture limit at insert, one folder at a time | No frontend deploy needed. Re-running `0020` keeps it |
| `0032_admin_pictures` | Moderators manage uploaded pictures: storage use, list, take-down and delete, with every file deletion logged | Run before deploying the frontend that uses it. Re-running it restores the old picture functions: re-run `0033`, `0034`, `0035` and `0038` after |
| `0033_admin_author_names` | `admin_boards`, `admin_picture_stats` and `admin_pictures` also return `owner_name` and `owner_email`, read from `auth.users` after the moderator check | Run before the frontend deploy; the old frontend ignores the new columns. Re-running `0024` or `0032` restores the old versions. Re-running it requires re-running `0034` and `0035` |
| `0034_admin_pictures_drafts` | A picture that a draft board holds counts as in use | No frontend change. Re-running `0032` or `0033` restores the old `admin_pictures`: re-run `0034` and `0035` after |
| `0035_admin_picture_audit` | `admin_pictures` returns a `drafts` count; `admin_log_picture_removals` names the moderator on logged file deletions | Run before deploying the frontend that uses it. Re-running `0032`, `0033` or `0034` restores the old `admin_pictures`: re-run `0035` after |
| `0036_shared_reveals` | `revealed_cells` on sessions and `reveal_cell`; `set_cell` refuses to change a revealed letter | Run **before** deploying. Re-running `0000` or `0023` restores a `set_cell` without the lock: re-run it after |
| `0037_picture_files` | Publishing checks picture files, and removed picture names are not reused | No frontend deploy needed. Ends with a report: published boards and bank clues whose picture has no file, and removed names that have a file |
| `0038_removed_clues` | `removed_clues`, readable by its owner: `admin_take_down_picture` keeps the answer of each clue it deletes | Run **before** deploying. Re-running `0032` restores a take-down that keeps nothing: re-run `0033`, `0034`, `0035` and then this one |

## Operator queries

Sign-up is off ([ADR 0036](../adr/0036-sign-up-closed.md)). To open an account for a new author or moderator: turn on "Allow new users to sign up" (Authentication, sign-in settings), have them sign in with Google once, turn it off again, and run `supabase/tests/access-check.sql` to see that no one else got in.

Add a moderator (they must have signed in once; no row back means no such user):

```sql
insert into admins (user_id, note)
select id, '<who>' from auth.users where lower(email) = lower('<email>')
returning user_id;
```

Watch the database size and the sessions (the free tier allows 500 MB):

```sql
select pg_size_pretty(pg_database_size(current_database())) as database,
       pg_size_pretty(pg_total_relation_size('solver_sessions')) as sessions_size,
       count(*) as sessions,
       count(*) filter (where created_at > now() - interval '1 day') as new_today
  from solver_sessions;
select j.jobname, d.status, d.start_time, d.return_message               -- cleanup jobs
  from cron.job j join cron.job_run_details d using (jobid) order by d.start_time desc limit 10;
```

Review, list and take down are done on `/admin`. Restoring a removed board and reading `moderation_log` are done here; changes made in SQL are not logged.

```sql
update boards set status = 'published', listed = false where id = '<id>' and status = 'removed';  -- restore
select * from moderation_log order by created_at desc limit 50;
select owner_id, count(*) boards, sum(octet_length(placements::text) + octet_length(cells::text)) bytes
  from boards group by 1 order by bytes desc limit 20;                      -- storage watch
select owner_id, count(*) clues, sum(pg_column_size(c.*)) bytes
  from clue_bank c group by 1 order by bytes desc limit 20;                 -- storage watch, clue bank
```

To block a user, delete them in Authentication, Users; their boards become ownerless and locked. For a deletion request follow [account deletion](account-deletion.md).
