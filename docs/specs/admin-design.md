# Admin page: catalog moderation

> **Status:** current (phase 1 built 2026-12-04); §8 is target.
> **Authority:** intent for `/admin`. Replaces "Moderation: SQL editor only" in [authoring-design](authoring-design.md) §5.

## 1. Scope (phase 1)

One screen where several moderators review published boards and list, unlist or take them down. Everything else is in §8.

## 2. Who

- A row in `admins (user_id, note)` makes a signed-in, non-anonymous Google user a moderator. `user_id` is the primary key and references `auth.users` on delete cascade. All moderators are equal.
- Rows are added and removed only in the SQL editor.
- The database is the only guard.

## 3. Data (migration `0015_admin.sql`)

- `boards.reviewed_at timestamptz`, null until a moderator decides. Authors cannot write it (the `boards` write grants name their columns). It is publicly readable with the row, so nothing else about a review goes on `boards`.
- When the column is first added, every listed board gets `reviewed_at = now()`. A re-run must not repeat this: it would mark edited boards as reviewed.
- `moderation_log (id, board_id, board_title, admin_id, action, created_at)`: append-only, written only by `admin_moderate`. `board_id` has no foreign key; `admin_id` references `auth.users` on delete set null. Read in the SQL editor.
- `admins` and `moderation_log`: RLS on, no policies, no grants. Supabase grants new tables and functions to `anon` and `authenticated` by default, so revoke explicitly. The linter's "RLS enabled, no policy" and "executable security definer function" notices are expected.
- No new RLS policy on `boards`; the page uses the functions below.
- `0016` adds `boards.description`, returns it from `admin_boards()`, and adds the owner's `set_board_text` ([ADR 0012](../decisions/0012-published-board-text-editable.md)), which sets `reviewed_at = null` when the title or description of a published board changes. Re-running `0015` restores the old `admin_boards()`, so re-run `0016` after it.
- `refresh_snapshot` (from `0009`) is replaced by a copy that also sets `reviewed_at = null` when the clue text actually changes. `listed` is unchanged. Re-running `0009` undoes this, so re-run `0015` after it.

### Functions

All are `security definer` with `search_path = public, pg_temp` and revoked from `public` and `anon`.

| Function | Does |
| --- | --- |
| `is_admin()` | `is_author()` and a row in `admins` |
| `admin_boards()` | raises `42501` unless `is_admin()`; returns every non-draft board, the queue first (oldest first), then the rest newest first: id, title, rows, cols, status, listed, published_at, reviewed_at, placements, updated_at, a short owner id, and since `0016` description |
| `admin_moderate(p_board_id, p_action, p_seen_updated_at)` | raises `42501` unless `is_admin()`; locks the row, refuses if `updated_at` differs from the value seen, applies the action and writes the log row in one transaction |

**Drafts are never returned.** No emails or Google names are returned.

## 4. Queue and actions

The queue is every board with `status = 'published'` and `reviewed_at is null`: newly published boards, boards whose clue text, title or description changed, and boards listed in the SQL editor without a review.

| Action | Result |
| --- | --- |
| `list` | `listed = true`, `reviewed_at = now()` |
| `unlist` | `listed = false`, `reviewed_at = now()` |
| `remove` | `status = 'removed'`, `listed = false`, `reviewed_at = now()` |

Each needs a published board; anything else, including an unknown action, is refused.

**Stale check:** the page passes back the board's `updated_at` exactly as received. Every decision, clue refresh and text change moves it, so a moderator cannot act on a board another moderator decided, or whose content changed, since it was loaded. The error is "the board changed; reload". Restoring a removed board is done in the SQL editor.

## 5. UI

- Route `/admin` (lazy chunk) inside the shared `AuthProvider`. Signed out: the sign-in prompt. Signed in but not a moderator: not-found. No link from public pages.
- Author-area frame, Hebrew (source) and English (`src/copy/admin.*.js`).
- Two tabs: **Queue** (default, oldest first, with count) and **All boards** (newest first, with status).
- A row shows title, size, owner id and state. It expands to the description and the clues and answers from `placements`, tolerating missing or wrong-typed fields.
- Published rows link to `/b/:boardId` and offer the actions. In the queue, `list` or `unlist` reads "keep listed" or "keep unlisted" when it matches the current state. Removed rows have neither link nor actions.
- On the stale error the page says so and offers a reload.
- Take-down has an inline confirm that states: the board page and session links show not-found from the next load (open tabs keep playing until reloaded), its likes are deleted for good (migration `0014`), and it can only be restored in the SQL editor.
- No grid is drawn: nothing validates geometry on the server, and a broken board must not be able to block its own take-down.
- `src/admin.js` is the only caller of the admin functions.

## 6. Security

| Attack | What stops it |
| --- | --- |
| Non-moderator calls an admin function | `is_admin()` is checked inside each one |
| Self-promotion | no grants on `admins` |
| Forging or erasing the log | no grants on `moderation_log` |
| Author marks their own board reviewed | no write grant on `reviewed_at` |
| Moderator reads private drafts | `admin_boards` excludes drafts; no RLS change |
| Hostile title or clue in the page | React text rendering, `<bdi>`; no `dangerouslySetInnerHTML` |
| Bait and switch after listing | `refresh_snapshot` and `set_board_text` return the board to the queue |
| Decision on content or a state the moderator did not see | stale check on `updated_at` |

## 7. Accepted limits

- A changed listed board stays public until reviewed, and nothing notifies moderators.
- SQL-editor changes are not logged and, apart from new listings, do not return a board to the queue.
- No paging: suits hundreds of boards. Past the API row limit the page says how many were loaded; the queue is returned first, so reviewed boards are cut before waiting ones.
- A removed board's author can still read it and publish a copy, which enters the queue unlisted. Sessions on a removed board can still be written through the API.
- Moderators should have 2-step verification on their Google accounts; the app cannot enforce it.
- Authors see "removed" without a reason.

## 8. Later phases

| Phase | Items |
| --- | --- |
| 2 | author-visible removal reason, restore button, history tab |
| 3 | grid preview, paging, catalog ordering and featuring |
| If needed | database-enforced two-factor sign-in, blocking users, blocking session writes on removed boards, notifications, stats and cleanup, managing moderators in the page |

**Check before launch:** whether a removal reason is legally required (for example under the EU Digital Services Act, if EU users are served). If so, it moves into phase 1.
