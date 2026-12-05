# Arrow Crossword — Shared Session Flow Design
> **Status:** implemented. **Authority:** session URLs, sharing and presence behaviour.

2026-10-07

## Goal

A user opens a board URL, starts a new session, and shares the session link. Friends open it and solve together in real time. No signup and no nickname prompt. Each player is auto-assigned a short name (a random number) that they can rename, and everyone in the session sees who is there.

Stack constraints: React + Vite, Supabase (Postgres + realtime), anon key only, no auth. SQL is applied by hand (`add_session_sharing.sql`).

## Personas and devices

| Persona | Role | Notes |
| --- | --- | --- |
| Couple / two friends | Primary | 2–3 people, usually chatting. 10–30 minute sessions. |
| Small friend group | Secondary | 3–6 people, link dropped in WhatsApp. |
| Solo | Supported | Same flow, one person. No special-casing. |
| Classroom | Out of scope | Would need teacher controls and moderation. |

**Phone-first** (links arrive via WhatsApp), desktop a first-class second target. Success metric: a friend taps the link and is typing in about 5 seconds.

## Page map

| Route | Purpose | Data | Loading | Empty | Error |
| --- | --- | --- | --- | --- | --- |
| `/` | List published boards | `boards` where `status='published'` (id, title, rows, cols) | Skeleton cards | "No puzzles yet" | "Couldn't load puzzles" + Retry |
| `/b/:boardId` | Board landing: empty-grid preview and **Start new session** | One `boards` row | Title and grid skeleton | n/a | Missing/unpublished board goes to not-found. Network error shows Retry. |
| `/b/:boardId/s/:sessionId` | Session solver. The URL is what gets shared. | Board row, session row, realtime subscription on that row | Grid skeleton, input disabled | New session: empty grid and **Invite friends** button | See "Solver error cases" below |
| `*` (not found) | One screen for unknown route, unavailable board, unknown session | none | n/a | n/a | Three messages: "Puzzle isn't available", "Session not found", "Page not found". Each links to `/`. |

Solved is **not** a page. It is an overlay/banner on the session page, so the shared link keeps working after completion.

