# One personal area: stories

> **Status:** target (P1-P5 built on branch `personal-area`, not merged or deployed; H1, the user checks and legal review, is pending). Written 2026-12-04.
> **Authority:** this file and [ADR 0011](../../decisions/0011-one-personal-area.md). They change the `/me` page described in [accounts](../accounts/README.md) and the routes in [authoring-design](../../specs/authoring-design.md) §1 and §5.

## Goal

A signed-in user finds everything of theirs in one place: liked boards, own boards and clue bank.

| URL | Shows | Before this plan |
| --- | --- | --- |
| `/me` | Liked (default) | Liked tab |
| `/me/boards` | Own boards: draft, published, taken down | Published tab and `/author` |
| `/me/clues` | Clue bank | `/author/clues` |
| `/author/:boardId` | Editor | unchanged |
| `/author`, `/author/clues` | Redirect to `/me/boards`, `/me/clues` | pages |

## Rules (hold in every story)

- Anonymous play is untouched, and the game page gets no sign-in UI.
- Visiting `/me` (Liked) loads no module under `src/pages/author/`, no author copy and no `author.css`. Author sections are lazy.
- No database change. `src/likes.js` and `src/clueBank.js` stay the only queriers of their tables; board queries keep filtering by `owner_id`.
- The app works at the end of every story.

## Status (single source of truth for resuming)

Update this table in the same commit as the story it describes. Values: `todo`, `done <commit>`, `blocked: <reason>`.

| Story | Type | Title | Depends on | Status |
| --- | --- | --- | --- | --- |
| P1 | agent | Sections with URLs | none | done 36c20e5 |
| P2 | agent | Merged "My boards" | P1 | done 67b4d74 |
| P3 | agent | Clue bank moves in | P2 | done 6f2e379 |
| P4 | agent | Wording | P3 | done 0e34002 |
| P5 | agent | Legal text, docs, robots | P4 | done a408231 |
| H1 | human | Live checks and legal review | P5 | todo |

P1-P3 can be committed one at a time but deploy together: in between, navigation is half old, half new.

## Built differently or in addition

- The "My boards" section got its name in P2, when it started listing drafts, rather than in P4.
- The keyboard and forced-colour tests of the ARIA tabs moved from `likes.spec.js` to `admin.spec.js`, where the tabs still are.
- `author-auth.spec.js` became `me-boards.spec.js`. Its two tests of the in-page sign-out button went with the button; header sign-out, and its failure, are tested in `account.spec.js` and `me.spec.js`.
- Added after review: a page or section whose code cannot be loaded says so, with a retry; a board liked elsewhere shows in Liked; leaving the editor during Publish or "Edit a copy" no longer pulls the user back; a board list reopened while a write is on its way waits for it.
- Legal and Hebrew text changes for H1: [text-review.md](text-review.md).

## Rules for every story

- Read first: `CLAUDE.md`, ADR 0011, `docs/guides/testing.md`, `docs/architecture/authoring-area.md`.
- Strings in Hebrew and English; Hebrew is the source. Author Hebrew stays gender-neutral (nouns and infinitives).
- Finish with `npm run format`, `npm run quality`, `npm run test:e2e`. Do not mark a story done on a failing check. Do not commit unless asked.

## Before starting (user)

- This builds on the accounts and admin work. Merge the `admin-dashboard` branch first, or branch from it.
- The accounts user checks for U1 and U4 are done.

## P1. Sections with URLs

**Goal.** The `/me` sections become routed links. Content does not change yet.

**Do.**
1. In `src/App.jsx`, make the route `/me/*`. In `MePage.jsx`, add nested routes: index (Liked) and `boards` (for now, the existing `PublishedTab`). Any other path renders `NotFoundPage`.
2. Add `src/pages/me/MeNav.jsx`: a `<nav>` with `NavLink`s (`end` on `/me`), so the current one has `aria-current="page"`. In `me.css`, style it like the tabs. Keep the `.me-tabs` rules and `Tabs.jsx`: `AdminPage.jsx` uses them.
3. Keep the nav outside any `Suspense` boundary, so focus stays on the pressed link while a section loads.
4. Call `useLikes()` once, above the routes, and pass it to `LikedTab`. Otherwise a like write that fails after the user switched section is lost without a message. The cost is one `board_likes` id request on the other sections.
5. The signed-out prompt stays as it is, for every `/me` section path (an unknown path is not-found, signed in or out).

**Accept.**
- e2e: each section opens from its URL; Back and Forward move between sections; a reload stays on the section; signing in from `/me/boards` asks to return there.
- e2e: unlike, switch section while the write is held, fail it, return: the card is back with its message.
- Replace the tab-keyboard specs in `likes.spec.js` with link navigation. Axe passes and there is no horizontal scroll at 320px, in both languages.

## P2. Merged "My boards"

**Goal.** One list of own boards at `/me/boards`; `/author` redirects to it.

