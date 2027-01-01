# 0053: Moderators manage pictures on /admin

> **Status:** accepted. Supersedes in part [0046](0046-pictures-are-checked-at-review.md) (the operator removes bad files by hand). Adds to [0010](0010-admin-moderation-page.md) (a pictures tab on `/admin`). Adds to [0028](0028-picture-definitions.md) (moderators can delete pictures). Added to by [0077](0077-publishing-checks-picture-files.md) (removed names are not reused). Added to by [0078](0078-removed-clues-keep-their-answer.md) (a take-down keeps each deleted clue's answer for its author). Written 2026-12-20. Also ends the "no delete policy" rule of migration `0020`.

## Context

Taking a picture down, cleaning unused files and preparing an account deletion needed the SQL editor and the Storage dashboard ([pictures](../guides/pictures.md)). Deleting a `storage.objects` row does not delete the file, so the file has to go through the Storage API, which needs a policy.

## Decision

- Migration `0032` adds three moderator functions: `admin_picture_stats()` (use per author), `admin_pictures(...)` (a keyset-paged list with the boards and clues that use each file; filters for unused files and one author) and `admin_take_down_picture(name)` (takes down the published boards that use it and deletes the clues that carry it). All check `is_admin()` first.
- Moderators get a select and a delete policy on `board-images`; authors still cannot change or delete a file. `src/boardImages.js` deletes the files.
- A trigger on `storage.objects` logs every deleted file in `moderation_log` (new action `picture_remove`, new `picture` column; board columns become nullable with a check). Logging does not depend on which caller deletes.
- The take-down function accepts only upload names, because it finds boards by substring.
- "Unused" is the guide's rule: no clue, no board that is not taken down (a draft counts: migration `0034` keeps a draft's file out of the set, though the draft is not listed under it), and a day old. For one author (account deletion) the author's own clues do not count and there is no grace.

## Consequences

- The database step and the file delete are two calls: if the second fails the row stays and the same action is repeated.
- A moderator can delete any file, used or not; the unused filter is a read aid, not a guard.
- Every deleted file is logged by a trigger, but the Storage API does not run a delete as the signed-in user, so the trigger records `admin_id` null for every deletion (found testing on production). Migration `0035` adds `admin_log_picture_removals(names)`: the page calls it after a successful delete and it names the moderator on the null rows of the last 10 minutes for files that are gone. This is best effort: a row stays null if the call fails, and a dashboard deletion has none.
- `admin_pictures` returns `drafts`, the number of draft boards that hold a file (a count only; drafts stay private). The row says so and the delete confirmation warns, since the per-file delete is not blocked.
- A logged file name starts with the author's id, so account deletion also deletes those log rows ([account deletion](../guides/account-deletion.md)).
- Cached copies of a deleted file last as long as their cache time ([pictures](../guides/pictures.md)).
