# A6 (agent): Server-persisted drafts with autosave

Design: §4.4-4.5, §2 (column grants). Depends on: A2, A5 merged; H2 done (check by selecting `boards.owner_id`).

## Context to read

`src/pages/author/AuthorRoutes.jsx`, `src/pages/author/BoardEditor.jsx`, `src/auth/AuthProvider.jsx`, `src/pages/AuthorPage.jsx` (the `author:draft` handling), design §2 for the writable columns.

## Change

1. `src/boardDrafts.js` (pure, no Supabase import): `fromRow(row)` and `toRow(draft)` between a `boards` row and the editor's draft. A stored draft placement is `{ clueCellPos, path, clue, answer }`; the editor's in-memory placement is `{ clueCellPos, path, snapshot: { clue, answer } }`. Row writes include only `title, rows, cols, cells, placements`.
2. `src/pages/author/DraftEditorPage.jsx` at route `/author/:boardId`:
   - load with `select('*').eq('id', id).single()`; show not-found on no row; a row with `status !== 'draft'` opens `readOnly`.
   - autosave: debounce 1.5 s; `update(toRow(draft)).eq('id', id).eq('updated_at', loadedAt).select('updated_at')`. Zero rows returned = conflict: stop autosaving and show "changed elsewhere" with Reload and Overwrite (overwrite re-reads `updated_at`, then saves).
   - a status line: saved / saving / offline-retrying / conflict. Failed saves retry with backoff and keep editing working.
   - mirror every change to `localStorage` key `author:draft:${id}`; on load, if the local copy has newer content than the server, offer to restore it.
   - render `validateBoard` live and Copy SQL exactly as `AuthorPage` does today.
3. Add the route inside `AuthorRoutes`. Temporary creation entry for testing: on the `/author` placeholder, a "New board" button that does `insert({ title, rows: 5, cols: 5, cells, placements: [] })` (cells = all open) and navigates to `/author/:id`. A7 replaces it with the real list.
4. `scripts/draft-roundtrip.mjs`: asserts `fromRow(toRow(d))` equals `d` for a fixture with inline text, including a two-clue cell.
5. CLAUDE.md: add a "Drafts" bullet to Data flow (columns writable, `updated_at` check, local backup).

## Acceptance criteria

- `node scripts/draft-roundtrip.mjs` exits 0; `npm run build` succeeds.
- Manual (signed in, after H1): New board, edit, reload shows the edits; DevTools offline mid-edit shows retrying, back online shows saved; same draft open in two browsers, edit in A then B shows the conflict banner and nothing is lost.
- Manual: a draft id opened signed out or by a second Google account shows not-found.
- Report anything not verified because no sign-in was available.

## Out of scope

The boards list, fork, publish, deleting drafts.
