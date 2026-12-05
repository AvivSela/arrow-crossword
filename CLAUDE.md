# CLAUDE.md



This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Docs live in `docs/`; start at `docs/README.md` (folder index, precedence rules, conventions). Past decisions are in `docs/decisions/`; check them before changing a settled design.

## Commands

- `npm run dev` — start the Vite dev server (default `localhost:5173`)
- `npm run build` — production build (outputs to `dist/`, which is untracked build output — ignore it)
- `npm run preview` — preview the production build locally
- `docker compose up --build` — serve the production build with nginx on `localhost:8080` (frontend only; `VITE_` values are compiled in from `.env` at build time; see `docs/homepage/deploy.md`)
- `node scripts/test-connection.mjs` — sanity-checks the Supabase connection outside the browser (reads `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` from `process.env`, so run with those exported, not just present in `.env`); fetches `board-1` and exits non-zero on failure (it's hardcoded to `board-1`, so it will fail if that board is ever unpublished or removed, even if the connection itself is fine)
- `node scripts/rls-smoke.mjs` — anon-key smoke test of the `boards` RLS (same env vars as `scripts/test-connection.mjs`, exported): only published rows are readable, `insert`/`update`/`delete` on `boards` are rejected, a session can still be created, written with `set_cell` and read with `get_session`, sessions cannot be listed (fails until `0018` is run) or created prefilled, and `publish_board`, `admin_boards` and `admin_moderate` are rejected (each printed as `SKIP` until that RPC is deployed). One `PASS`/`FAIL` line per check; exits 1 on any `FAIL`. Leaves one session row behind, since anon can't delete sessions.
- `node scripts/validate-board.mjs <file.sql|file.json>...` — checks a board against the spec's validation rules (see "Validation") before you paste it into Supabase; exits 1 on any error. `--board <id>` instead fetches a published board (same env vars as `scripts/test-connection.mjs`)
- Authoring: `/me/boards` (my boards) and `/me/clues` (clue bank) are sections of the personal area (`src/pages/me/MePage.jsx`, which loads the author pages, copy and CSS lazily through `AuthorSection.jsx`, so `/me` itself loads none of them); `/author/:boardId` (server-persisted draft editor) and `/author/local` (dev-only editor) are `AuthorRoutes.jsx` (lazy chunk). `/author` and `/author/clues` redirect to the `/me` sections (`docs/decisions/0011-one-personal-area.md`). `AuthProvider` comes from `App.jsx` (over `/`, `/play`, `/b/:boardId`, `/me/*`, `/admin` and `/author/*`), never the solver. Pages use the homepage frame in Hebrew and English (`src/copy/author.*.js`, `src/styles/author.css`, loaded with the lazy chunks only; `/admin` also uses the CSS). Full detail, including the `BoardEditor` contract, the golden fixture and the two-browser rule for testing multi-user features: `docs/architecture/authoring-area.md`.

- `npm run test:e2e` — Playwright suite (`e2e/`) for the public pages, solver, personal area and editor: it starts its own dev server on port 5199 with dummy Supabase env, injects a fake session into `localStorage` (`fakeSignIn` in `e2e/helpers/auth.js`) and stubs every Supabase request (`stubSupabase`), so no Google, real user or network is involved. It checks UI and request shape only, not RLS (see `rls-check.sql`/`scripts/rls-smoke.mjs`). Needs `npx playwright install chromium` once.

- `npm run format` / `npm run format:check` — Prettier (`.prettierrc`; `*.md`, `*.sql`, lockfile and the golden fixture are ignored). Run `format` before committing.
- `npm run knip` — dead-code check (`knip.json`; standalone scripts and e2e are entries). Must exit 0; mark a deliberately exported-but-unused symbol with a `/** @public ... */` tag.
- `npm run quality` — lint, format:check, typecheck, test:coverage, knip and build in order, stopping at the first failure (e2e is separate).
- `npm run lint` (`lint:fix` to autofix) — ESLint 9 flat config (`eslint.config.js`): `@eslint/js` recommended plus react, react-hooks (v7) and react-refresh for `src/`, Node globals for scripts/e2e/config. It must report 0 errors and 0 warnings. Stay on ESLint 9 until `eslint-plugin-react` supports 10. Intentional exceptions use an inline `eslint-disable-next-line` with a reason. There is no formatter or type checker configured.

## Environment

Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Supabase Project URL + publishable/anon key). `.env` is gitignored. The frontend reads these via `import.meta.env.*` (`src/supabaseClient.js`); `scripts/test-connection.mjs` reads them via `process.env.*` instead since it runs under plain Node, not Vite.

