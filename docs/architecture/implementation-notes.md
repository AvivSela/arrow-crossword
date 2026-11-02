# Implementation notes
> **Status:** current (describes the code as it is). If it disagrees with the code, the code wins; fix the note. **Intent** lives in `docs/specs/`.

Detail moved out of `CLAUDE.md` (Q20 of `docs/stories/quality/README.md`) so that file stays short. The text is the former "Current implementation status" paragraph and "Data flow (current MVP)" bullets, unchanged except where marked; `CLAUDE.md` keeps a summary of each section and links here.

## Implementation status

The code only implements the single-board MVP described in `docs/archive/mvp-guide.md`, not the full spec above.

### Clue bank

Every clue lives in `clue_bank` (per-author private, queried only through `src/clueBank.js`): a draft placement stores `{ clueCellPos, path, clueId }` and nothing else, and publishing freezes each clue's text into `placement.snapshot`. A clue's **answer is immutable** (the DB rejects changing it; a different answer is a new bank entry) and its text is editable only on the `/author/clues` "My clues" page (`MyCluesPage.jsx`), where one edit reaches every draft that uses it; clues are **archived** (`archived_at`), never deleted, and an archived clue still resolves in drafts but is hidden from the editor's picker. Committing a clue in the board editor is find-or-create on the unique `(owner_id, clue, answer)` (`findOrCreateClue`), and editing a linked clue's text in the editor **relinks** (drops `clueId`, then commits the new pair) instead of editing the bank entry. Published boards read only `snapshot`, so bank edits never change them; a published typo is corrected from the read-only editor view: for the board's owner, a placement whose bank text differs from its snapshot shows a "Refresh clue text" button that calls `refresh_snapshot` (needs `0009`; boards published before the bank have no `clueId` and still need fork and republish). The authoritative plan, with decisions, is `docs/stories/clue-bank/README.md`.

### Routing and sessions

The app is routed (`react-router-dom`): `/` lists published boards, `/b/:boardId` is the landing page that creates a session (session rows are inserted only by `createSession` in `src/sessions.js`, reached through the `useStartSession(boardId)` hook, which creates then navigates; the landing page, the solved overlay's "Play again" and `src/SessionMenu.jsx`'s "new session on this board" all use it, and the solver page never creates one implicitly), and `/b/:boardId/s/:sessionId` (`src/SessionPage.jsx`) is the shareable solver URL (board/session ids come from the URL; unknown ones render a not-found screen).

### Solver

The solver renders the full grid derived from `board.cells` + all of `board.placements` (via `src/boardRender.js`'s `analyzeBoard`/`getCellInfo`, per the spec's derived-rendering logic), so multi-clue boards and crossings render correctly; there's realtime sync, solved detection with `SolvedOverlay.jsx` (cells go read-only once solved; `mark_completed` stamps `completed_at`), and a "⋯" `SessionMenu` beside `InviteButton` (new session with an inline confirm while unsolved, link back to `/`), and a `PlayerBadge` name chip with a live roster of the other people in the session (`PlayerChips`, see "Player names" below).

### Build order

Steps 1–8 of the guide are done, plus Check/Reveal buttons in the toolbar (see "Check / Reveal" below). Treat the guide as the current build order and the spec as the target architecture once the MVP is validated.

## Data flow (current MVP)

### Tables and RLS

