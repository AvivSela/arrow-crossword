# Backlog
> **Status:** living list of future work; not in build order.

Future features, consolidated from the design docs. Not in build order unless noted. Source docs:
`docs/specs/shared-session-flow.md` (session) and `docs/specs/board-design-spec.md` (spec).

## Solver

- **Clue context menu** (right-click, long-press on touch) acting on one placement. Candidate options:
  - Reveal letter
  - Reveal word
  - Check word
  - Clear word (skip or warn on cells shared with crossing placements)
- **Manual Check button** for the whole board (session doc, Later #1)
- **Clear this word** (session doc, Later #3; also covered by the context menu above)
- Cursors and per-letter attribution (session doc, Later #6)
- ~~Pencil mode (draft letters)~~ Done: a "✎ עיפרון" toggle (Alt+P) writes small grey tentative letters into a shared `pencil_cells` map via `set_pencil_cell` (`add_pencil_cells.sql`). Pen overwrites pencil, pencil never overwrites pen, pencil never counts toward solved. Follow-ups:
  - "Ink all pencil letters" action (whole board, and per word in the clue context menu)
  - Private per-player pencil layer instead of shared

## Sessions and sharing

- **Shared clue focus** (live partner focus): show other solvers which clue they're on, so it's easy to talk through the board. Related to the next item and to "Cursors" under Solver. Design notes from discussion:
  - Transport: Supabase Realtime Presence on a per-session channel (e.g. `presence:${sessionId}`), not the `solver_sessions` row. Focus is ephemeral and frequent, no SQL or schema change is needed, and presence cleans up on disconnect.
  - Payload via `track`: `{ clientId, name, focus: { cell: {r,c}, placement } }` (extend the existing `presence:${sessionId}` channel from `usePlayers`; color already derives from `name`). Share the active placement as well as the cell, since the clue is what people talk about.
  - Display: tint the partner's active answer path in their color, stronger border on their current cell, small marker on their clue cell. Own focus styling stays as is. Must not hide letters or the solved/read-only state.
  - Color: already derived from the player's name (`colorFor` in `src/PlayerBadge.jsx`), so it is stable across reloads.
  - Edge cases: two people on the same clue (stripes or dual border), crossings (follow the active placement/direction), two-clue cells (mark only the active half), hide indicators once solved.
  - Open decisions: colors only vs. optional name/initials tag (leaning colors only first); highlight whole path + clue cell vs. single cell (leaning whole path); a "N people here" indicator near `InviteButton`/`SessionMenu` (nearly free with Presence).
- ~~Auto color and name, then a presence count (session doc, Later #2)~~ Done as player names: random 1-99 name per browser per session, live roster via Presence, rename with in-session uniqueness, color derived from the name (see `CLAUDE.md`, "Player names"). Follow-ups:
  - "N people here" count, or a collapsed roster on narrow phones (the others row currently wraps under the buttons)
  - Optionally remember the last custom name as the suggestion for new sessions
  - Reserve names while offline (needs server state; today a returning player whose name was taken gets a random number)
  - Same-browser tabs show as one person (shared `clientId`); would need a per-tab id to distinguish them
- `/my-sessions` via `localStorage` (session doc, Later #3)
- Short share URLs, `/s/:sessionId` redirecting to the full URL (session doc, Later #6)
- Session expiry: about 90 days idle, soft expiry first (session doc, Later #4)
- Rate limit session creation; decide whether to delete old idle sessions, whose ids could be listed before migration `0018`

## Accounts

- Show a message when Google sign-in returns with `?error=` (sign-up turned off, or sign-in cancelled); today nothing is shown.

## Authoring and data model

- Authoring UI for the clue bank (needs an auth system first; see `supabase/migrations/0001_create_clue_bank.sql`)
- ~~Board editor, simple version~~ Done as the dev-only editor, now `/author/local`: visual grid/clue/path editor with live validation that exports the same SQL scripts as `add_board_*.sql` (see `CLAUDE.md`). Follow-ups:
  - Load an existing board (by id, from Supabase) for editing
  - Move/reorder clues without re-drawing the path
- ~~Board editor with a draft/published toggle and snapshot-on-publish~~ Done as the authoring epic (`docs/specs/authoring-design.md`): Google sign-in, server-persisted drafts (listed at `/author` then, `/me/boards` since ADR 0011), Fork, and `publish_board` (see `CLAUDE.md`). Published boards stay unlisted until listed in the SQL editor.
- Placements carry a `clueId` resolved against the bank
- Validation rules enforced on write (length match, in-bounds, adjacency, crossing agreement, 2 clues per cell) — `validate-board.mjs` covers these pre-paste; on-write enforcement and the bank rules remain
- Clue metadata for discovery: tags, difficulty, category, dialect (spec)
- Multiple phrasings per answer (spec)
- Auto-fill and generator assistance: suggest bank entries that fit a gap by length (spec)
- Multi-language support: per-language bank or a `locale` field (spec)
- Reverse index of which boards use a clue, or a denormalized `usedInBoardIds` (spec)

## Solver zoom follow-ups

Deferred from [`docs/specs/solver-zoom.md`](specs/solver-zoom.md) (section 5):

- Clue list or side panel on large screens (on the inline-end side, the left in RTL)
- Landscape phone layout (clue bar moves to the side)
- "Zoom to the active word" level
- Other players' cursors on the overview map (needs the shared-focus feature above)
- Double-tap to toggle zoom: blocked by re-tap flipping the word direction in `selectCell`; needs a different gesture
