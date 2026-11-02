# A8 (agent): Client-side Fork

Design: §3 ("Fork is client-side"). Depends on: A7 merged.

## Context to read

`src/pages/author/MyBoardsPage.jsx`, `src/pages/author/DraftEditorPage.jsx`, `src/boardDrafts.js`.

## Change

1. `src/boardDrafts.js`: add pure `forkRow(publishedRow)` returning `{ title, rows, cols, cells, placements }` where each placement is `{ clueCellPos, path, clue: snapshot.clue, answer: snapshot.answer }`. Snapshot text is copied as inline text; no ids, no `snapshot`.
2. Extend `scripts/draft-roundtrip.mjs` with a fork case: published fixture, `forkRow`, then `fromRow(...)` renders the same clues and answers.
3. Fork action: on `MyBoardsPage` for published boards the author owns, and on the read-only editor view of a published board. It reads the board (`select('*').eq('id', id).single()`), calls `forkRow`, inserts it as a new draft (title unchanged), and navigates to the new `/author/:newId`.
4. Show the quota error readably, as in A7.
5. Readonly editor view: show a "published, unlisted/listed" banner and the Fork button.

## Acceptance criteria

- `node scripts/draft-roundtrip.mjs` exits 0; `npm run build` succeeds.
- Manual: forking a published board gives an editable draft whose clues and answers equal the original's, and `validateBoard` reports no errors for a board that was valid. Forking does not modify the original (check `updated_at` unchanged).
- Forking `board-2` works only after H4's claim step (legacy boards are ownerless); until then the button is absent for rows not owned by the user. Report this as "not verified" if H4 has not happened.

## Out of scope

Publish, unpublish, forking other authors' boards from the public list.