**Do.**
1. Add `src/pages/me/AuthorSection.jsx`, loaded lazily. It imports `author.css`, provides `AuthorCopyContext` for the frame's language and renders the section it is given. Update the import comment at the top of `MePage.jsx`.
2. Render `MyBoardsPage` there. Remove its `h1` and outer section wrapper (the area has its own title), and its sign-out button, error and copy keys. Keep "Signed in as" and the dev-only local editor link.
3. Rows:

   | Status | Title links to | Actions |
   | --- | --- | --- |
   | draft | `/author/:id` | Delete (inline confirm, as today) |
   | published | `/b/:id` | View in editor; Fork |
   | removed | `/author/:id` | none |

4. Add a filter: All (default), Drafts, Published. Published includes taken-down boards. Buttons with `aria-pressed`; an empty filter result says so.
5. Keep today's query (all own boards, `updated_at` descending).
6. If the user leaves the section while Create or Fork is in flight, do not navigate to the editor when it resolves.
7. In `App.jsx`, redirect `/author` to `/me/boards` with `replace`, keeping the query and hash. Declare it there so the redirect loads no editor chunk. Remove the index route from `AuthorRoutes.jsx`.
8. Point the editor's back link and `Message.jsx` links at `/me/boards`.
9. Delete `PublishedTab.jsx`, its `me.published` copy that is no longer used, and `.me-row__edit` if unused.

**Accept.**
- e2e: move the board-list cases from `author-auth.spec.js` and `me.spec.js` to `/me/boards`: owner filter and order, badges, per-status links and actions, each filter, new board, quota message, delete, fork, load error.
- e2e: `/author` lands on `/me/boards`, signed in and signed out; Back does not bounce. `/author/:boardId` and `/author/local` are unchanged.
- e2e: `/me` requests nothing matching `pages/author`; `/me/boards` does.
- Update `account.spec.js`, `author-pages.spec.js`, `clue-bank*.spec.js` and `landing.spec.js` where they open `/author`.

## P3. Clue bank moves in

**Goal.** The clue bank is the third section.

**Do.**
1. Add the `clues` route and nav link; render `MyCluesPage` through `AuthorSection`. Remove its `h1`, wrapper and back link.
2. Redirect `/author/clues` to `/me/clues` as in P2.
3. Remove the "My clues" button from the board list: the nav replaces it.
4. `AuthorRoutes.jsx` now serves only the editor and not-found. `RequireAuth` stays for those.

**Accept.**
- e2e: move `clue-bank.spec.js` and the clue cases in `author-pages.spec.js` to `/me/clues`; signed out reads no clues; the old URL redirects.
- Add, edit and archive behave as before.

## P4. Wording

**Do.**

| Key | Hebrew | English |
| --- | --- | --- |
| area title, header link | האזור שלי | My page |
| section 1 | אהבתי | Liked |
| section 2 | הלוחות שלי | My boards |
| section 3 | ההגדרות שלי | My clues |
| fork action | עריכת עותק | Edit a copy |
| open a published board read-only | צפייה בעורך | View in editor |
| filter | הכול, טיוטות, פורסמו | All, Drafts, Published |

1. Apply the table. The fork wording also changes in the editor's read-only view and in `publishWarning`.
2. The signed-out prompt must suit authors as well as players: "Sign in to see your boards, clues and likes." / "כדי לראות לוחות, הגדרות ולוחות שאהבתם צריך להתחבר."
3. Remove copy that names an "author area" as a destination.

**Accept.** e2e text updated; both languages checked on the three sections and the editor.

## P5. Legal text, docs, robots

**Do.**
1. `src/copy/legal.he.js`, `legal.en.js`: replace "the `/author` area" and the accessibility statement's list of uncovered pages with the new routes. Update `docs/homepage/legal.md`.
2. Add `Disallow: /me` to `public/robots.txt`; update `docs/homepage/seo.md`.
3. Update `CLAUDE.md` (routes, accounts), `docs/architecture/authoring-area.md`, `docs/architecture/implementation-notes.md`, `docs/homepage/README.md` and `docs/homepage/deploy.md` (sign-in redirect URLs need the origin with `/**`).
4. Add a "superseded by ADR 0011" note to `docs/specs/authoring-design.md` where it gives `/author` as the board list.
5. Mark ADR 0011 accepted, here and in the decisions index.

**Accept.** A search for `/author` in `docs/` (except `archive/` and `stories/`) and `src/copy/` finds only the editor, the redirects or marked history.

## H1. Live checks and legal review (user)

- Supabase redirect URLs cover the production origin and `localhost` with `/**`.
- A real Google round trip from `/me/boards` and `/me/clues` returns to the same page.
- Create, publish and fork a board; it appears correctly in "My boards".
- An old `/author` bookmark lands on "My boards".
- Review the changed legal and Hebrew texts.

## Out of scope

- Moving the editor under `/me`.
- Any change to `/admin`.
- Search or sorting controls on "My boards"; in-progress and solved sections.
