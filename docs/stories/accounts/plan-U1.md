# U1 plan: optional sign-in in the header

> **Status:** target (execution plan). Intent: [README.md](README.md#u1-optional-sign-in-in-the-header). Read [plan.md](plan.md) first; story status lives in the README table.

## Goal

Visitors can sign in and out from `/`, `/play`, `/b/:boardId`, `/author/*` (and later `/me`). The game page gets no sign-in UI.

## Preconditions

| Condition | Proof |
| --- | --- |
| Not on `main` (Q1) | `git branch --show-current` prints something else |
| Baseline is green | `npm run quality && npm run test:e2e` pass before any change |
| Not already built | `ls src/landing/AccountControl.jsx` fails |
| Redirect still fixed | `grep -n "origin + '/author'" src/auth/AuthProvider.jsx` matches |
| Decisions read | [plan.md](plan.md#decisions-on-open-questions): Q1-Q3, Q6, Q7, Q9, Q10, Q14 |

## Files to read

- `src/auth/AuthProvider.jsx`, `src/auth/useAuth.js`, `src/App.jsx`, `src/supabaseClient.js`
- `src/landing/SiteShell.jsx`, `Header.jsx`, `useLang.js`, `src/styles/landing.css` (header section and `.lp-cta`)
- `src/pages/LandingPage.jsx`, `HomePage.jsx`, `BoardLandingPage.jsx`
- `src/pages/author/AuthorRoutes.jsx`, `RequireAuth.jsx`, `MyBoardsPage.jsx`
- `e2e/helpers/auth.js`, `a11y.js`, `solver.js`, `e2e/author-auth.spec.js`, `author-pages.spec.js`, `landing.spec.js`
- [authoring-design](../../specs/authoring-design.md) §1

## Tasks

Do T1 first (failing tests), then T2-T8.

### T1. Failing e2e spec

New `e2e/account.spec.js` (cases under "Tests"). In `e2e/helpers/auth.js` add an option `expired = false` to `fakeSignIn(page, { anonymous, expired })`: when true, `expires_at` is one hour in the past, so supabase-js calls `**/auth/v1/token*` before `getSession` resolves.

Verify: `npx playwright test e2e/account.spec.js` fails because there is no header sign-in button (not because of a typo or unstubbed route).

### T2. `signIn` returns to the current page

`src/auth/AuthProvider.jsx`: `redirectTo: window.location.origin + window.location.pathname`. Keep `signIn()` free of parameters (it is passed straight to `onClick`). Path only: no query or hash, so a previous `?error=` or `?code=` is not carried along. Signing in from the `/author` prompt (or `/author/clues`, `/author/:id`) then lands on that author page.

Verify: the redirect test passes once T5 gives the button; `grep -n redirectTo src/auth/AuthProvider.jsx`.

### T3. One provider per page tree

- `src/App.jsx`: add a pathless layout route `<Route element={<AuthProvider><Outlet /></AuthProvider>}>` containing `/`, `/play`, `/b/:boardId` and `/author/*` (U2 adds `/me`). Keep `/b/:boardId/s/:sessionId`, the legal pages, `/contact` and `*` outside it. Import `AuthProvider` statically. Fix the comment on the `AuthorRoutes` lazy import.
- `src/pages/author/AuthorRoutes.jsx`: remove `<AuthProvider>` and its import.

Verify: `grep -rn "<AuthProvider" src` shows exactly one use, in `App.jsx`. `npx playwright test e2e/author-auth.spec.js` passes (no header control yet).

### T4. Copy

Add to `src/copy/he.js` and `en.js` a top-level key `account`:

| Key | he | en |
| --- | --- | --- |
| `label` | `חשבון` | `Account` |
| `signIn` | `התחברות עם Google` | `Sign in with Google` |
| `mine` | `האזור שלי` | `My page` |
| `signOut` | `התנתקות` | `Sign out` |

Verify: both files have the same four keys.

### T5. Header control

- New `src/landing/AccountControl.jsx`, `export default function AccountControl({ t })` (`t` is the page copy). Uses `useAuth()` from `../auth/useAuth`. Renders `<div className="lp-account" role="group" aria-label={t.account.label}>`:
  - `loading`: the empty box, without `role`/`aria-label` (nothing visible or announced);
  - no user: `<button type="button" className="lp-account__btn" onClick={signIn}>`;
  - user: `<Link to="/me" className="lp-account__link">` and a `signOut` button.
  - Never show `user.email`, name or photo.
- `Header.jsx`: new prop `account`; render `{account && <AccountControl t={t} />}` after the language button and before the CTA.
- `SiteShell.jsx`: new prop `account = false`, passed to `Header`.
- Pass `account` in `LandingPage.jsx`, `HomePage.jsx`, `BoardLandingPage.jsx` (its one `<SiteShell>` covers the loading, error and ready states) and `AuthorRoutes.jsx`. Nowhere else: `useAuth` throws outside the provider, and the game page must stay without it.

Verify: `grep -rn "SiteShell.*account" src` lists those four files.

### T6. Styles, no layout shift, 320px

`src/styles/landing.css`, all selectors `.lp-account*`:
- Buttons and link: `min-height: 44px`, look like `.lp-lang` (bordered, 16px), visible focus (inherited).
- Below 640px: `.lp-header__inner { flex-wrap: wrap }`; `.lp-account { flex-basis: 100%; order: 1; justify-content: flex-end; min-height: 44px }`. The empty loading box holds the row.
- From 640px: `flex-basis: auto; order: 0; min-width:` wide enough for the widest state in both languages (measure; about 16rem), contents aligned to the inline end.
- Use logical properties (RTL). Headers without `account` must look unchanged.

Decided 2026-12-03 (user, option A): on `/` only, which also has the section links, the control keeps its own row up to 879px and is inline from 880px; the other pages switch at 640px (Q14). Measured: inline on `/`, items collide up to 698px (Hebrew), and the links stop wrapping at 872px (Hebrew) and 792px (English) with a short game name. With the `{{GAME_NAME}}` placeholders they still wrap, without clipping, up to 993px and 932px.

As built, the CSS differs from the bullets above: wrapping the header made the logo take its full width and gave three rows at 320px, so the row is positioned inside extra bottom padding of the header's inner box (selected through `.lp-page--account`, and `.lp-page--home` for the `/` rule). The widest state measured 198px, so `min-width` is `13rem`. Because the header is taller, `.lp-page--account` gives `main` and the footer a `scroll-margin-top` per breakpoint (root `scroll-padding` also scrolled the page when the header took focus), and `.au-editor` subtracts the same `--lp-header-h`.

Verify: the layout-shift, header-fit and 320px tests pass; look at `/`, `/play` in both languages at 320, 640 and 1280px (`npm run dev`).

### T7. Update existing specs (Q3)

In `e2e/author-auth.spec.js` and `e2e/author-pages.spec.js`, scope the `Sign in with Google` / `התחברות עם Google` and `Sign out` button locators to `page.getByRole('main')`. Change nothing else in them.

Verify: `npm run test:e2e` passes in full.

### T8. ADR

New `docs/decisions/0009-auth-on-public-pages.md` (Status, Context, Decision, Consequences, under a page): one `AuthProvider` as a layout route over `/`, `/play`, `/b/:boardId`, `/author/*`, `/me`; the account control is opt-in per page (`SiteShell account`); `signIn` returns to the current path; the game page, legal pages and not-found have no sign-in UI; session names stay random; supersedes "wraps only the author routes" and the fixed `/author` redirect in authoring-design §1. Add the row to `docs/decisions/README.md`. Add one line in authoring-design §1 pointing to the ADR (Q7).

Verify: links resolve (`ls docs/decisions/0009-auth-on-public-pages.md`). `CLAUDE.md` is updated in U5.

## Tests

`e2e/account.spec.js` (new). Use `stubSupabase(page, { list: () => ({ body: [{ id: 'b1', title: 'לוח', rows: 4, cols: 4 }] }) })` and `setLang(page, 'en')` unless stated.

| Case | Assertions |
| --- | --- |
| signed out, for `/`, `/play`, `/b/b1` | banner has button "Sign in with Google"; no link "My page" |
| signed in (`fakeSignIn`) | banner link "My page" has `href="/me"`; button "Sign out"; no sign-in button; the test user's email, name and avatar URL are not on the page |
| `fakeSignIn({ anonymous: true })` | counts as signed out |
| sign out on `/play` | set `window.__marker = 1`; click; sign-in button appears; marker still there (no reload); URL still `/play` |
| redirect, from `/`, `/play` and `/b/b1` | route `**/auth/v1/authorize*` (after `stubSupabase`) to a 200 HTML page; click; the request's `redirect_to` is `http://localhost:5199/play` (`/b/b1`) and `provider=google` |
| redirect from the `/author` and `/author/clues` prompts (click the button inside `main`) | `redirect_to` is that page |
| redirect from `/play?error=x#boards` | `redirect_to` has no query or hash |
| loading, no layout shift (`/` and `/play`; widths 320, 640 and 1280; both languages) | `fakeSignIn({ expired: true })`, hold `**/auth/v1/token*`; the banner has no account buttons; record banner height and the language button's box; fulfil with a valid session JSON (fresh `expires_at`) or refuse the refresh; "My page" or the sign-in button appears; both boxes unchanged (±1px) |
| header items fit (320, 639, 640, 879, 880px; `/`, `/play`, `/b/b1`, `/author`; both languages, signed out and in) | logo, links, buttons stay inside the header padding and do not overlap; the control has its own row below 640px, and on `/` below 880px |
| without `:has()` rules, `/` and `/play` | the header items still fit |
| skip link (320px), section anchors on `/`, Shift+Tab on `/play` | the target is not under the sticky header; focusing header controls does not scroll |
| pages without the control, and the editor | no scroll margin |
| editor height (320 and 1280px) | `.au-editor` ends at the bottom of the first screen |
| focus | sign-out from the header focuses the sign-in button; a signed-out load and a session ending in another tab take no focus |
| 320px and axe | `expectAccessible(page)` on `/`, `/play`, `/b/b1`, in `he` and `en`, signed out and signed in |
| game page, signed out and signed in | `stubSolver(page)`; on `/b/b1/s/${SID}`: no sign-in button, "Sign out" or `a[href="/me"]` (set language `en`) |
| signed in can type | on the game page, click the clue, type a letter; the `rpc/set_cell` request is sent with the session's token and `.sv-letter` shows it |
| no author code on `/` | covered by the existing `landing.spec.js` test; keep it passing |

## Acceptance map

| README criterion | Task | Proof |
| --- | --- | --- |
| Signed out shows button; signed in shows `/me` link; anonymous is signed out | T5 | first three cases |
| Sign-out updates header without reload | T3, T5 | sign out case |
| Authorize request carries current page as `redirect_to` | T2 | redirect cases |
| Solver has no sign-in UI | T3, T5 | game page case |
| Existing solver and author specs pass | T3, T7 | `npm run test:e2e` |
| No horizontal scroll at 320px; axe in both languages | T6 | 320px and axe case |
| "Nothing while loading, without layout shift" (Do 3) | T6 | loading case |
| New ADR (Do 4) | T8 | file and index row |
| Needs user: Google round trip; solving signed in and out | T2 | user steps |

`/me` itself is not-found until U2; the link is expected to exist now.

## Final gate

`npm run format`, `npm run quality`, `npm run test:e2e`. Also compare the `npm run build` output with the baseline in plan.md: main JS should grow by under about 5 kB, `AuthorRoutes` should not grow, and no author chunk or `author.css` may merge into the main files. Report the numbers.

## User-only steps

1. **SQL editor** (read-only; checks the live database matches the repo for signed-in solving):
   ```sql
   select policyname, cmd, roles, qual, with_check from pg_policies
    where schemaname = 'public' and tablename = 'solver_sessions';
   select p.proname,
          has_function_privilege('anon', p.oid, 'execute')          as anon,
          has_function_privilege('authenticated', p.oid, 'execute') as authenticated
     from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('set_cell', 'set_pencil_cell', 'set_checked_cells', 'mark_completed');
   select has_table_privilege('authenticated', 'public.solver_sessions', 'select') as s,
          has_table_privilege('authenticated', 'public.solver_sessions', 'insert') as i,
          has_table_privilege('authenticated', 'public.boards', 'select') as b;
   ```
   Expected: one SELECT and one INSERT policy with roles `{public}` (or including `authenticated`), no UPDATE policy; four functions, all `true`; `s`, `i`, `b` all `true`.
2. **Dashboards:** redirect URLs include `http://localhost:5173/**` and the production origin `/**`; sign-up per Q9.
3. **Google round trip:** `npm run dev`, open `/play`, sign in. Expected: back on `/play`, signed in. Repeat from `/b/<id>` and from the `/author` prompt (lands on `/author`).
4. **Two browsers** (separate browsers or profiles, not tabs): one signed in, one signed out, on the same session URL; the signed-in one starts a new game from `/b/<id>`. Expected: letters, pencil letters and check marks appear in both within a few seconds; the roster shows random numbers only; no Google name anywhere.
5. **Editor sign-out (Q10):** edit a draft, go offline, sign out from the header, sign back in. Expected: the restore offer appears.

## Stop conditions

- The user SQL shows a missing grant or a policy limited to `anon`: stop; a fix is a new migration the user must approve.
- Any existing spec fails for a reason other than the duplicate button names.
- The header cannot meet both "no layout shift" and 320px without changing the logo, language button or CTA.
- Main bundle grows by much more than expected, or author code appears in it.
- The README's wording conflicts with this plan in a way the decisions in plan.md do not cover.