## Database changes

There is no Supabase CLI or migration runner: all SQL is pasted into the Supabase SQL editor by hand, so write schema or board changes as a file and have the user run it (the anon key can't apply it). Migration order (`0000`-`0016`), the clue-bank sequence, board-edit scripts and `supabase/tests/` are in `docs/guides/database-changes.md`.

## Architecture

This is an **arrow crossword** app: clues sit in cells with a direction arrow, and their answers run along a path of adjacent cells rather than in a straight numbered row/column like a standard crossword.

The full intended data model (see `docs/specs/board-design-spec.md`) has three strictly separate layers:

1. **Clue Bank** — a flat, reusable library of `{clue, answer}` pairs, independent of any board.
2. **Board** — pure grid geometry/cosmetics (`cells`: `block` or `open`), no clue text or letters.
3. **Placements** — the join layer: a `clueId` + an ordered `path` of `{r, c}` cells the answer occupies on a specific board, plus a `clueCellPos` where the clue and its arrow render. Direction/arrows are never stored — they're derived from consecutive path coordinates (`direction(from, to)`), so geometry has exactly one source of truth.

Boards have a `draft`/`published` `status`. While draft, placements resolve `clueId` live against the bank; on publish, each placement's `{clue, answer, length}` is frozen into `placement.snapshot`, and all rendering (editor and solver) reads the snapshot from then on. A cell's rendered role (block / clue tile / answer tile) is always *derived* at render time from `board.cells` + `board.placements`, never stored on the cell itself. See `docs/specs/board-design-spec.md` for the full data model, validation rules (length match, in-bounds, adjacency, crossing agreement, etc.), and editor/player interaction flows — read it before building the authoring UI or the full solver.

**Current implementation status:** the code implements the single-board MVP of `docs/archive/mvp-guide.md` (steps 1–8 done, plus Check/Reveal) and the authoring area, not the full spec above. Treat the guide as the build order and the spec as the target architecture. Full detail: `docs/architecture/implementation-notes.md`.

- **Clue bank** (`src/clueBank.js` is the only querier; plan in `docs/stories/clue-bank/README.md`): every clue lives in the author's private `clue_bank`; a draft placement stores `{ clueCellPos, path, clueId }` only and publishing freezes the text into `placement.snapshot`. An answer may contain spaces between words; only its letters fill cells (read it with `answerLetters`). A clue's **answer is immutable** (a different answer is a new entry), its text is editable only on `/me/clues`, and clues are **archived**, never deleted. Committing in the editor is find-or-create (`findOrCreateClue`); editing a linked clue's text there **relinks**. Published boards read only `snapshot`; the owner fixes a typo with "Refresh clue text" (`refresh_snapshot`, needs `0009`), and can edit a published board's title and description (`set_board_text`, needs `0016`; `docs/decisions/0012-published-board-text-editable.md`).
- **Routes**: `/` is the marketing page (`src/landing/`, text in `src/copy/`) and `/play` lists published boards (`docs/decisions/0006-homepage-route-and-fonts.md`); `/privacy`, `/terms`, `/storage`, `/accessibility` and `/contact` are public info pages; site name, domain and operator details come from `src/siteConfig.js`; `/b/:boardId` is the board's landing page; `/b/:boardId/s/:sessionId` (`src/SessionPage.jsx`) is the shareable solver URL (unknown ids render not-found). Session rows are inserted only by `createSession` in `src/sessions.js`, via `useStartSession(boardId)`; the solver page never creates one implicitly.
- **Accounts** (optional, never attached to a session): `/me` has three sections with their own URLs, Liked (default), My boards and My clues (`MeNav.jsx`, links, not tabs); `src/likes.js` is the only querier of `board_likes`; signed-in users can read their own unpublished boards, so board lists filter `status = 'published'` as well as `listed`. See "Accounts and likes" in `docs/architecture/implementation-notes.md`.
- **Moderation**: `/admin` (`src/pages/admin/`, lazy; `src/admin.js` is the only caller of the admin RPCs from `0015`) lists, unlists and takes down published boards; the database checks the `admins` table, filled in the SQL editor (`docs/specs/admin-design.md`).
- **Solver**: renders the full grid derived from `board.cells` + all `board.placements` (`analyzeBoard`/`getCellInfo` in `src/boardRender.js`), so multi-clue boards and crossings work. It has realtime sync, solved detection (`SolvedOverlay.jsx`, cells read-only once solved, `mark_completed`), `SessionMenu`, `InviteButton` and the `PlayerBadge`/`PlayerChips` roster.

### RTL rendering

Boards are Hebrew and render right-to-left (`direction: rtl`, column 0 at the right). Stored coordinates and `direction()` stay logical; only display is mirrored via `displayArrow`/`getCellInfo(..., { rtl: true })`. Never "fix" path data to match the screen. Arrow geometry, bent arrows and two-clue cells: `docs/architecture/rtl-rendering.md`.

### Validation

Nothing is enforced on write; run `node scripts/validate-board.mjs` on a board before pasting it. Rules live in `src/validateBoard.js` (pure). Rule list and limits: `docs/architecture/validation.md`.

### Data flow (current MVP)

Full detail for each bullet: `docs/architecture/implementation-notes.md` ("Data flow").

- **Tables**: `boards` (geometry + placements; public read where `status = 'published'`; the board lists on `/play` and `/` filter `status = 'published'` and `listed = true`, while `BoardLandingPage`/`SessionPage` load any published board) and `solver_sessions` (one row per session; `filled_cells` is `{"r,c": letter}` keyed by coordinate so a crossing resolves to one entry; read only by id through `get_session`, insert only empty and on a published board, no direct select, update or delete; `docs/decisions/0014-sessions-read-by-id.md`).
- **Writes** go through RPCs (`set_cell`, `set_pencil_cell`, `set_checked_cells`, `mark_completed`; `supabase/history/add_session_sharing.sql` must be run before the app can type). A database trigger broadcasts each change on the channel `session-${sessionId}` and `useSessionState` applies it by `revision`, re-reading on every join (~1-2s sync). A failed solver write shows a message (`watchWrite` in `src/supabaseErrors.js`).
- **Player names** (`usePlayers`): random per-session name in `localStorage` `player:${sessionId}`, shared via Realtime Presence on `presence:${sessionId}`; unique among people online, best-effort, no table.
- **Pencil mode** (`pencil_cells`, Alt+P): tentative letters, a cell holds a pen or a pencil letter never both; `isSolved` reads only `filled_cells`.
- **Check / Reveal** (`checked_cells`): wrong pen letters are marked client-side, shared, red tint fading after ~3s; Reveal writes the answer via `set_cell`.
- **Drafts** (`src/boardDrafts.js`, `DraftEditorPage.jsx`, `/author/:boardId`): the draft lives in its `boards` row; `toRow` writes only `title, description, rows, cols, cells, placements`; autosave debounces 1.5s with an `updated_at` conflict check, retries when offline and mirrors to `localStorage` `author:draft:${id}`. "Edit a copy" (fork) is client-side (`forkBoard`); Publish calls `publish_board` after `flushSave()`, leaves the board unlisted until a moderator lists it on `/admin`. `src/boardDrafts.test.js` guards the mapping.
- `src/supabaseClient.js` is the only Supabase client instance; import it rather than creating new clients.
