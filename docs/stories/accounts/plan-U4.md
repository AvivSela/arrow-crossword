# U4 plan: like button and Liked tab

> **Status:** target (execution plan). Intent: [README.md](README.md#u4-like-button-and-liked-tab). Read [plan.md](plan.md) first; story status lives in the README table.

## Goal

A heart on board cards and on `/b/:boardId`, and a Liked tab on `/me`. Likes are private; signed-out visitors cause no `board_likes` request.

## Preconditions

| Condition | Proof |
| --- | --- |
| U2 code present | `ls src/pages/me/MePage.jsx src/pages/me/PublishedTab.jsx` |
| Migration file present | `ls supabase/migrations/0013_board_likes.sql` |
| **User ran `0013` and `rls-check.sql`** | README table shows U3 done, or the user says both passed. Live probe (env vars exported): `curl -s "$VITE_SUPABASE_URL/rest/v1/board_likes?select=board_id" -H "apikey: $VITE_SUPABASE_ANON_KEY"` returns a *permission denied* error (code `42501`). "Could not find the table" means not run: stop. The probe does not replace `rls-check.sql` |
| Baseline green | `npm run quality && npm run test:e2e` |
| Decision read | [plan.md](plan.md#decisions-on-open-questions): Q13 |

## Files to read

- `supabase/migrations/0013_board_likes.sql`
- `src/landing/BoardList.jsx`, `BoardPicker.jsx`, `src/pages/BoardLandingPage.jsx`, `HomePage.jsx`
- `src/pages/me/*`, `src/auth/useAuth.js`, `src/supabaseErrors.js`, `src/clueBank.js` (single-querier pattern)
- `src/copy/he.js`, `en.js`, `src/styles/landing.css` (`.lp-boards`, `.lp-board`), `src/styles/me.css`
- `e2e/helpers/auth.js`, `a11y.js`, `e2e/me.spec.js`, `landing.spec.js`

## Tasks

### T1. Failing tests

Extend `stubSupabase` in `e2e/helpers/auth.js` with `likes = {}` (`{ GET, POST, DELETE }`) on `**/rest/v1/board_likes*`, handled like the `clue_bank` route and recorded in `seen` with `table: 'board_likes'`. Handlers may need to be async (to delay a reply): `await handler(req)`. New `src/likes.test.js` and `e2e/likes.spec.js` (see "Tests"). Verify: both fail for the missing module and missing heart.

### T2. The only querier

New `src/likes.js`, importing `supabase` from `./supabaseClient`:

| Export | Does |
| --- | --- |
| `listLikedIds()` | `from('board_likes').select('board_id')` → `{ data: string[], error }` |
| `listLikedBoards()` | `.select('created_at, boards!inner(id, title, rows, cols, status)').eq('boards.status', 'published').order('created_at', { ascending: false })` → `{ data: [{ id, title, rows, cols }], error }` |
| `likeBoard(boardId)` | `.insert({ board_id: boardId })`; an error with code `23505` returns `{ error: null }` |
| `unlikeBoard(boardId)` | `.delete().eq('board_id', boardId)`; zero rows is success |
| `isLikeLimit(error)` | `error.code === '54000'` |

RLS limits rows to the caller; the status filter is still required (an owner can read their own removed board). Verify: `npx vitest run src/likes.test.js` passes; `grep -rn "board_likes" src` matches only `likes.js` and its test.

### T3. Hook

New `src/useLikes.js`, `useLikes()` → `{ user, authLoading, liked, loadFailed, pending, error, promptFor, toggle, closePrompt }`:

- No user: **no request**; `liked` is `null`.
- Signed in: `listLikedIds()` once per user id. Keep state as `{ userId, ids }` and derive `liked` only when `userId === user.id`, so a sign-out or user switch never shows stale hearts (and no synchronous `setState` in an effect).
- `toggle(boardId)`: signed out → `promptFor = boardId`, nothing else. Signed in and `liked` loaded, id not pending → flip optimistically, call `likeBoard`/`unlikeBoard`, on a returned error **or** rejection flip back and set `error = { boardId, key: 'failed' | 'limit' }`; a new attempt clears it. Log with `console.error`.
- Nothing is stored about a signed-out press; after sign-in the heart is simply unliked.

### T4. Copy

Top-level key `likes` in `he.js` and `en.js`:

| Key | he | en |
| --- | --- | --- |
| `label(title)` | `` `לב ללוח: ${title}` `` | `` `Like ${title}` `` |
| `prompt` | `כדי לשמור לוחות שאהבתם צריך להתחבר.` | `Sign in to keep the boards you like.` |
| `close` | `לא עכשיו` | `Not now` |
| `failed` | `לא הצלחנו לשמור את השינוי. נסו שוב.` | `We couldn't save that. Try again.` |
| `limit` | `הגעתם למגבלת הלוחות השמורים (500).` | `You've reached the limit of 500 liked boards.` |
| `loadFailed` | `לא הצלחנו לטעון את הלוחות שאהבתם.` | `We couldn't load your likes.` |

And under `me`: `tabs` (`label`: `אזורים` / `Sections`; `liked`: `אהבתי` / `Liked`), `liked.empty` (`עוד לא סימנתם לוחות. לחצו על הלב ליד לוח כדי לשמור אותו כאן.` / `No liked boards yet. Press the heart next to a board to keep it here.`), `liked.browse` (`לרשימת הלוחות` / `Browse puzzles`). The sign-in button uses `t.account.signIn`.

### T5. Heart component

New `src/components/LikeButton.jsx`: `LikeButton({ boardId, title, likes, t })`.

- `<button type="button" aria-pressed={likes.liked?.has(boardId) ?? false} aria-label={t.likes.label(title)}>` with an `aria-hidden` heart (filled when pressed; shape differs, not only colour). At least 44x44px. The label does not change with state.
- `disabled` while auth is loading, or signed in with `liked` not yet loaded.
- After it: when `promptFor === boardId`, an inline `role="status"` block with `likes.prompt`, a sign-in button (`signIn` from `useAuth`) and a close button. No navigation, no focus stealing.
- When `error?.boardId === boardId`: `<p role="alert">`.

### T6. Cards and board page

- `BoardList.jsx`: call `useLikes()` once; each `li` holds the `Link.lp-board` and, **as its sibling**, `LikeButton` (pass `t`; `BoardList` currently gets only `p`, so add a `t` prop and pass it from `BoardPicker.jsx` and `HomePage.jsx`). Show `likes.loadFailed` once above the list. Both callers are inside the auth layout route.
- `BoardLandingPage.jsx`: `useLikes()` in `Landing`; in the ready state put `LikeButton` in `.lp-actions`, prompt and messages wrapping to their own line. Not in loading, missing or error states.
- CSS in `landing.css` (`.lp-like*`): row layout with logical properties; no horizontal scroll at 320px.
- Do not touch `SessionPage.jsx`.

Verify: the like, unlike, revert and signed-out cases pass.

### T7. Tabs on `/me`

- `MePage.jsx`: ARIA tabs with local state, **Liked first and selected by default**: `role="tablist"` (`aria-label`), two `role="tab"` buttons with `aria-selected`, `aria-controls`, roving `tabIndex`; arrow keys move and select (follow visual direction: in `rtl` ArrowLeft is next), Home/End; one `role="tabpanel"` with `aria-labelledby` and `tabIndex={0}`. `PublishedTab` loses its own `h2` (the tab names it).
- New `src/pages/me/LikedTab.jsx`: `listLikedBoards()` plus `useLikes()`. Loading, error (retry), empty (`liked.empty` + link to `/play`), list. Each card: link to `/b/:id` and a sibling `LikeButton`. Show only rows with `liked.has(id)`: unliking removes the card at once and a failure brings it back with the message (render the error at panel level if its card is hidden). If a focused card is removed, move focus to the panel.
- `e2e/me.spec.js`: U2 cases now click the "Published" tab first (and use the tab name where they asserted the `h2`).

Verify: `npx playwright test e2e/me.spec.js e2e/likes.spec.js`.

## Tests

`src/likes.test.js` (vitest, `vi.mock('./supabaseClient')`): `23505` → no error; another code → error kept; `unlikeBoard` filters by `board_id`; `listLikedBoards` maps rows to boards, asks for status `published` and descending `created_at`; `isLikeLimit`.

`e2e/likes.spec.js`, `en` unless stated:

| Case | Assertions |
| --- | --- |
| like on `/play` | `aria-pressed` false → true; POST body `{ board_id: 'b1' }`; URL unchanged (the heart is outside the link) |
| unlike on `/b/b1` | starts pressed from GET; DELETE has `board_id=eq.b1`; pressed false |
| duplicate (POST 409, code `23505`) | stays pressed, no alert |
| failed like and failed unlike (500) | optimistic state seen while the reply is delayed, then reverted, `role="alert"` |
| limit (400, code `54000`) | limit message, not pressed |
| signed out press on `/play`, `/b/b1` | prompt appears, URL unchanged, `aria-pressed` false; sign-in button's `redirect_to` is that page |
| signed out, `/`, `/play`, `/b/b1`, including a press | no `seen` entry with `table: 'board_likes'` |
| keyboard | Tab from the card link reaches the heart; Space and Enter toggle |
| Liked tab default, filled | tab "Liked" `aria-selected`; request has `boards.status=eq.published`, `order=created_at.desc`; cards in reply order |
| Liked tab empty; load error | empty text with `/play` link; alert |
| removed board | the stub returns only what the filtered query would; assert the request filter, and that a liked id absent from `listLikedBoards` shows no card |
| unlike in the tab; failed unlike | card disappears; on failure returns with alert |
| tabs by keyboard, `he` and `en` | arrows switch tabs in visual direction |
| 320px and axe, `he` and `en` | `/`, `/play`, `/b/b1` (signed out with prompt open; signed in), `/me` both tabs |

## Acceptance map

| README criterion | Task | Proof |
| --- | --- | --- |
| like, unlike, failed write reverts | T2, T3, T5 | those cases |
| signed-out press | T3, T5 | signed-out press |
| Liked tab empty and filled; removed board absent | T2, T7 | Liked tab and removed cases, `likes.test.js` |
| Signed out, no `board_likes` request | T3 | no-request case |
| Axe passes; keyboard operable | T5, T7 | axe, keyboard, tabs cases |
| One querier; duplicate is success (Do 1) | T2 | grep, unit and duplicate cases |
| Heart is a sibling of the link; `aria-pressed`, label names board (Do 2) | T5, T6 | like case, keyboard |

## Final gate

`npm run format`, `npm run quality`, `npm run test:e2e`.

## User-only steps

On `npm run dev` against the real project, signed in:
1. Like a board on `/play`, reload. Expected: still pressed; it is first on `/me` Liked.
2. Unlike on `/b/<id>`. Expected: gone from the tab after reload.
3. Second Google account: Expected: none of the first account's hearts.
4. Signed out: pressing a heart offers sign-in; after signing in the board is **not** liked.
5. Optional: take a liked test board down (`update boards set status = 'removed', listed = false where id = '...';`). Expected: absent from the Liked tab.

## Stop conditions

- The live probe or any real request says the table or the `boards` relationship is missing: do not work around it with a second query; ask the user to run or check `0013`.
- Stubbed tests pass but the user reports a permission error: it is a SQL problem; do not widen grants without approval.
- A wish for like counts, auto-apply after sign-in, or hearts on the game page: out of scope.
