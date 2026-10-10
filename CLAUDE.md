# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — start the Vite dev server (default `localhost:5173`)
- `npm run build` — production build (outputs to `dist/`, which is untracked build output — ignore it)
- `npm run preview` — preview the production build locally
- `node test-connection.mjs` — sanity-checks the Supabase connection outside the browser (reads `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` from `process.env`, so run with those exported, not just present in `.env`); fetches `board-1` and exits non-zero on failure (it's hardcoded to `board-1`, so it will fail if that board is ever unpublished or removed, even if the connection itself is fine)
- Testing multi-user features (realtime sync, the player roster) needs two separate browsers or profiles on the same session URL. Tabs of one browser share `localStorage`, so they count as one person. `localhost:5173` and the LAN-IP URL are different origins with separate storage, so they also act as different players.

There is no test suite, linter, or type checker configured yet.

## Environment

Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Supabase Project URL + publishable/anon key). `.env` is gitignored. The frontend reads these via `import.meta.env.*` (`src/supabaseClient.js`); `test-connection.mjs` reads them via `process.env.*` instead since it runs under plain Node, not Vite.

## Database changes

There is no Supabase CLI or migration runner — all SQL is pasted into the Supabase dashboard's SQL editor by hand. `supabase/migrations/` only holds `clue_bank`; the DDL for `boards` and `solver_sessions` exists only in the MVP guide (Step 2). Board content edits (e.g. `add_vertical_placement.sql` and `add_board_2_4x4.sql` in the repo root) are one-off SQL scripts (use them as templates for future board edits/additions) for the same reason: `boards` has no anon write policy, so the app can't modify boards. When changing schema or board data, write the SQL as a file and have the user run it — the anon key can't apply it.

## Architecture

This is an **arrow crossword** app: clues sit in cells with a direction arrow, and their answers run along a path of adjacent cells rather than in a straight numbered row/column like a standard crossword.

The full intended data model (see `Arrow Crossword — Board Design Spec.md`) has three strictly separate layers:

1. **Clue Bank** — a flat, reusable library of `{clue, answer}` pairs, independent of any board.
2. **Board** — pure grid geometry/cosmetics (`cells`: `block` or `open`), no clue text or letters.
3. **Placements** — the join layer: a `clueId` + an ordered `path` of `{r, c}` cells the answer occupies on a specific board, plus a `clueCellPos` where the clue and its arrow render. Direction/arrows are never stored — they're derived from consecutive path coordinates (`direction(from, to)`), so geometry has exactly one source of truth.

Boards have a `draft`/`published` `status`. While draft, placements resolve `clueId` live against the bank; on publish, each placement's `{clue, answer, length}` is frozen into `placement.snapshot`, and all rendering (editor and solver) reads the snapshot from then on. A cell's rendered role (block / clue tile / answer tile) is always *derived* at render time from `board.cells` + `board.placements`, never stored on the cell itself. See `Arrow Crossword — Board Design Spec.md` for the full data model, validation rules (length match, in-bounds, adjacency, crossing agreement, etc.), and editor/player interaction flows — read it before building the authoring UI or the full solver.

**Current implementation status:** the code only implements the single-board MVP described in `Arrow Crossword MVP — Step-by-Step Guide.md`, not the full spec above. The `clue_bank` table exists at the schema level (`supabase/migrations/0001_create_clue_bank.sql`) but nothing references it yet: there's no authoring UI to manage entries, no placement on any board carries a `clueId`, and every board (`board-1`, `board-2`, `board-3`) still resolves entirely from its baked-in `placement.snapshot` — there is also no draft/published toggle in the app itself. `clue_bank`'s RLS only grants `SELECT`, so it's writable only via the SQL editor/service role today — see the migration file's header comment for why adding write policies for a future authoring UI isn't a formality (no auth system exists yet, and `solver_sessions`'s anon-open write pattern isn't safe to copy there). The app is routed (`react-router-dom`): `/` lists published boards, `/b/:boardId` is the landing page that creates a session (session rows are inserted only by `createSession` in `src/sessions.js`, reached through the `useStartSession(boardId)` hook, which creates then navigates; the landing page, the solved overlay's "Play again" and `src/SessionMenu.jsx`'s "new session on this board" all use it, and the solver page never creates one implicitly), and `/b/:boardId/s/:sessionId` (`src/SessionPage.jsx`) is the shareable solver URL (board/session ids come from the URL; unknown ones render a not-found screen). The solver renders the full grid derived from `board.cells` + all of `board.placements` (via `src/boardRender.js`'s `analyzeBoard`/`getCellInfo`, per the spec's derived-rendering logic), so multi-clue boards and crossings render correctly; there's realtime sync, solved detection with `SolvedOverlay.jsx` (cells go read-only once solved; `mark_completed` stamps `completed_at`), and a "⋯" `SessionMenu` beside `InviteButton` (new session with an inline confirm while unsolved, link back to `/`), and a `PlayerBadge` name chip with a live roster of the other people in the session (`PlayerChips`, see "Player names" below). Steps 1–8 of the guide are done; no manual Check button yet. Treat the guide as the current build order and the spec as the target architecture once the MVP is validated.

