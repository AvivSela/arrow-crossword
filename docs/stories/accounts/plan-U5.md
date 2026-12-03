# U5 plan: legal pages, account deletion, docs

> **Status:** target (execution plan). Intent: [README.md](README.md#u5-legal-pages-account-deletion-docs). Read [plan.md](plan.md) first; story status lives in the README table.

## Goal

Public texts match what the site stores, the operator can delete an account on request, and the docs describe the code.

## Preconditions

| Condition | Proof |
| --- | --- |
| U4 code present | `ls src/likes.js src/pages/me/LikedTab.jsx` |
| U1-U4 recorded in the README table | done, or blocked only on commits or user checks |
| Baseline green | `npm run quality && npm run test:e2e` |
| Decisions read | [plan.md](plan.md#decisions-on-open-questions): Q8, Q9, Q12 (all accepted) |

## Files to read

- `src/copy/legal.he.js`, `legal.en.js`, `src/pages/LegalPage.jsx`, `ContactPage.jsx`
- [legal outline](../../homepage/legal.md), [copy deck](../../homepage/copy-deck.md)
- `supabase/migrations/0000`, `0002`, `0005`, `0007`, `0013`
- `CLAUDE.md`, [docs index](../../README.md), [implementation notes](../../architecture/implementation-notes.md), [authoring area](../../architecture/authoring-area.md)
- Behaviour to describe: `src/auth/AuthProvider.jsx`, `src/likes.js`, `src/usePlayers.js`, `src/useZoomLevel.js`

## Facts the texts must match (re-check in code)

- Anyone may sign in with Google; it is optional. Solving, sharing and joining need no account.
- Supabase stores for an account: email and basic Google profile (which may include name and picture address) in `auth.users`.
- Stored per account: likes (`board_likes`: board and time), and for authors, boards and the clue bank.
- Nothing links an account to a session; session names stay random; other players never see account data; likes are not public.
- Browser: `sb-…-auth-token` for anyone signed in, and `sb-…-auth-token-code-verifier` while sign-in is in progress. Draft keys only for those who author.
- Published boards carry an opaque owner id that is publicly readable (authoring-design §2, "Known leak, accepted").
- Account deletion: by request through `/contact`; no self-service.

## Tasks

### T1. Failing test

Add to `e2e/landing.spec.js`: on `/privacy`, `/storage`, `/terms` in `he` and `en`, the new content is present (likes on privacy; the auth token not limited to authors on storage; account deletion through contact on privacy). `[REVIEW` marks still show. Verify: fails on current texts.

### T2. Legal texts

Change `legal.he.js` first (source), then `legal.en.js` with the same section ids and list lengths. Keep `[REVIEW]` / `[ASSUMPTION]` tags; tag every new legal claim `[REVIEW]`.

| Place | Change |
| --- | --- |
| `privacy.collect` | New bullet for signed-in users (Google email and basic profile, sign-in token, likes). Authors bullet keeps only drafts, published boards, clue bank. Session progress stays "not linked to an account" |
| `privacy.not-collect` | First bullet: no account is **needed** to solve; solving asks for no name or email; signing in is optional |
| `privacy.basis` | Also: keeping your likes and boards on your account |
| `privacy.recipients` | Google: anyone who chooses to sign in |
| `privacy.retention` | Account data kept until deletion on request; likes can be removed by unliking; sessions unchanged |
| `privacy.rights` | Account deletion: write from the account's address; say what happens (account, likes, clue bank, drafts deleted; published boards may stay, without an owner). Session requests still need the link |
| `privacy.security` | Likes are private to the account |
| `terms` | `sessions` or a new section `accounts`: optional account, same age limit, likes are private bookmarks, deletion by request, what happens to published boards `[REVIEW]`; new boards are unlisted until the operator lists them |
| `storage.keys` | Token and code verifier: anyone who signs in. Drafts: those who author |
| `contact.sections.about` | For account deletion: the account's email address |
| `updated` | Date of this change, keeping its `[REVIEW: real effective date]` tag; same for `legalHe.updated` |
| Q12 | `storage.keys`: `solver:zoom:v1`. `accessibility.scope`: add `/me` to the not-covered pages |

Verify: `npx playwright test e2e/landing.spec.js` passes. This returns no sign-in claim limited to authors (check any hit by reading it):
`grep -nE "authors only|only for puzzle authors|No accounts for people|מחברי תשבצים בלבד|רק למחברי|אין חשבונות" src/copy/legal.*.js`

### T3. FAQ (Q8)

Add one sentence to the "What happens to my data?" answer in `he.js`, `en.js` and `docs/homepage/copy-deck.md`. Keep the `{privacy}` token. Verify: the FAQ e2e case in `landing.spec.js` still passes (it matches that question text).

### T4. Legal outline

`docs/homepage/legal.md`: update the data table (accounts optional for anyone; likes; replace "Author sign-in … only on `/author`" and "no solver account"), privacy outline items 2-6, the browser-storage notice, the age and COPPA rows ("collects no names or contact data from solvers" is no longer true for those who sign in; "if you add accounts" has happened) `[REVIEW]`.

Verify: `grep -niE "authors only|only on .?/author|no accounts|no solver account" docs/homepage/legal.md`; every remaining hit is about drafts, not sign-in.

### T5. Operator guide

New `docs/guides/account-deletion.md` (starts with `# …` and `> **Status:** current how-to.`), and add it to the `guides/` row of `docs/README.md`. Content:

1. Verify the request comes from the account's email; reply deadline per the privacy policy.
2. SQL editor, find the user: `select id, email, created_at from auth.users where lower(email) = lower('<email>');` Exactly one row, or stop.
3. Inventory: `select id, title, status, listed from boards where owner_id = '<uid>';` plus counts from `board_likes` and `clue_bank` where `user_id` / `owner_id` is the uid.
4. **Before deleting the user** (afterwards `owner_id` is null and they cannot be found): delete drafts, `delete from boards where owner_id = '<uid>' and status = 'draft';`.
5. Decide on each published or removed board: keep (stays playable, ownerless, locked) or take down (`update boards set status = 'removed', listed = false where id = '<id>';`). Hard delete works only for a board with no `solver_sessions` rows (foreign key without cascade).
6. If `boards_backup_0007` still exists (`select to_regclass('public.boards_backup_0007');`), delete its rows for the deleted drafts, or drop the table if it is no longer wanted.
7. Authentication → Users → delete the user. `board_likes` and `clue_bank` rows cascade; kept boards get `owner_id` null.
8. Verify: the queries of steps 2-3, run with the saved uid and board ids, return no user, likes, clues or owned boards.
9. Note: browser storage is on the user's device; provider logs follow the providers' retention; session rows are not linked to accounts.

Verify: every table and column matches the migrations. Do not run the SQL.

### T6. Architecture docs and CLAUDE.md

- New `docs/architecture/accounts.md` (status `current`): provider layout route and pages with the account control, redirect behaviour, `/me` tabs and their queries, `src/likes.js` / `useLikes`, `board_likes` summary, the `boards` filters signed-in users need, links to ADR 0009 and the deletion guide.
- `implementation-notes.md`: "Tables and RLS" (now includes `board_likes`; remove "no auth yet"), "Sessions" ("there are no accounts" → accounts are optional and never attached to a session), "Routing" (`/me`).
- `authoring-area.md`: `AuthProvider` now comes from `App.jsx`.
- `docs/README.md`: add `accounts` to the architecture row.
- `docs/backlog.md` (Q9): add an item: show a message when Google sign-in returns with `?error=` (sign-up off or cancelled).
- `CLAUDE.md`, short: routes (`/me`), the `/author` bullet's "`AuthProvider` wraps only these routes, never the solver", list query filters `status` and `listed`, `src/likes.js` as the only querier, migrations `0000`-`0013`, pointer to `accounts.md`.
- When every story is done and user steps passed: set the [epic README](README.md) status line to completed (only then).

Verify: `grep -rnE "wraps only|no accounts|no auth yet" CLAUDE.md docs/architecture docs/guides` has no stale hit, no migration range still ends at `0012`, and new relative links resolve.

## Tests

| File | Cases |
| --- | --- |
| `e2e/landing.spec.js` | T1; existing legal, footer, FAQ, axe and width cases keep passing |

## Acceptance map

| README criterion | Task | Proof |
| --- | --- | --- |
| No legal text still says only authors sign in | T2, T4 | greps, T1 test, user review |
| `/privacy`, `/terms`, `/storage`, legal.md updated (Do 1) | T2, T4 | T1 test, diff |
| Deletion by request and operator steps (Do 2) | T2, T5 | guide, privacy text |
| `CLAUDE.md` and architecture updated (Do 3) | T6 | grep |
| Needs user: review Hebrew and English texts | - | user steps |

## Final gate

`npm run format`, `npm run quality`, `npm run test:e2e`.

## User-only steps

1. **Legal review:** `npm run dev`, open `/privacy`, `/terms`, `/storage`, `/contact` in Hebrew and English. Check each new claim and `[REVIEW]` tag, and decide what happens to published boards on deletion. Expected: approval or corrections.
2. **Deletion rehearsal (recommended):** with a throwaway account that has a like and a draft, follow the new guide. Expected: step 8 returns nothing.
3. **Release (all of U1-U5):** U1, U3 and U4 live checks passed; `0013` is applied to the production project; sign-up setting per Q9; redirect URLs include the production origin `/**`. Then merge to `main` yourself, which deploys. Check sign-in on production returns to the starting page.

## Stop conditions

- A fact above does not match the code or the live setup: stop and report; never write a legal claim you could not verify.
- A legal decision is needed (age limit, retention period, lawful basis, fate of published boards): keep the `[REVIEW]` tag and ask.
- The user asks to merge or deploy from this session: confirm the release step 3 conditions first.