Supabase Postgres holds two tables: `boards` (geometry + placements, RLS: public read where `status = 'published'`; the home page additionally filters `listed = true`, while `BoardLandingPage`/`SessionPage` load any `published` board, listed or not, and treat draft/removed/unknown ids as not-found; `boardSql.js` exports `listed = true` and leaves `owner_id` alone) and `solver_sessions` (one row per session holding `filled_cells` as `{"r,c": letter}`, keyed by cell coordinate rather than array index so a cell shared by two placements' paths — a crossing — resolves to one shared entry; RLS: open read for `anon`, insert only with empty `filled_cells`, and no direct update once `supabase/history/add_session_sharing.sql` is applied — writes go through the `set_cell`/`mark_completed` RPCs; no auth yet).

### Realtime

`solver_sessions` is added to the `supabase_realtime` publication; `SessionPage.jsx` subscribes to `postgres_changes` (`UPDATE`) on its own session row so every open tab reflects the same fill state within ~1-2s.

### Sessions and `set_cell`

Every session is its own row, created from the board landing page and shared by URL (`/b/:boardId/s/:sessionId`); there are no accounts or server-side per-user model, only a lightweight in-session "player name" (below). Letters are written per cell through the `set_cell` RPC (`supabase/history/add_session_sharing.sql`, which must be run before the app can type) rather than by overwriting `filled_cells`. See `docs/specs/shared-session-flow.md`.

### Player names

**Player names** (`src/PlayerBadge.jsx`, `usePlayers(sessionId)`): each browser gets a random 1-99 name per session, stored in `localStorage` as `player:${sessionId}` = `{ name, clientId }` (older `{ n, clientId }` and bare-number values still load). It is shared through Supabase Realtime **Presence** on a separate `presence:${sessionId}` channel (key = `clientId`, payload `{ clientId, name }`), so there is no table or SQL and the roster disappears with the tab. Tapping your own chip renames it (1-12 letters/digits/spaces). Names are unique among people currently online, compared case- and whitespace-insensitively; this is best-effort with no server arbiter, so on a clash the larger `clientId` loses and falls back to a free random number (shown via `notice`). Names aren't reserved while offline. `readOthers` dedupes by `clientId` because several tabs of one browser share an identity. Chip color is a hash of the name (`colorFor`); keep the hash well-mixed, since names like "41"/"42" must not land on near-identical hues.

### Pencil mode

**Pencil mode** (`pencil_cells` column, `set_pencil_cell` RPC, `supabase/history/add_pencil_cells.sql`): a toggle in `SessionPage.jsx` (Alt+P) makes typing write tentative letters to a second `{"r,c": letter}` map, shared live like `filled_cells`. A cell holds a pen or a pencil letter, never both: `set_cell` also drops the cell's pencil entry, and `set_pencil_cell` is ignored when a pen letter exists. `isSolved` reads only `filled_cells`, so pencil never counts toward solved. The page loads with `select('*')` and defaults `pencil_cells` to `{}` so it still works before the SQL is run (pencil writes just fail).

### Check / Reveal

**Check / Reveal** (`checked_cells` column, `set_checked_cells` RPC, `supabase/history/add_check_marks.sql`): the toolbar's בדיקה/חשיפה menus act on the cursor cell or the active word. Check compares pen letters to `expectedLetter(analysis, key)` (`boardRender.js`) on the client and stores the wrong ones in `checked_cells` (`{"r,c": true}`), shared live and drawn with a red tint that fades after ~3s (the checking client clears it for everyone via `set_checked_cells`, also on unmount; correct cells get a local 1s green flash, never stored); empty cells and pencil letters are never marked. `set_cell` also drops a cell's mark, so typing over it clears it. Reveal just writes the answer letter through `set_cell`. Answers are computed client-side (no auth, same trust model as the rest). The page defaults `checked_cells` to `{}` so it loads before the SQL is run, but Check fails until then.

### Drafts, fork and publish

**Drafts** (`src/boardDrafts.js`, `src/pages/author/DraftEditorPage.jsx`, route `/author/:boardId`): an author's draft lives in its `boards` row. `toRow(draft)` writes only the grant-allowed columns `title, rows, cols, cells, placements`, with each stored placement as `{ clueCellPos, path, clueId }`, or `{ clueCellPos, path }` while the clue is pending (uncommitted text is not on the server; it survives a reload only in the `author:draft:${id}` localStorage copy); `fromRow(row, bank)` resolves `clueId` through the bank `Map` (`listAllForResolution()`) into the editor's `snapshot: { clue, answer }` shape (an unresolvable id loads blank and the usual clue errors flag it; legacy inline fields are ignored) and reads published rows' frozen snapshots, so a non-draft opens `readOnly`. Publish is blocked until every placement is committed (`clue-uncommitted`; a repeated `clueId` is only a `clue-duplicate` warning). The id is not a written column, so `fromRow` takes it from the loaded row. Autosave debounces 1.5s and does `update(...).eq('id', id).eq('updated_at', loadedAt).select('updated_at')`: zero rows means a conflict, which halts autosave until Reload or Overwrite (Overwrite re-reads `updated_at` first). A request that never reached the server retries with backoff (2s doubling to 30s, and on `online`); a server rejection (e.g. empty title) shows the message and waits for the next edit. Every change is mirrored to `localStorage` `author:draft:${id}` as `{ draft, dirty }`; on load, a dirty copy that differs from the server's is offered for restore. Foreign and signed-out ids are not-found (RLS hides the draft). `src/boardDrafts.test.js` guards the mapping. New drafts are created from the `/author` boards list (insert of blank cells, then navigate to `/author/:id`). **Fork** is client-side (`forkBoard` in `src/pages/author/boardActions.js`): it reads a published board with `select('*')`, inserts `forkRow(row, idByPair)` (pure, in `boardDrafts.js`: same title/size/cells, each placement as `{ clueCellPos, path, clueId }`, no ids; `forkBoard` first runs a batch find-or-create of the snapshot pairs into the forker's own bank) as a new draft and navigates to `/author/:newId`; the original is untouched. The Fork button shows on `MyBoardsPage` for published rows (the list is already owner-filtered) and on the read-only editor view only when `row.owner_id` is the signed-in user, next to a "published, listed|unlisted" banner. **Publish** (the draft editor, hidden once the row is not a draft): the button is disabled while `validateBoard` has errors, autosave is not `saved` (unsaved, retrying, conflict) or a publish is running. Click shows an inline confirm ("Publishing locks this board; to change it later you fork. It will be unlisted..."); confirm runs `flushSave()` (cancels the debounce, waits out an in-flight save, saves again until clean), then `supabase.rpc('publish_board', { p_board_id })`. Success navigates to `/b/:id` with router state `{ published: true }`, which `BoardLandingPage` reads once (then clears) to show "Published, unlisted. Share this link." with a copy-link button. An RPC error shows the server message inline; "only a draft can be published" reloads the board instead. Published boards are **unlisted until you list them**: `publish_board` sets `listed = false`, and listing (or taking down) is a SQL-editor step, see the moderation queries in `docs/specs/authoring-design.md` section 5. Quota failures use `insertErrorMessage` (now in `src/supabaseErrors.js`), shared with the New board form. Legacy `board-1..3` are ownerless, so they can't be forked until the H4 claim step.

### Supabase client

`src/supabaseClient.js` is the only Supabase client instance; import it rather than creating new clients.
