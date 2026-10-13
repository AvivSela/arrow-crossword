# A7 (agent): "My boards" list

Design: §4.3. Depends on: A6 merged.

## Context to read

`src/pages/author/AuthorRoutes.jsx`, `src/pages/author/DraftEditorPage.jsx`, `src/boardDrafts.js`.

## Change

1. Replace the `/author` placeholder with `src/pages/author/MyBoardsPage.jsx`: `select('id, title, status, listed, rows, cols, updated_at').order('updated_at', { ascending: false })` (RLS returns the author's own rows plus public ones, so also filter `.eq('owner_id', user.id)`).
2. Each row: title, size, a status badge (draft / published / removed, plus "listed" or "unlisted" for published), updated time (relative is fine), link to `/author/:id`, and for drafts a Delete button with an inline confirm (`delete().eq('id', id)`).
3. A "New board" button (move the temporary one from A6 here; new dialog asks title, rows, cols with the 1-15 range from `MAX_SIZE`).
4. Show a readable message when the insert fails with the quota error (code `54000`, message contains "board limit").
5. Empty state, loading state and error state with retry, using `Message` components.

## Acceptance criteria

- `npm run build` succeeds.
- Manual (signed in): create two boards, both appear newest first; delete one with confirm; a deleted board's URL shows not-found.
- Quota: with `0002` applied, ask the human to run a loop insert of 50 boards for the test account (or report "not verified"); the 51st New board attempt shows the quota message, not a raw error.
- Another account's boards never appear in the list.

## Out of scope

Fork, publish, pagination (50-board cap makes it unnecessary).