Later: `/my-sessions` (this browser's sessions via `localStorage`), `/s/:sessionId` (short share URL redirecting to the full one).

### Solver error cases

- **Unknown or invalid `sessionId`:** not-found screen, "Session not found", plus "Start a new one on this board".
- **Board unpublished while a session exists:** read-only "this puzzle isn't available right now" message. Progress is kept.
- **Realtime dropped:** small "reconnecting…" pill. Typing stays enabled and writes are queued and flushed on reconnect.
- **Write failure:** the cell reverts and a toast says "Couldn't save, retrying".

### Rules that apply everywhere

- Never show a blank screen. Every failure has one message and one exit.
- The solver page **never creates a session implicitly**. The current `upsert`-on-load in `App.jsx` goes away. Only "Start new session" creates a row, so a mistyped URL can't spawn junk sessions.
- The board id appears in the session URL even though the session row knows its board. This allows a clear error ("session belongs to a different board") and shows the title before the session loads.

## Scenarios

### A. Host starts a session and shares the link

1. The host opens `/` and taps a board, which goes to `/b/board-2`.
2. The landing page shows the empty grid preview and **Start new session**.
3. The host taps it. The client generates a UUID and inserts a `solver_sessions` row `{id, board_id, filled_cells: {}}`.
4. The app navigates to `/b/board-2/s/<uuid>`. The grid is empty and **Invite friends** is prominent.
5. Invite uses `navigator.share` on mobile (includes WhatsApp), with clipboard copy as the desktop fallback and a "Link copied" toast.
6. The host is already solving while waiting. The URL is the only thing to share.

### B. Friend joins from the link

1. The friend taps the link and the browser opens `/b/board-2/s/<uuid>`.
2. The page loads the board and session, and letters already typed appear immediately.
3. No signup, no nickname prompt. The friend gets a random name (shown as a chip next to Invite) and appears in everyone else's roster. The friend taps a cell and types.
4. A realtime subscription delivers others' letters in about 1–2s, and theirs reach the host the same way.

Mobile: tapping an answer cell opens the Hebrew keyboard, focus auto-advances along the placement's path, and tapping a clue cell selects that word and highlights its path. The grid scales to viewport width with no horizontal page scroll, and Invite stays reachable.

Desktop: typing goes directly into the focused cell. Arrow keys move between cells, Backspace clears and steps back, Tab jumps to the next word. The grid is centered with a max size.

Same page and flow on both; only input affordances differ.

### C. Two people type in the same cell or at the same time

Today each keystroke writes the whole `filled_cells` object, so a stale write erases the other person's letter.

1. **Different cells at the same moment:** both letters survive. Writes go through `set_cell(session_id, "r,c", letter)`, an atomic jsonb merge, instead of a whole-object update. Clearing a cell removes the key.
2. **Same cell, different letters:** last write wins. No locking and no conflict dialog. The loser's cell flips to the winner's letter via realtime.
3. **Own-keystroke echo:** your own optimistic letter must not flicker when the realtime echo arrives. Incoming rows are treated as the source of truth only for cells you haven't touched in roughly the last second.
4. **Offline or dropped connection:** typing continues locally, pending writes are queued and flushed on reconnect, and the post-reconnect re-fetch merges on top of the queue.

Nobody's progress is silently erased. The worst case is two people fighting over one cell, and both can see it.

### D. Someone returns later

1. They open the same URL from history, a chat scroll-back or a bookmark.
2. The page loads the session and shows all saved letters, then resumes realtime.
3. A solved session shows the grid with the Solved banner.
4. There is no expiry for now (see Decisions), so old links keep working.
5. MVP gap: the only way to find the link again is the browser or the chat. `/my-sessions` is the later fix.

### E. Link for an unpublished board

1. **Landing page `/b/:boardId` or a new visit:** RLS returns nothing for an unpublished board, so the page shows "This puzzle isn't available right now" and a link to `/`.
2. **Existing session link, board unpublished after the session began:** the board row is unreadable, so the grid can't render. The page shows the same message plus "Your progress is saved and will come back if the puzzle returns".
3. Session rows are never deleted or altered on unpublish, so republishing restores them.
4. A materially changed board should get a **new board id** rather than being republished in place, because old `filled_cells` would no longer line up with the cells.
5. RLS makes an unpublished board indistinguishable from a missing one. That is accepted.

### F. Session completed ("Solved!")

1. After every `filled_cells` change, each client checks locally that every answer cell matches the expected letter from `placement.snapshot.answer`. Crossings are already consistent via publish-time validation.
2. When the last letter lands, every connected client shows a Solved overlay. No extra write is needed to agree on the result.
3. The overlay offers **View grid**, **Play again** (scenario G) and **Back to puzzles**.
4. The first client to detect completion calls `mark_completed(session_id)`, which stamps `completed_at` once and is idempotent.
5. Once solved, cells are read-only (enforced in the UI and in `set_cell`). Reopening the link shows the solved board.

### G. Fresh start on the same board

1. The session menu has **Start a new session on this board**, the same action as on the landing page.
2. It creates a new session row and navigates to the new URL. The old session is untouched.
3. Friends in the old session are not moved. The host shares the new link.
4. There is no reset on an existing session (see Decisions).

### H. Two people end up with the same name

1. A player taps their own chip, types a new name and saves. The name is saved in `localStorage` and published through Presence, so others see it within a couple of seconds.
2. A name that someone online already uses (ignoring case and extra spaces), an empty name, or one that is too long is rejected inline. The old name stays.
3. If two players save the same name at the same moment, or both join with the same random number, the one with the larger `clientId` loses. It gets a free random number and a short note saying why.
4. Names are not reserved while someone is offline. A returning player whose name was taken meanwhile loses the tie-break and gets a random number.
5. Several tabs of one browser share one `clientId`, so they appear as a single person.

## Decisions

| # | Topic | Decision | Revisit when |
| --- | --- | --- | --- |
| 1 | Session privacy | **Link is the secret.** Unlisted, UUID in the URL; sessions cannot be listed ([ADR 0014](../decisions/0014-sessions-read-by-id.md)). | If sessions become private to accounts. |
| 2 | Player identity | **Auto name, no accounts. Shipped.** Each browser gets a random 1-99 name per session, stored in `localStorage` (`player:${sessionId}` = `{ name, clientId }`), never a nickname prompt. The player can rename (1-12 letters, digits, spaces). Names are unique among people online (case- and whitespace-insensitive), best-effort with no server arbiter. Color is a hash of the name. | If names need to be reserved while offline, or tied to a person across browsers (needs server state or auth). |
| 3 | Presence / cursors | **Presence roster shipped**, via Supabase Realtime Presence on `presence:${sessionId}` (no table). Everyone sees the others' names. **Cursors and shared clue focus are still deferred**, only if people step on each other. | After first real play sessions. |
| 4 | Check / hints | **Completion only** for the MVP. Next: manual **Check** button (client-side, ephemeral). Reveal and live auto-check are skipped. | After first real play sessions. |
| 5 | Session lifetime | **Forever** for now, but `created_at` and `last_active_at` are recorded from day one. Later: about 90 days idle with soft expiry. | When row count or abandoned links matter. |
| 6 | Reset | **No reset.** Fresh start means a new session. Later: "Clear this word", not a full reset. | If users ask to clear their own mistakes. |

### Still open

- Per-letter attribution (`filled_cells` values would change from `"ש"` to `{ch, by}`). Deferred, since it is a bigger migration. The likely "by" key is the player's `clientId`, which is per browser rather than per person, and a name can change, so store the `clientId` and not the name.
- Whether `/my-sessions` and short share URLs are worth building after launch.
- Letter-entry details on mobile Hebrew keyboards (per-letter versus per-word input), to be settled while building the solver.
- Exact retention window if and when expiry is added.

## Technical gaps

All covered by `add_session_sharing.sql` unless noted.

| # | Gap | Fix | Change |
| --- | --- | --- | --- |
| 1 | Concurrent typing clobbers letters (known whole-object write issue) | `set_cell(session_id, key, letter)` RPC doing an atomic jsonb merge and bumping `last_active_at` | New function, granted to `anon` |
| 2 | No session metadata | `created_at`, `last_active_at`, `completed_at` columns | Columns |
| 3 | Solver page auto-creates sessions | Frontend only: "Start new session" does a plain insert | None |
| 4 | Anyone can overwrite `filled_cells` or `board_id` via direct update | Drop the open UPDATE policy. Writes go through `set_cell` and `mark_completed`. | RLS policy |
| 5 | New sessions could be inserted pre-filled | INSERT policy requires `filled_cells = '{}'` and no `completed_at` | RLS policy |
| 6 | Session enumeration (Decision 1) | Closed: no SELECT on the table, reads through `get_session(id)`, sync by Realtime Broadcast from a trigger ([ADR 0014](../decisions/0014-sessions-read-by-id.md)). | Migrations `0017`, `0018` |
| 7 | Unpublished boards vs. sessions | RLS already hides the board. Sessions are kept. | None |

**Deployment note:** running the SQL removes direct UPDATE for `anon`, so the current `App.jsx` write path (`.update({ filled_cells })`) stops working. Deploy the frontend change to `supabase.rpc('set_cell', ...)` together with the SQL.

## Build order

### MVP

1. Run `add_session_sharing.sql` and switch writes in `App.jsx` to `set_cell` (fixes clobbering).
2. Add a router and the routes `/`, `/b/:boardId`, `/b/:boardId/s/:sessionId` and not-found. Remove the hardcoded `BOARD_ID`/`SESSION_ID`.
3. Board landing with **Start new session** (insert, then navigate).
4. Session page: load by URL params, error states, realtime subscription, reconnecting pill, optimistic-echo handling.
5. **Invite friends** (`navigator.share` with clipboard fallback).
6. Mobile-first grid and input: Hebrew keyboard, auto-advance, clue-tap word selection, keyboard navigation on desktop.
7. Solved detection, overlay, `mark_completed`, read-only after solve.
8. Home board list, and "new session on this board" in the session menu.

### Later

1. Manual **Check** button.
2. ~~Auto color and name, then presence count.~~ Done (names, roster, rename; a count is still open, see `docs/backlog.md`).
3. `/my-sessions` via `localStorage`, and "Clear this word".
4. Session expiry (about 90 days idle, soft expiry first).
5. ~~Hardening: close session enumeration (`get_session` RPC plus Realtime Broadcast).~~ Done ([ADR 0014](../decisions/0014-sessions-read-by-id.md)).
6. Cursors, per-letter attribution, short share URLs.
