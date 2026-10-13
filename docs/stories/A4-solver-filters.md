# A4 (agent): Solver page filters and exported `listed`

Design: §4.7-4.8. Depends on: **H2 done** (the `listed` column must exist in the database before this deploys). Verify the gate: with the env vars exported, `node -e` a query for `boards?select=id,listed&limit=1` using supabase-js; if it errors on `listed`, stop and say H2 is not done.

## Context to read

`src/pages/HomePage.jsx`, `src/pages/BoardLandingPage.jsx`, `src/SessionPage.jsx` (line with `from('boards')`), `src/boardSql.js`, `add_board_3_two_clue_cell.sql`.

## Change

1. `HomePage.jsx`: `.eq('status', 'published')` becomes `.eq('listed', true)`.
2. `BoardLandingPage.jsx` and `SessionPage.jsx`: add `.eq('status', 'published')` to the board queries, so unknown, draft or removed boards fall into the existing not-found path.
3. `boardSql.js`: the generated `insert` includes `listed` set to `true` and the `on conflict do update set` includes `listed = excluded.listed`; it leaves `owner_id` alone.
4. Update the example row in `scripts/author-golden.expected.txt` if A5 has landed and the file exists (regenerate it and show the diff is only the `listed` lines).
5. CLAUDE.md: update the Data-flow bullet on RLS ("public read where `status = 'published'`") to mention `listed` for the home page.

## Acceptance criteria

- `npm run build` succeeds.
- `npm run dev`: `/` lists board-1, board-2 and board-3; `/b/board-1` and a session URL load.
- Manual: in the SQL editor `update boards set listed = false where id = 'board-3'` (human; revert afterwards) makes board-3 disappear from `/` while `/b/board-3` still loads. Ask the human to do this, or mark it "not verified".
- Generated SQL for a sample board contains `listed` in both the insert and the update.

## Out of scope

Any editor or auth change.
