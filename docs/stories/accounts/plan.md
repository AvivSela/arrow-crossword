# Optional accounts: execution plan

> **Status:** target (execution plan, written 2026-12-03). The intent is [README.md](README.md) and it wins over every plan file. Story status lives only in the [README status table](README.md#status-single-source-of-truth-for-resuming).

## Files

| Plan | Story |
| --- | --- |
| [plan-U1.md](plan-U1.md) | Optional sign-in in the header |
| [plan-U2.md](plan-U2.md) | `/me` with the Published tab |
| [plan-U3.md](plan-U3.md) | `board_likes` table (SQL) |
| [plan-U4.md](plan-U4.md) | Like button and Liked tab |
| [plan-U5.md](plan-U5.md) | Legal pages, account deletion, docs |

## Order and dependencies

1. **U1** (no dependency).
2. **U3** (no dependency). Do it early so the user can run the SQL while U2 is built.
3. **U2** (needs U1).
4. **User gate:** `0013` and `rls-check.sql` run in the SQL editor (U3, user steps).
5. **U4** (needs U2, U3 and the user gate).
6. **U5** (needs U4).

U1-U5 ship together. **A push to `main` deploys** (`.github/workflows/deploy-docker-host.yml`), so nothing from this epic may reach `main` before U5 is done and the legal texts are reviewed (Q1).

## How to resume

1. Read this file, then the README status table. Take the first story in the order above whose status is not `done <commit>`.
2. Run `git branch --show-current`, `git status` and `git log --oneline -10`. Uncommitted work may belong to the story in progress.
3. Run the preconditions of that story's plan. Within a plan, check each task's "Verify" in order; continue at the first one that fails.
4. A `blocked: <reason>` status: check whether the reason still holds before doing anything else.

## Rules for every task

- Before a story, read `CLAUDE.md`, [testing guide](../../guides/testing.md), [authoring area](../../architecture/authoring-area.md), [decisions](../../decisions/README.md) and the plan's "Files to read". For SQL, also [database changes](../../guides/database-changes.md).
- The epic rules in [README.md](README.md#rules-hold-in-every-story) hold in every task.
- Never apply SQL, deploy, push, merge, or change a Supabase or Google dashboard. Never commit unless the user asks.
- Never mark a story `done` on a failing check or with an unmet "needs user" criterion. Use `blocked: <reason>` (Q2).
- Do not add scope. If the code differs from the plan, or a choice is not covered, check the decisions below; if still unclear, stop and ask.
- Write the failing test first where the plan says so, and see it fail for the expected reason.
- All visible strings in Hebrew and English; Hebrew is the source. Public pages use `src/copy/he.js` / `en.js`.
- Public pages must not import from `src/pages/author/` or `src/copy/author.*` (it would pull author code into the main bundle).
- `npm run lint` must report 0 errors **and 0 warnings**. Watch `react-hooks/set-state-in-effect`: set state in promise callbacks or derive it, not synchronously in an effect body.
- New files are marked "new" in the plans. Everything else named there existed on 2026-12-03.

## Final gate (every story)

```
npm run format
npm run quality
npm run test:e2e
```

All three must pass. Port 5199 must be free; `npx playwright install chromium` once per machine. Check `git diff --stat` after `format` for unrelated files.

## What the code looks like today (checked 2026-12-03)

**Redirect.** `src/auth/AuthProvider.jsx` fixes `redirectTo` to `origin + '/author'`. U1 changes it. `src/supabaseClient.js` uses PKCE and supabase-js picks up `?code=` on any page, since the client is in the main bundle. auth-js 2.118 only appends to `redirect_to` under an experimental flag that is off.

**Signed-in solving (`authenticated` role).** In the repo SQL, nothing blocks it:
- `solver_sessions` policies ("Anon can read solver sessions", "Anon can create solver sessions") have no `TO` clause, so they apply to every role. There is no revoke on the table, so Supabase's default grants stand.
- `set_cell`, `set_pencil_cell`, `set_checked_cells`, `mark_completed` are granted to `anon, authenticated` (`supabase/migrations/0000_base_schema.sql`).
- `boards` grants `select` to both roles (`0002`).
- Caveat: `0000` was never compared with the live database. U1 has a read-only user query for that, plus the two-browser check.

**Bundle.** `npm run build` baseline: main JS 432.60 kB (127.41 kB gzip), CSS 23.78 kB, `AuthorRoutes` 51.33 kB. supabase-js (with auth) is already in the main bundle, so moving `AuthProvider` and a header control there should add only a few kB. `/me` stays a lazy chunk.

**Queries on `boards`.** Signed-in users also read their own drafts and removed boards (`boards_read_own`).

| Query | Filter today | Relies on RLS alone? |
| --- | --- | --- |
| `src/useListedBoards.js` list | `listed = true` | **Yes**: add `status = 'published'` (U2) |
| `src/pages/BoardLandingPage.jsx` | `id`, `status = 'published'` | No |
| `src/useSessionState.js` | `id`, `status = 'published'` | No |
| `src/pages/author/MyBoardsPage.jsx` list | `owner_id` | No (all own statuses wanted) |
| `MyBoardsPage.jsx` insert / delete | delete by `id` | Yes, intended: writes are enforced by RLS |
| `src/pages/author/DraftEditorPage.jsx` load, re-read, autosave | `id` | Yes: another author's published board opens read-only (Q11) |
| `src/pages/author/boardActions.js` `forkBoard` | `id` | Yes, intended: public rows are forkable |
| `scripts/*.mjs`, `supabase-keepalive.yml` | anon key | Anon only sees published |

Non-browser writes go through `publish_board` and `refresh_snapshot`, which check the owner themselves.

## User-only steps, in order

| When | Step | Details |
| --- | --- | --- |
| Before U1 | Create a working branch (Q1) | `git switch -c accounts` |
| Before U1 live check | Supabase "Allow new users to sign up" on; redirect URLs cover production and `localhost` with `/**` | [H1](../authoring/H1-oauth-setup.md), Q9 |
| After U1 | SQL check of live grants; real Google round trip; two browsers | [plan-U1](plan-U1.md#user-only-steps) |
| After U3 | Run `0013`, then `rls-check.sql` | [plan-U3](plan-U3.md#user-only-steps) |
| After U4 | Live like / unlike check | [plan-U4](plan-U4.md#user-only-steps) |
| After U5 | Legal review (Hebrew and English), then merge and deploy | [plan-U5](plan-U5.md#user-only-steps) |

## Decisions on open questions

On 2026-12-03 the user accepted every recommendation below. These are decisions; do not ask again. This settles no later push or merge: those stay user steps. A new question not covered here still means stop and ask.

| # | Story | Question | Decision |
| --- | --- | --- | --- |
| Q1 | U1 | "Ship together", but every push to `main` deploys. | Do all work on a branch `accounts`; merge to `main` only after U5 and the legal review. |
| Q2 | U1 | Status is `done <commit>` and "same commit", but agents don't commit unasked and a commit can't contain its own hash. | Until the user commits and user checks pass, write `blocked: awaiting <what>`. After the story commit, record `done <hash>` in a small follow-up commit, when asked to commit. |
| Q3 | U1 | "Existing author specs pass", but a header button duplicates "Sign in with Google" (author prompt) and "Sign out" (`MyBoardsPage`), so `e2e/author-auth.spec.js` and `author-pages.spec.js` fail Playwright strict mode. | Keep both buttons and scope those locators to `page.getByRole('main')`. No assertion is weakened. |
| Q4 | U3 | README item 3 says "select and delete own rows" and names `is_author()` only for insert; acceptance says anonymous JWTs get nothing. | Require `is_author()` in all three policies (as `clue_bank` does). It satisfies both readings. |
| Q5 | U2 | "A published row links to `/b/:id` and `/author/:id`". What about taken-down rows? | No links: title and "taken down" mark only (`/b/:id` would be not-found). |
| Q6 | U1 | Which header pages show the account control? README names `/`, `/play`, `/b/:boardId`, `/author`, `/me`. | Only those (all `/author/*`). Not legal, contact, not-found or the game page. |
| Q7 | U1 | [authoring-design](../../specs/authoring-design.md) §1 says `AuthProvider` wraps only author routes and redirects to `/author`; specs outrank stories. | ADR 0009 supersedes it; add one line in §1 pointing to the ADR. |
| Q8 | U5 | The FAQ "What happens to my data?" (`src/copy/he.js`, `en.js`) says almost nothing is stored: random name and board state. Not listed in U5. | Add one sentence about optional accounts and likes (also `docs/homepage/copy-deck.md`). |
| Q9 | U1 | The README needs sign-up on; H1 left that toggle as a human decision. With it off, or if Google sign-in is cancelled, the user returns with `?error=` and sees no message. Turning it on also lets anyone author. | Turn it on only at release (for testing, use existing accounts). No error message in this epic; U5 adds it to the backlog. |
| Q10 | U1 | The header puts "Sign out" on the draft editor too; unsaved edits then cannot reach the server. `signOut` also ends sessions on all devices (library default). | Accept both: edits stay in `author:draft:<id>` and are offered on return. Check once by hand. |
| Q11 | none | `DraftEditorPage` shows another author's published board read-only at `/author/:id` (RLS only). Public data, not new. | Leave it; out of scope. |
| Q12 | U5 | Related text gaps: the accessibility statement doesn't mention `/me`; `robots.txt` doesn't disallow `/me`; `/storage` already omits `solver:zoom:v1`. | Add `solver:zoom:v1` and name `/me` among the not-covered pages in U5; skip `robots.txt` unless asked. |
| Q13 | U4 | "Board cards": do Published tab rows get a heart? | No: hearts on `BoardList` cards, `/b/:boardId` and Liked tab cards only. |
| Q14 | U1 | At 320px the header cannot fit logo, language, sign-in and "Play now" on one line. | Below 640px the account control gets its own fixed-height row (taller sticky header on phones). Addendum 2026-12-03 (user): on `/` only, which also has the section links, it keeps that row up to 879px and is inline from 880px. |