### RTL rendering

Boards are Hebrew and render right-to-left: the grid container in `SessionPage.jsx` sets CSS `direction: rtl`, so column `c = 0` is drawn at the **right** edge. Stored coordinates and `direction(from, to)` stay purely logical (`c` decreasing = `'left'`); only the displayed arrow is mirrored, via `displayArrow(dir, rtl)` in `boardRender.js` (called from `getCellInfo(..., { rtl: true })`). Don't "fix" path data to match what looks right on screen — keep the geometry logical and adjust display at render time. Clue arrows are one `Arrow` SVG component in `SessionPage.jsx` (2px shaft + 7x10 triangle head), drawn in canonical form and mapped onto the real direction with a CSS `matrix()` transform. Its tail is pinned to the midpoint of the border between the clue cell and `path[0]` (`BORDER_POINT`), so the arrow starts on that border and runs into the first answer cell rather than sitting inside the clue cell — the clue text gets the whole cell. A path that changes direction right after its first cell (e.g. down into the cell below the clue, then left along that row) renders the bent variant: `getCellInfo` returns a `turnDirection` derived from `path[0]` → `path[1]`, and `Arrow` draws its canonical down-then-left shape instead of the straight one. The turn is never stored, same as straight arrows.

A clue cell can hold two clues (two placements sharing a `clueCellPos`): `analyzeBoard` maps each clue cell to an array of placements, `getCellInfo` returns `clues: [{ placement, arrowDirection, turnDirection }]`, and `SessionPage.jsx` splits the cell into stacked halves (array order = top to bottom, smaller font). Each `Arrow` gets a `slot` (0/1) that slides its border tail point to 25%/75% along the edge so two arrows leaving the same edge don't overlap. `add_board_3_two_clue_cell.sql` is the example board.

### Validation

None of the spec's validation rules are enforced on write yet (the DB accepts any `placements` JSON). The only guard is `direction()` throwing on non-adjacent cells, so a malformed `clueCellPos`/`path` crashes the render rather than drawing a wrong arrow. Likewise the 2-clues-per-cell cap is enforced only by `analyzeBoard` throwing.

### Data flow (current MVP)

- Supabase Postgres holds two tables: `boards` (geometry + placements, RLS: public read where `status = 'published'`) and `solver_sessions` (one row per session holding `filled_cells` as `{"r,c": letter}`, keyed by cell coordinate rather than array index so a cell shared by two placements' paths — a crossing — resolves to one shared entry; RLS: open read for `anon`, insert only with empty `filled_cells`, and no direct update once `add_session_sharing.sql` is applied — writes go through the `set_cell`/`mark_completed` RPCs; no auth yet).
- `solver_sessions` is added to the `supabase_realtime` publication; `SessionPage.jsx` subscribes to `postgres_changes` (`UPDATE`) on its own session row so every open tab reflects the same fill state within ~1-2s.
- Every session is its own row, created from the board landing page and shared by URL (`/b/:boardId/s/:sessionId`); there are no accounts or server-side per-user model, only a lightweight in-session "player name" (below). Letters are written per cell through the `set_cell` RPC (`add_session_sharing.sql`, which must be run before the app can type) rather than by overwriting `filled_cells`. See `Arrow Crossword — Shared Session Flow Design.md`.
- **Player names** (`src/PlayerBadge.jsx`, `usePlayers(sessionId)`): each browser gets a random 1-99 name per session, stored in `localStorage` as `player:${sessionId}` = `{ name, clientId }` (older `{ n, clientId }` and bare-number values still load). It is shared through Supabase Realtime **Presence** on a separate `presence:${sessionId}` channel (key = `clientId`, payload `{ clientId, name }`), so there is no table or SQL and the roster disappears with the tab. Tapping your own chip renames it (1-12 letters/digits/spaces). Names are unique among people currently online, compared case- and whitespace-insensitively; this is best-effort with no server arbiter, so on a clash the larger `clientId` loses and falls back to a free random number (shown via `notice`). Names aren't reserved while offline. `readOthers` dedupes by `clientId` because several tabs of one browser share an identity. Chip color is a hash of the name (`colorFor`); keep the hash well-mixed, since names like "41"/"42" must not land on near-identical hues.
- `src/supabaseClient.js` is the only Supabase client instance; import it rather than creating new clients.
