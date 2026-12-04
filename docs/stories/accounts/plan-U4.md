# U4 plan: like button and Liked tab

> **Status:** target (execution plan). Intent: [README.md](README.md#u4-like-button-and-liked-tab). Read [plan.md](plan.md) first; story status lives in the README table.

## Preconditions

| Condition | Proof |
| --- | --- |
| U2 code present | `ls src/pages/me/MePage.jsx src/pages/me/PublishedTab.jsx` |
| **User ran `0013` and `rls-check.sql`** | README table shows U3 done, or the user says both passed. Live probe (env vars exported): `curl -s "$VITE_SUPABASE_URL/rest/v1/board_likes?select=board_id" -H "apikey: $VITE_SUPABASE_ANON_KEY"` returns a *permission denied* error (code `42501`). "Could not find the table" means not run: stop. The probe does not replace `rls-check.sql` |
| Baseline green | `npm run quality && npm run test:e2e` |
| Decision read | [Q13](plan.md#decisions-on-open-questions) |

## Files to read

`supabase/migrations/0013_board_likes.sql`, `src/clueBank.js` (single-querier pattern), `src/landing/BoardList.jsx` and its callers, `src/pages/BoardLandingPage.jsx`, `src/pages/me/`, `e2e/helpers/auth.js`.

## Tasks

### T1. Failing tests

Extend `stubSupabase` with a `likes` stub for `board_likes`, like the `clue_bank` one, recorded in `seen` with `table: 'board_likes'`; handlers may need to be async, to delay a reply. New `src/likes.test.js` and `e2e/likes.spec.js` (see "Acceptance"). Verify: both fail for the missing module and missing heart.

### T2. The only querier

New `src/likes.js`:

| Export | Behaviour |
| --- | --- |
| `listLikedIds()` | the caller's liked board ids |
| `listLikedBoards()` | liked boards (`id, title, rows, cols`), newest like first, inner-joined to `boards` with status `published` |
| `likeBoard(boardId)` | inserts `board_id` only; a duplicate (`23505`) is success |
| `unlikeBoard(boardId)` | deletes by `board_id`; zero rows is success |
| `isLikeLimit(error)` | the 500-likes quota (`54000`) |

RLS limits rows to the caller; the status filter is still required (an owner can read their own removed board). Verify: `npx vitest run src/likes.test.js` passes; `grep -rn "board_likes" src` matches only `likes.js` and its test.

### T3. Hook

New `src/useLikes.js`, shared by the hearts and the Liked tab.

- Signed out: **no request**. A press only opens the sign-in prompt for that board; nothing is stored, so after sign-in the heart is unliked.
- Signed in: load the ids once per user. A sign-out or user switch never shows the previous user's hearts.
- Toggle (ignored until loaded, or while that board is pending): flip optimistically; on a returned error **or** a rejection flip back, log it and show the failed or limit message for that board. A new attempt clears it.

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

Under `me`:

| Key | he | en |
| --- | --- | --- |
| `tabs.label` | `אזורים` | `Sections` |
| `tabs.liked` | `אהבתי` | `Liked` |
| `liked.empty` | `עוד לא סימנתם לוחות. לחצו על הלב ליד לוח כדי לשמור אותו כאן.` | `No liked boards yet. Press the heart next to a board to keep it here.` |
| `liked.browse` | `לרשימת הלוחות` | `Browse puzzles` |

The sign-in button uses `t.account.signIn`.

### T5. Heart component

New `src/components/LikeButton.jsx`.

- A button with `aria-pressed` and `likes.label(title)` (the label does not change with state); a decorative heart whose shape, not only colour, shows the state; at least 44x44px.
- Disabled while auth is loading, or signed in with likes not yet loaded.
- Signed-out press: an inline `role="status"` prompt with sign-in and close buttons. No navigation, no focus stealing.
- A failed toggle shows a `role="alert"` message.

### T6. Cards and board page

- `BoardList.jsx`: likes loaded once for the list; each heart is a **sibling** of the card link. A load failure is shown once above the list.
- `BoardLandingPage.jsx`: the heart among the actions, in the ready state only.
- Logical properties (RTL); no horizontal scroll at 320px. Do not touch `SessionPage.jsx`.

Verify: the like, unlike, revert and signed-out cases pass.

### T7. Tabs on `/me`

- `MePage.jsx`: ARIA tabs, **Liked first and selected by default**, with roving focus; arrow keys move and select following the visual direction (in RTL, ArrowLeft is next), plus Home and End. `PublishedTab` loses its own `h2` (the tab names it).
- New `src/pages/me/LikedTab.jsx`: loading, error (retry), empty (text and link to `/play`) and list states; each card is a link to `/b/:id` with a sibling heart. Unliking removes the card at once; a failure brings it back with the message (shown at panel level while the card is hidden). If a focused card is removed, focus moves to the panel.
- `e2e/me.spec.js`: the U2 cases now open the "Published" tab first (and use the tab name where they asserted the `h2`).

Verify: `npx playwright test e2e/me.spec.js e2e/likes.spec.js`.

## Acceptance

`src/likes.test.js` (vitest, mocked client): duplicate is no error; other errors are kept; `unlikeBoard` filters by `board_id`; `listLikedBoards` maps rows to boards and asks for status `published`, newest first; `isLikeLimit`.

`e2e/likes.spec.js`, in `en` unless stated:

| Case | Assertions |
| --- | --- |
| **README:** like on `/play` | `aria-pressed` false → true; POST body `{ board_id: 'b1' }`; URL unchanged |
| **README:** unlike on `/b/b1` | starts pressed; DELETE has `board_id=eq.b1`; ends not pressed |
| duplicate (409, `23505`) | stays pressed, no alert |
| **README:** failed write reverts (like and unlike, 500) | optimistic state seen while the reply is delayed, then reverted, with an alert |
| limit (400, `54000`) | limit message, not pressed |
| **README:** signed-out press on `/play`, `/b/b1` | prompt appears; URL and `aria-pressed` unchanged; the sign-in button's `redirect_to` is that page |
| **README:** signed out, no request (`/`, `/play`, `/b/b1`, including a press) | no `seen` entry for `board_likes` |
| **README:** keyboard operable | Tab from the card link reaches the heart; Space and Enter toggle |
| **README:** Liked tab filled | selected by default; request has `boards.status=eq.published`, `order=created_at.desc`; cards in reply order |
| **README:** Liked tab empty; load error | empty text with a `/play` link; alert |
| **README:** removed board absent | assert the request filter, and that a liked id missing from the reply shows no card |
| unlike in the tab, and a failed one | card disappears; on failure returns with an alert |
| tabs by keyboard, `he` and `en` | arrows switch tabs in the visual direction |
| **README:** axe passes (with 320px), `he` and `en` | `/`, `/play`, `/b/b1` (signed out with the prompt open; signed in), `/me` both tabs |

## Final gate

[plan.md](plan.md#final-gate-every-story).

## User-only steps

On `npm run dev` against the real project, signed in:
1. Like a board on `/play`, reload. Expected: still pressed; it is first on `/me` Liked.
2. Unlike on `/b/<id>`. Expected: gone from the tab after reload.
3. Second Google account. Expected: none of the first account's hearts.
4. Signed out: pressing a heart offers sign-in; after signing in the board is **not** liked.
5. Optional: take a liked test board down (`update boards set status = 'removed', listed = false where id = '...';`). Expected: absent from the Liked tab.

## Stop conditions

- The live probe or any real request says the table or the `boards` relationship is missing: do not work around it with a second query; ask the user to run or check `0013`.
- Stubbed tests pass but the user reports a permission error: it is a SQL problem; do not widen grants without approval.
- A wish for like counts, auto-apply after sign-in, or hearts on the game page: out of scope.
