# 0010: Admin page for catalog moderation

> **Status:** accepted (implemented). Superseded in part by [0043](0043-unlist-and-take-down-need-no-version.md) (the version check on `unlist` and `remove`). Added to by [0053](0053-moderators-manage-pictures.md) (a pictures tab on `/admin`). Adds to [0016](0016-thin-server-authoring.md) (the moderation page).

**Context.** The authoring design ([0016](0016-thin-server-authoring.md)) left moderation to the SQL editor. There are now to be several moderators, who should not need database access.

**Decision.**
- Add `/admin` (see [architecture](../architecture.md#catalog-moderation)), kept to a small first phase. This supersedes "no admin UI".
- Moderators are rows in an `admins` table, edited only in the SQL editor.
- The page reads and writes through `security definer` functions; no new RLS policy on `boards`.
- The review queue is `boards.reviewed_at is null`; `refresh_snapshot` clears it. Decisions carry the `updated_at` the moderator saw, and are appended to a log read in SQL.
- The page lists clues and answers and draws no grid.

**Consequences.** One more migration and privileged surface to test. Restore and history stay in the SQL editor for now ([backlog](../backlog.md)).
