# U2 plan: `/me` with the Published tab

> **Status:** target (execution plan). Intent: [README.md](README.md#u2-me-with-the-published-tab). Read [plan.md](plan.md) first; story status lives in the README table.

## Goal

A signed-in user sees at `/me` the boards they published, marked listed, unlisted or taken down. The public list stops relying on RLS to hide unpublished rows.

## Preconditions

| Condition | Proof |
| --- | --- |
| U1 code present | `ls src/landing/AccountControl.jsx && grep -n "<AuthProvider" src/App.jsx` |
| U1 recorded in the README table | `done <commit>`, or `blocked:` only on commit or user checks |
| Baseline green | `npm run quality && npm run test:e2e` |
| `/me` not built yet | `grep -n '"/me"' src/App.jsx` has no match |
| Decision read | [plan.md](plan.md#decisions-on-open-questions): Q5 |

## Files to read

- `src/App.jsx`, `src/useListedBoards.js`, `src/auth/useAuth.js`
- `src/landing/SiteShell.jsx`, `PageMessage.jsx`, `BoardList.jsx`, `src/pages/HomePage.jsx`
- `src/pages/author/MyBoardsPage.jsx` (query and badge pattern; do **not** import from it)
- `src/copy/he.js`, `en.js`, `src/styles/landing.css`, `tokens.css`
- `supabase/migrations/0002_boards_authoring.sql` (columns and policies)
- `e2e/helpers/auth.js`, `a11y.js`, `e2e/landing.spec.js`

## Tasks

### T1. Failing tests

New `e2e/me.spec.js` (see "Tests"). Verify: it fails because `/me` renders the not-found page, and the `/play` filter case fails on the missing `status` parameter.

### T2. Filter the public list

`src/useListedBoards.js`: add `.eq('status', 'published')` before `.eq('listed', true)`; extend the comment (signed-in owners can read their own unpublished rows).

Verify: `npx playwright test e2e/me.spec.js -g "list request"` passes.

### T3. Copy

Add top-level key `me` to `src/copy/he.js` and `en.js`:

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

- New `src/pages/me/MePage.jsx` (default export): `<SiteShell account>`; inside, a component using `useAuth()`:
  - `loading`: `<p role="status">{t.me.loading}</p>` in a `section.lp-intro.lp-section`;
  - no user: `<PageMessage title={t.me.prompt}>` with a sign-in button (`signIn`, class `lp-cta`) and `<Link to="/play">` (`t.board.back`). `signIn` returns to `/me` (U1);
  - user: `h1` `t.me.title`, then `<PublishedTab key={user.id} userId={user.id} t={t} />`.
- `src/App.jsx`: `const MePage = lazy(() => import('./pages/me/MePage'))`; `<Route path="/me" element={<Suspense fallback={null}><MePage /></Suspense>} />` **inside** the U1 layout route.
- Do not import `src/pages/Message.jsx`: it reads the author copy.

Verify: `npm run build` shows a separate `MePage` chunk.

### T5. Published tab

New `src/pages/me/PublishedTab.jsx`. Query, in an effect with an `active` guard and a `.catch`:

```js
supabase
  .from('boards')
  .select('id, title, status, listed, rows, cols, published_at')
  .eq('owner_id', userId)
  .in('status', ['published', 'removed'])
  .order('published_at', { ascending: false })
```

- States: loading (`role="status"`), error (`role="alert"` with `published.loadError` and a retry button doing `window.location.reload()`, as `BoardList.jsx`), empty (`published.empty` plus `<Link to="/author">`), list.
- Heading `h2` `published.title`. U4 turns the heading into a tab, so keep the component free of page-level markup beyond its own section.
- Row: title (`<bdi>`, fallback `untitled`), size in `<bdi>`, one mark: `status === 'removed'` → `removed`; else `listed` ? `listed` : `unlisted`.
- Published row: title links to `/b/${id}`; a second link to `/author/${id}` with text `edit` and `aria-label={editLabel(title)}`.
- Removed row: no links (Q5).
- No drafts, no delete or fork, no heart.

Verify: `npx playwright test e2e/me.spec.js` passes.

### T6. Styles

New `src/styles/me.css`, imported only by `MePage.jsx`, every selector starting `.me-`. Use tokens from `tokens.css`; logical properties; rows wrap at 320px; links and buttons at least 44px high.

Verify: the 320px and axe cases pass in both languages.

## Tests

`e2e/me.spec.js` (new). Fixtures: three rows (`published` listed `p1`, `published` unlisted `p2`, `removed` `r1`). Language `en` unless stated.

| Case | Assertions |
| --- | --- |
| signed out | heading is the prompt; `main` has the sign-in button and a link to `/play`; no `boards` request (`seen` empty) |
| signed out, redirect | click the `main` button with `**/auth/v1/authorize*` stubbed; `redirect_to` ends `/me` |
| anonymous session | signed-out view |
| signed in with boards | request params: `owner_id=eq.test-user-1`, `status=in.(published,removed)`, `order=published_at.desc`; the three marks on the right rows; `p1` links to `/b/p1` and `/author/p1`; `r1` has no link |
| empty | empty text; link `href="/author"` |
| load error (`status: 500`) | `role="alert"` text and a retry button |
| sign out on `/me` (header) | the prompt appears; board titles are gone |
| list request on `/play` and `/` (name it "list request") | params `status=eq.published` and `listed=eq.true` |
| 320px and axe, `he` and `en` | `expectAccessible` on signed out, list, empty |
| lazy | loading `/play` requests no URL matching `/pages\/me/` |

## Acceptance map

| README criterion | Task | Proof |
| --- | --- | --- |
| e2e: signed out, signed in with boards, empty, load error | T4, T5 | those cases |
| Request filters by `owner_id` and status | T5 | "signed in with boards" |
| `/play` list request filters by status and `listed` | T2 | "list request" |
| Lazy route; signed out shows prompt with link to `/play` (Do 1) | T4 | signed out, lazy |
| Marks and links (Do 2) | T5 | "signed in with boards" |
| Empty state links to `/author`; no drafts (Do 3) | T5 | empty; status filter |

## Final gate

`npm run format`, `npm run quality`, `npm run test:e2e`.

## User-only steps

None required by the README. Optional, worth doing with the U1 live check: sign in with an account that owns a published board, open `/me`. Expected: that board with the right mark; no drafts; another account does not see it.

## Stop conditions

- `published_at` or another column is missing from the live table (the page shows the load error against the real project): stop, do not drop the column silently.
- The user wants drafts, actions on rows or other tabs here: that is new scope.
- Making `/me` work would require importing author modules into the public bundle.
