# Admin page: stories (phase 1)

> **Status:** target (M1 and M2 built; live check and legal wording pending). Written 2026-12-04.
> **Authority:** [`docs/specs/admin-design.md`](../../specs/admin-design.md) wins over any story. Later phases are listed in its §8.

## Status

Update this table in the same commit as the story it describes. Values: `todo`, `done <commit>`, `blocked: <reason>`.

| Story | Type | Title | Depends on | Status |
| --- | --- | --- | --- | --- |
| M1 | agent | `0015_admin.sql` and tests | none | done 8136dbf |
| H1 | human | Run `0015`, add moderators | M1 | done 2026-12-04 (`rls-check.sql` passed) |
| M2 | agent + human | `/admin` page and docs | M1 (H1 for the live check) | blocked: awaiting live check and legal wording (code uncommitted) |

## Rules for every story

- Read first: `CLAUDE.md`, the spec, `docs/guides/testing.md`; for SQL, `docs/guides/database-changes.md`.
- e2e uses `fakeSignIn` and `stubSupabase`; it does not test RLS or function logic.
- Finish with `npm run format`, `npm run quality`, `npm run test:e2e`. Do not commit unless asked.

## M1. Migration and tests

**Do.** Write `supabase/migrations/0015_admin.sql` (idempotent) per spec §3-4. Add a block to `supabase/tests/rls-check.sql` and anon rejection checks to `scripts/rls-smoke.mjs`. Add `0015` to `docs/guides/database-changes.md`.

**Accept.** The SQL block covers: non-moderator, anon and `is_anonymous` JWT refused by both admin functions; no direct access to either table; an author cannot write `reviewed_at`; drafts never returned; each action, and one on a non-published board refused; a stale `updated_at` refused; each successful action writes one log row; `refresh_snapshot` returns a reviewed board to the queue. Running the migration twice leaves an unreviewed listed board unreviewed.

## H1. Run it

Run `0015`, then `rls-check.sql`. Add each moderator (they must have signed in once):

```sql
insert into admins (user_id, note)
select id, '<who>' from auth.users where lower(email) = lower('<email>')
returning user_id;   -- no row back means no such user
```

## M2. Page and docs

**Do.**
1. `src/admin.js`, lazy `/admin` route, copy files, the two tabs, expandable rows and actions per spec §5.
2. Update `docs/architecture/implementation-notes.md`, `CLAUDE.md` (route and one-line pointer) and `docs/guides/account-deletion.md` (a deleted moderator's log rows keep a null `admin_id`). Check the privacy and terms copy for moderation, take-down and the log. Mark ADR 0010 accepted.

**Accept.**
- e2e: signed out, non-moderator (not-found), load error, empty queue, queue and all-boards rows, request shape of each action, take-down needs the confirm, failed action shows a message, stale error offers a reload, a board with missing placement fields still expands and can be taken down.
- No admin code in the main bundle; `/admin` deep link works in the production build. No horizontal scroll at 320px; axe passes in both languages.
- **Needs user:** list a board and see it on `/play`; take it down and see its page not-found. Legal wording, including whether a removal reason is required (spec §8).
