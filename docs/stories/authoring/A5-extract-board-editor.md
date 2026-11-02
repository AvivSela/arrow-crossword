# A5 (agent): Extract `BoardEditor` from `AuthorPage`

Design: §4.1. Depends on: none. Must be behavior-neutral.

## Context to read

`src/pages/AuthorPage.jsx`, `src/boardSql.js`, CLAUDE.md `/author` bullet.

## Change

1. Before touching code, create `scripts/author-golden.mjs`: imports `boardSql.js` and `validateBoard.js`, builds one fixed multi-clue board (include a two-clue cell and a bent path), prints `boardToSql(draft)` and the `validateBoard` result to stdout. Save its current output as `scripts/author-golden.expected.txt`.
2. Move everything from `renderGrid` (and the editing state and handlers it needs) into `src/pages/author/BoardEditor.jsx` with props `{ value, onChange, readOnly }`, where `value` is the draft object and `onChange(nextDraft)` replaces it. No `localStorage`, no routing, no file import/export buttons inside it (those stay in the page wrapper).
3. `AuthorPage.jsx` becomes a thin wrapper: owns the draft, the `author:draft` `localStorage` autosave, JSON import/export and Copy SQL, and renders `<BoardEditor>`.
4. `readOnly` disables all editing controls and pointer handlers, but still renders the grid and validation list.

## Acceptance criteria

- `node scripts/author-golden.mjs | diff - scripts/author-golden.expected.txt` prints nothing (`boardSql`/`validateBoard` untouched).
- `npm run build` succeeds.
- Manual in `npm run dev` at `/author` (or `/author/local` if A2 landed): set size, toggle blocks, add a clue and its path, type clue/answer, see live errors, Copy SQL, reload and the draft is restored, JSON export then import restores it. Report each as done.
- `git diff --stat` shows `boardSql.js`, `validateBoard.js` and `boardRender.js` unchanged.

## Out of scope

Server persistence, new rules, visual changes.
