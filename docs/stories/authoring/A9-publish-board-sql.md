# A9 (agent): Write `publish_board` and extend the tests

Design: §3 ("`publish_board`"). Depends on: A3 merged. You only write files; a human runs them (H3).

## Context to read

`supabase/migrations/0002_boards_authoring.sql`, `supabase/tests/rls-check.sql`, `rls-smoke.mjs`.

## Change

1. `supabase/migrations/0003_publish_board.sql`: the `publish_board` function and its `revoke ... from public, anon` / `grant ... to authenticated`, copied from design §3. Header comment as in `0002`. (The design doc's §2 says one migration; this keeps `0002` unchanged since it will already have been run. Add one sentence to the design doc §3 saying `publish_board` ships as `0003`.)
2. `supabase/tests/rls-check.sql`: append a block (still inside the rolled-back transaction) in which author A creates a draft with two placements using inline `clue`/`answer`, calls `publish_board`, then asserts with expected-result comments:
   - status `published`, `listed = false`, `published_at` set;
   - placements are `p1`, `p2`, each with `snapshot.clue`, `snapshot.answer` (whitespace stripped) and `snapshot.length` equal to the path length;
   - a client-supplied `snapshot` in the draft is ignored;
   - `update boards set title = 'x'` on the published row affects 0 rows;
   - author B calling `publish_board` on A's board raises "board not found";
   - publishing an empty-placements draft raises "a board needs at least one clue";
   - a clue of 201 characters raises the clue error.
3. `rls-smoke.mjs`: the `publish_board` check now requires a permission error (remove the SKIP path only if you replace it with a flag; keep the SKIP when the RPC is missing).

## Acceptance criteria

- `node rls-smoke.mjs` exits 0 on the current database (publish_board SKIP or denied).
- Read the SQL once and list every object it references and where it is created; report it.
- `0003` contains only `publish_board` and its grants, and is safe to re-run (`create or replace`).

## Out of scope

Running SQL, UI, an `unpublish` function.
