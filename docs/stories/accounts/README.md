# Optional accounts: stories

> **Status:** target (U1-U5 built on branch `accounts`; user checks and legal review pending, see the table below). Written 2026-12-03.
> **Authority:** this file is the intent for optional sign-in, likes and `/me` until it is split into a spec.

## Goal

A visitor may sign in with Google to keep a personal page: boards they liked and boards they published. Signing in only adds memory.

## Rules (hold in every story)

- **Anonymous stays fully supported.** Browsing, solving, sharing and joining a session never require an account, and never show a blocking sign-in prompt.
- **One account.** The same Google sign-in and Supabase client serve `/me` and `/author`. Any signed-in, non-anonymous user can already author (`is_author()`); new boards stay unlisted.
- **Names in sessions stay random.** No Google name, email or photo is shown to other players or written to a session.
- **Likes are private bookmarks.** No public counts.
- **Never add a user id to `solver_sessions`:** those rows are openly readable.
- The game page (`/b/:boardId/s/:sessionId`) gets no sign-in UI in this epic.

## Status (single source of truth for resuming)

Update this table in the same commit as the story it describes. Values: `todo`, `done <commit>`, `blocked: <reason>`.

| Story | Title | Depends on | Status |
| --- | --- | --- | --- |
| U1 | Optional sign-in in the header | none | blocked: awaiting user checks (code in f5901eb) |
| U2 | `/me` with the Published tab | U1 | done f6f5b9e |
| U3 | `board_likes` table (SQL) | none | done 7b1a241 |
| U4 | Like button and Liked tab | U2, U3 (run by user) | blocked: awaiting user checks (code in cf343aa) |
| U5 | Legal pages, account deletion, docs | U4 | blocked: awaiting legal review (code in 4d2b506) |

U1-U5 ship together: do not deploy sign-in to players before U5.

## Rules for every story

- Read first: `CLAUDE.md`, `docs/guides/testing.md`, `docs/architecture/authoring-area.md`; for SQL, `docs/guides/database-changes.md`. Check `docs/decisions/` before changing a settled design.
- Strings in Hebrew and English (`src/copy/he.js`, `en.js`); Hebrew is the source.
- e2e uses `fakeSignIn` and `stubSupabase` (`e2e/helpers/auth.js`); extend the stubs as needed. They do not test RLS.
- Finish with `npm run format`, `npm run quality`, `npm run test:e2e`. Do not mark a story done on a failing check. Do not commit unless asked.

## Before starting (user)

- Supabase: "Allow new users to sign up" is on (see `docs/specs/authoring-design.md`).
- Redirect URLs cover the production origin and `localhost` with `/**` (`docs/stories/authoring/H1-oauth-setup.md`).

---

## U1. Optional sign-in in the header

**Goal.** Visitors can sign in and out from the public pages.

**Do.**
1. Make `AuthProvider` available to the header on `/`, `/play` and `/b/:boardId`, as well as `/author` and `/me`, with one provider per page tree.
2. `signIn` returns the user to the page they started from (today it always redirects to `/author`). Signing in from the `/author` prompt must still land in `/author`.
3. Header: "Sign in with Google" when signed out; when signed in, a link to `/me` and a sign-out button. Nothing while loading, without layout shift.
4. Record the change in a new ADR: auth is no longer limited to the author routes, and the game page stays free of sign-in UI.

**Accept.**
- e2e: signed out shows the button, signed in shows the `/me` link, an `is_anonymous` session counts as signed out. Sign-out updates the header without a reload.
- The authorize request carries the current page as `redirect_to`.
- The solver page has no sign-in UI. Existing solver and author specs pass. No horizontal scroll at 320px; axe passes in both languages.
- **Needs user:** a real Google round trip from `/play` returns to `/play`; solving works signed in and signed out, with two browsers seeing each other's letters.

## U2. `/me` with the Published tab

**Goal.** A signed-in user sees the boards they published.

**Do.**
1. Add the lazy route `/me`. Signed out, it shows a sign-in prompt with a link back to `/play`.
2. Published tab: own boards (`owner_id` = user) with status `published` or `removed`, each marked listed, unlisted or taken down. A published row links to `/b/:id` and to `/author/:id`.
3. Empty state: explain publishing and link to `/author`. Drafts stay in `/author` only.
4. Add `.eq('status', 'published')` to `useListedBoards`: signed-in owners can read their own unpublished rows, so `listed` alone is not enough.

**Accept.**
- e2e: signed out, signed in with boards, empty and load error. The request filters by `owner_id` and status. The list request on `/play` filters by status and `listed`.

## U3. `board_likes` table (SQL)

**Goal.** Likes stored per user.

**Do.**
1. Write `supabase/migrations/0013_board_likes.sql`, idempotent: `user_id uuid not null default auth.uid()` (FK `auth.users`, on delete cascade), `board_id text not null` (FK `boards`, on delete cascade), `created_at timestamptz not null default now()`, primary key `(user_id, board_id)`.
2. Revoke all from `anon` and `authenticated`; grant `select`, `delete` and `insert (board_id)` to `authenticated`.
3. RLS: select and delete own rows; insert only for `is_author()`, own `user_id` and a `published` board. Wrap auth calls in `(select ...)` as in `0011`.
4. Limit likes per user (suggest 500) with a trigger like `boards_quota`, `search_path` pinned and `execute` revoked.
5. Add blocks to `supabase/tests/rls-check.sql` and update `docs/guides/database-changes.md`.

**Accept.**
- `rls-check.sql` shows: A cannot read or delete B's likes; `anon` and anonymous JWTs get nothing; liking a draft or removed board fails; a duplicate like fails.
- **Needs user:** run `0013`, then `rls-check.sql`, in the Supabase SQL editor.

## U4. Like button and Liked tab

**Goal.** Like a board and find it again.

**Do.**
1. One module (for example `src/likes.js`) is the only querier of `board_likes`. A duplicate insert counts as success.
2. Heart toggle on `/b/:boardId` and on board cards. On a card it is a sibling of the link, not inside it. Use `aria-pressed` and a label naming the board.
3. Signed out: pressing it offers sign-in without leaving the page unasked. The like is not applied automatically after sign-in.
4. Update optimistically; on failure revert and show a message.
5. Liked tab on `/me`, first by default, newest first. A board no longer readable as published is not shown.

**Accept.**
- e2e: like, unlike, failed write reverts, signed-out press, Liked tab empty and filled, a removed board absent. Signed out, no `board_likes` request is made. Axe passes; keyboard operable.

## U5. Legal pages, account deletion, docs

**Goal.** The public texts match what the site stores.

**Do.**
1. Update `/privacy`, `/terms` and `/storage` (`src/copy/legal.he.js`, `legal.en.js`) and `docs/homepage/legal.md`: players may have accounts, likes are stored, the sign-in token is no longer authors only.
2. Account deletion is by request through `/contact`. Write the operator steps in `docs/guides/`: likes and clue bank cascade with the user; boards keep their rows with `owner_id` null, so delete that user's drafts first and decide whether published boards stay.
3. Update `CLAUDE.md` (routes, auth) and `docs/architecture/`.

**Accept.**
- No legal text still says only authors sign in.
- **Needs user:** review the Hebrew and English legal texts.

---

## Out of scope (later)

- **In progress and Solved tabs:** a private table linking a user to session ids. Likely the next epic.
- Importing sessions opened before sign-in, or an anonymous browser-only list (`/my-sessions` in `docs/backlog.md`).
- Public like counts, profiles visible to others, bylines, self-service account deletion.
