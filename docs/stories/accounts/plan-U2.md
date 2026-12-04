# U2 plan: `/me` with the Published tab

> **Status:** target (execution plan). Intent: [README.md](README.md#u2-me-with-the-published-tab). Read [plan.md](plan.md) first; story status lives in the README table.

## Preconditions

| Condition | Proof |
| --- | --- |
| U1 code present | `ls src/landing/AccountControl.jsx` |
| U1 recorded in the README table | `done <commit>`, or `blocked:` only on commit or user checks |
| Baseline green | `npm run quality && npm run test:e2e` |
| `/me` not built yet | `grep -n '"/me"' src/App.jsx` has no match |
| Decision read | [Q5](plan.md#decisions-on-open-questions) |

## Files to read

`src/App.jsx`, `src/useListedBoards.js`, `src/landing/` (page frame, `PageMessage`, `BoardList`). `src/pages/author/MyBoardsPage.jsx` shows the query and badge pattern; do **not** import from it.

## Tasks

### T1. Failing tests

New `e2e/me.spec.js` with the cases under "Acceptance". Verify: it fails because `/me` renders not-found, and the list request case fails on the missing `status` parameter.

### T2. Filter the public list

`src/useListedBoards.js` also filters `status = 'published'`; extend its comment with the reason.

Verify: `npx playwright test e2e/me.spec.js -g "list request"` passes.

### T3. Copy

Top-level key `me` in `src/copy/he.js` and `en.js`:

| Key | he | en |
| --- | --- | --- |
| `title` | `האזור שלי` | `My page` |
| `prompt` | `כדי לראות את האזור האישי צריך להתחבר.` | `Sign in to see your page.` |
| `loading` | `טוענים…` | `Loading…` |
| `published.title` | `לוחות שפרסמתי` | `Published` |
| `published.loadError` | `לא הצלחנו לטעון את הלוחות שלכם.` | `We couldn't load your boards.` |
| `published.empty` | `עוד לא פרסמתם לוחות. אפשר לבנות תשבץ באזור המחברים ולפרסם אותו, וכל מי שיקבל את הקישור יוכל לפתור.` | `You haven't published a board yet. Build a puzzle in the author area and publish it; anyone with the link can solve it.` |
| `published.create` | `לאזור המחברים` | `Go to the author area` |
| `published.listed` | `מופיע ברשימה` | `Listed` |
| `published.unlisted` | `לא מופיע ברשימה` | `Unlisted` |
| `published.removed` | `הוסר` | `Taken down` |
| `published.edit` | `פתיחה בעורך` | `Open in editor` |
| `published.editLabel(title)` | `` `פתיחה בעורך: ${title}` `` | `` `Open in editor: ${title}` `` |
| `published.untitled` | `(ללא שם)` | `(untitled)` |

Reuse `t.account.signIn`, `t.board.back` (link to `/play`) and `t.board.retry`.

Verify: both files have the same keys.

### T4. Page and route

New `src/pages/me/MePage.jsx`, lazy route `/me` **inside** the auth layout route, in the site frame with the account control.

- Auth loading: a status line. Signed out (or anonymous): the prompt, a sign-in button and a link to `/play`. Signed in: `h1` `me.title` and `PublishedTab`, keyed by user id.
- Do not import `src/pages/Message.jsx`: it reads the author copy.

Verify: `npm run build` shows a separate `MePage` chunk.

### T5. Published tab

New `src/pages/me/PublishedTab.jsx`: boards with `owner_id` = user and status `published` or `removed`, newest `published_at` first.

- Loading, error (message and retry, as `BoardList` does), empty (text and link to `/author`) and list states, under an `h2` `published.title`. U4 turns the heading into a tab, so keep page-level markup out of the component.
- Row: title (`<bdi>`, with the untitled fallback), size (`<bdi>`), one mark: taken down, listed or unlisted.
- Published row: the title links to `/b/:id`; a second link, labelled with `editLabel(title)`, goes to `/author/:id`. Removed row: no links (Q5).
- No drafts, row actions or hearts.

Verify: `npx playwright test e2e/me.spec.js` passes.

### T6. Styles

New `src/styles/me.css`, imported only by `MePage.jsx`, selectors `.me-*`. Tokens from `tokens.css`, logical properties (RTL), rows wrap at 320px, links and buttons at least 44px high.

Verify: the 320px and axe cases pass in both languages.

## Acceptance

Cases of `e2e/me.spec.js`, in `en` unless stated. Fixtures: `p1` (published, listed), `p2` (published, unlisted), `r1` (removed).

| Case | Assertions |
| --- | --- |
| **README:** signed out | heading is the prompt; `main` has the sign-in button and a link to `/play`; no `boards` request |
| signed out, redirect | the `main` button's authorize request has `redirect_to` ending `/me` |
| anonymous session | signed-out view |
| **README:** signed in with boards; filters by `owner_id` and status | params `owner_id=eq.test-user-1`, `status=in.(published,removed)`, `order=published_at.desc`; each mark on the right row; `p1` links to `/b/p1` and `/author/p1`; `r1` has no link |
| **README:** empty | empty text; link to `/author` |
| **README:** load error | alert and a retry button |
| sign out on `/me` (header) | the prompt appears; board titles are gone |
| **README:** list request on `/play` and `/` (name it "list request") | params `status=eq.published` and `listed=eq.true` |
| 320px and axe, `he` and `en` | `expectAccessible` on signed out, list and empty |
| lazy | loading `/play` requests no URL matching `/pages\/me/` |

## Final gate

[plan.md](plan.md#final-gate-every-story).

## User-only steps

None required. Optional, with the U1 live check: sign in with an account that owns a published board and open `/me`. Expected: that board with the right mark and no drafts; another account does not see it.

## Stop conditions

- A queried column is missing from the live table (the page shows the load error against the real project): do not drop the column silently.
- The user wants drafts, row actions or other tabs here: new scope.
- Making `/me` work would require importing author modules into the public bundle.
