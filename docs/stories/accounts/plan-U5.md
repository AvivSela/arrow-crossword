# U5 plan: legal pages, account deletion, docs

> **Status:** target (execution plan). Intent: [README.md](README.md#u5-legal-pages-account-deletion-docs). Read [plan.md](plan.md) first; story status lives in the README table.

## Preconditions

| Condition | Proof |
| --- | --- |
| U4 code present | `ls src/likes.js src/pages/me/LikedTab.jsx` |
| U1-U4 recorded in the README table | done, or blocked only on commits or user checks |
| Baseline green | `npm run quality && npm run test:e2e` |
| Decisions read | [Q8, Q9, Q12, Q15](plan.md#decisions-on-open-questions) |

## Files to read

`src/copy/legal.he.js`, `legal.en.js`, [legal outline](../../homepage/legal.md), [copy deck](../../homepage/copy-deck.md). For behaviour to describe: `src/auth/AuthProvider.jsx`, `src/likes.js`, `src/usePlayers.js`, `src/useZoomLevel.js`, and migrations `0000`, `0002`, `0005`, `0007`, `0013`.

## Facts the texts must match (re-check in code)

- Anyone may sign in with Google; it is optional. Solving, sharing and joining need no account.
- Supabase stores for an account: email and basic Google profile (which may include name and picture address) in `auth.users`.
- Stored per account: likes (`board_likes`: board and time), and for authors, boards and the clue bank.
- Nothing links an account to a session; session names stay random; other players never see account data; likes are not public.
- Browser: `sb-…-auth-token` for anyone signed in, and `sb-…-auth-token-code-verifier` while sign-in is in progress. Draft keys only for those who author.
- Published boards carry an opaque owner id that is publicly readable (authoring-design §2, "Known leak, accepted").
- Account deletion: by request through `/contact`; no self-service. Likes, clue bank and drafts are deleted; published boards stay playable, without an owner, unless the requester asks to take them down (Q15).

## Tasks

### T1. Legal texts

Change `legal.he.js` first (source), then `legal.en.js` with the same section ids and list lengths. Keep `[REVIEW]` / `[ASSUMPTION]` tags; tag every new legal claim `[REVIEW]`.

| Place | Change |
| --- | --- |
| `privacy.collect` | New bullet for signed-in users (Google email and basic profile, sign-in token, likes). Authors bullet keeps only drafts, published boards, clue bank. Session progress stays "not linked to an account" |
| `privacy.not-collect` | First bullet: no account is **needed** to solve; solving asks for no name or email; signing in is optional |
| `privacy.basis`, `privacy.security` | One clause each: keeping your likes and boards on your account; likes are private to the account |
| `privacy.recipients` | Google: anyone who chooses to sign in |
| `privacy.retention` | Account data kept until deletion on request; likes can be removed by unliking; sessions unchanged |
| `privacy.rights` | Account deletion: write through contact from the account's address; likes, clue bank and drafts are deleted; published boards stay playable without an owner, or are taken down if you ask. Session requests still need the link |
| `terms.sessions` | Add two sentences (no new section): an account is optional, with the same age limit and deletion by request (published boards as above); new boards are unlisted until the operator lists them |
| `storage.keys` | Token and code verifier: anyone who signs in. Drafts: those who author. Add `solver:zoom:v1` (Q12) |
| `accessibility.scope` | Add `/me` to the not-covered pages (Q12) |
| `contact.sections.about` | For account deletion: the account's email address |
| `updated` | Date of this change, keeping its `[REVIEW: real effective date]` tag; same for `legalHe.updated` |

Verify: `npx playwright test e2e/landing.spec.js` passes. This returns no sign-in claim limited to authors (check any hit by reading it):
`grep -nE "authors only|only for puzzle authors|No accounts for people|מחברי תשבצים בלבד|רק למחברי|אין חשבונות" src/copy/legal.*.js`

### T2. FAQ (Q8)

Add one sentence to the "What happens to my data?" answer in `he.js`, `en.js` and `docs/homepage/copy-deck.md`. Keep the `{privacy}` token. Verify: the FAQ e2e case in `landing.spec.js` still passes (it matches that question text).

### T3. Operator guide

New `docs/guides/account-deletion.md` (with a `> **Status:** current how-to.` line), added to the `guides/` row of `docs/README.md`. Keep it short, with three SQL blocks:

1. **Find and list.** Check the request comes from the account's email (reply deadline per the privacy policy). Find the user in `auth.users` by email, case-insensitively: exactly one row, or stop. List their boards (status, listed) and count likes and clue bank entries. Save the uid and board ids.
2. **Delete drafts, before the user.** Afterwards `owner_id` is null and their boards cannot be found. Delete their draft boards, and their rows in `boards_backup_0007` if that table still exists. Published boards need no step (Q15); only if the requester asked, set them `status = 'removed', listed = false`.
3. **Delete the user** in Authentication → Users (`board_likes` and `clue_bank` cascade; remaining boards get `owner_id` null), then **verify** with the saved uid and board ids: no user, likes, clues or owned boards remain.

Close with one line: browser storage is on the user's device, provider logs follow the providers' retention, and session rows are not linked to accounts.

Verify: every table and column matches the migrations. Do not run the SQL.

### T4. Docs touch-ups

- [Legal outline](../../homepage/legal.md): update the data table only (add accounts and likes; sign-in is no longer authors only or only on `/author`; no "no solver account"). Add one line under the status line: `src/copy/legal.*.js` is the current text; the outlines below predate accounts.
- `implementation-notes.md`: a short accounts section (auth is optional and never attached to a session, `/me` and its tabs, `board_likes` and `src/likes.js` as its only querier, signed-in users must filter `boards` by `status`, links to ADR 0009 and the deletion guide); add `board_likes` to tables and RLS; drop "no auth yet". No new architecture file.
- `authoring-area.md`: `AuthProvider` now comes from `App.jsx`.
- `CLAUDE.md`, 2-3 lines: `/me`, where `AuthProvider` applies, list queries filter `status` and `listed`, `src/likes.js`.
- `docs/backlog.md` (Q9): show a message when Google sign-in returns with `?error=` (sign-up off or cancelled).
- Only when every story is done and the user steps passed: set the [epic README](README.md) status line to completed.

Verify: `grep -rnE "wraps only|wraps these|no accounts|no auth yet" CLAUDE.md docs/architecture docs/guides` has no stale hit, and new relative links resolve.

## Acceptance

| README criterion | Proof |
| --- | --- |
| No legal text still says only authors sign in | The T1 grep, the existing cases in `e2e/landing.spec.js`, user review. No new e2e case |
| Needs user: review Hebrew and English legal texts | user step 1 |

## Final gate

[plan.md](plan.md#final-gate-every-story).

## User-only steps

1. **Legal review:** `npm run dev`, open `/privacy`, `/terms`, `/storage`, `/contact` in Hebrew and English. Check each new claim and `[REVIEW]` tag, including that published boards stay after account deletion. Expected: approval or corrections.
2. **Deletion rehearsal (recommended):** with a throwaway account that has a like and a draft, follow the new guide. Expected: the verify block returns nothing.
3. **Release (all of U1-U5):** U1, U3 and U4 live checks passed; `0013` and `0014` are applied to the production project; sign-up setting per Q9; redirect URLs include the production origin `/**`. Then merge to `main` yourself, which deploys. Check sign-in on production returns to the starting page.

## Stop conditions

- A fact above does not match the code or the live setup: stop and report; never write a legal claim you could not verify.
- A legal decision not covered by Q15 is needed (age limit, retention period, lawful basis): keep the `[REVIEW]` tag and ask.
- The user asks to merge or deploy from this session: confirm the release step 3 conditions first.
