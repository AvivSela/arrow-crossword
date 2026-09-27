# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — start the Vite dev server (default `localhost:5173`)
- `npm run build` — production build
- `npm run preview` — preview the production build locally
- `node test-connection.mjs` — sanity-checks the Supabase connection outside the browser (reads `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` from `process.env`, so run with those exported, not just present in `.env`); fetches `board-1` and exits non-zero on failure

There is no test suite, linter, or type checker configured yet.

## Environment

Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Supabase Project URL + publishable/anon key). `.env` is gitignored. The frontend reads these via `import.meta.env.*` (`src/supabaseClient.js`); `test-connection.mjs` reads them via `process.env.*` instead since it runs under plain Node, not Vite.

## Architecture

This is an **arrow crossword** app: clues sit in cells with a direction arrow, and their answers run along a path of adjacent cells rather than in a straight numbered row/column like a standard crossword.

The full intended data model (see `Arrow Crossword — Board Design Spec.md`) has three strictly separate layers:

1. **Clue Bank** — a flat, reusable library of `{clue, answer}` pairs, independent of any board.
2. **Board** — pure grid geometry/cosmetics (`cells`: `block` or `open`), no clue text or letters.
3. **Placements** — the join layer: a `clueId` + an ordered `path` of `{r, c}` cells the answer occupies on a specific board, plus a `clueCellPos` where the clue and its arrow render. Direction/arrows are never stored — they're derived from consecutive path coordinates (`direction(from, to)`), so geometry has exactly one source of truth.

Boards have a `draft`/`published` `status`. While draft, placements resolve `clueId` live against the bank; on publish, each placement's `{clue, answer, length}` is frozen into `placement.snapshot`, and all rendering (editor and solver) reads the snapshot from then on. A cell's rendered role (block / clue tile / answer tile) is always *derived* at render time from `board.cells` + `board.placements`, never stored on the cell itself. See `Arrow Crossword — Board Design Spec.md` for the full data model, validation rules (length match, in-bounds, adjacency, crossing agreement, etc.), and editor/player interaction flows — read it before building the authoring UI or the full solver.

**Current implementation status:** the code only implements the single-board MVP described in `Arrow Crossword MVP — Step-by-Step Guide.md`, not the full spec above. The `clue_bank` table exists at the schema level (`supabase/migrations/0001_create_clue_bank.sql`) but nothing references it yet: there's no authoring UI to manage entries, no placement on any board carries a `clueId`, and `board-1` still resolves entirely from its baked-in `placement.snapshot` — there is also no draft/published toggle in the app itself. `clue_bank`'s RLS only grants `SELECT`, so it's writable only via the SQL editor/service role today — see the migration file's header comment for why adding write policies for a future authoring UI isn't a formality (no auth system exists yet, and `solver_sessions`'s anon-open write pattern isn't safe to copy there). `src/App.jsx` hardcodes `board-1` but renders the full grid derived from `board.cells` + all of `board.placements` (via `src/boardRender.js`'s `analyzeBoard`/`getCellInfo`, per the spec's derived-rendering logic), so multi-clue boards and crossings render correctly; there's realtime sync but no correctness/"Solved!" feedback yet (that's Step 7 in the guide, not yet wired into `App.jsx`). Treat the guide as the current build order and the spec as the target architecture once the MVP is validated.

### Data flow (current MVP)

- Supabase Postgres holds two tables: `boards` (geometry + placements, RLS: public read where `status = 'published'`) and `solver_sessions` (one shared row per board holding `filled_cells` as `{"r,c": letter}`, keyed by cell coordinate rather than array index so a cell shared by two placements' paths — a crossing — resolves to one shared entry; RLS: open read/insert/update for `anon` — no auth yet).
- `solver_sessions` is added to the `supabase_realtime` publication; `App.jsx` subscribes to `postgres_changes` (`UPDATE`) on its own session row so every open tab reflects the same fill state within ~1-2s.
- There is one fixed `SESSION_ID` (hardcoded in `App.jsx`) shared by all clients — this is intentional for the MVP (proving realtime sync on one board) and not yet a per-user/per-board session model.
- `src/supabaseClient.js` is the only Supabase client instance; import it rather than creating new clients.
