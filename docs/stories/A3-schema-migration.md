# A3 (agent): Write the `0002` migration and the RLS tests

Design: §2, §6 (RLS check). Depends on: none. You only write files; a human runs them (H2).

## Context to read

`supabase/migrations/0001_create_clue_bank.sql`, `add_session_sharing.sql`, `test-connection.mjs`, CLAUDE.md "Database changes".

## Change

1. `supabase/migrations/0002_boards_authoring.sql`: copy the SQL in design §2 verbatim (functions, columns, backfill, defaults, constraints, grants, trigger, quota, policies). Add a header comment: purpose, "run by hand in the SQL editor", idempotent, and that `set_updated_at()` comes from `0001`. Do not add `publish_board` (that is A9, file `0003`).
2. `supabase/tests/rls-check.sql`: the transactional test from design §6 ("RLS check without a test suite"), with the expected result written as a comment after each statement and ending in `rollback`.
3. `rls-smoke.mjs` (repo root, style of `test-connection.mjs`, reads `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` from `process.env`): with the anon key only, assert
   - `select` on `boards` returns only rows with `status = 'published'`;
   - `insert`, `update` and `delete` on `boards` are rejected;
   - creating a session and calling `set_cell` still works;
   - `publish_board` is rejected: if the RPC does not exist yet (PostgREST code `PGRST202`) print "SKIP publish_board (not deployed)" and continue; if it exists, require a permission error.
   Print one PASS/FAIL line per check; exit 1 if any FAIL.
4. CLAUDE.md: add `rls-smoke.mjs` to Commands, and add a `supabase/tests/` mention under "Database changes".

## Acceptance criteria

- `node rls-smoke.mjs` run against the current (pre-migration) database exits 0 with the `publish_board` line as SKIP (requires the env vars exported).
- The SQL in `0002` has no reference to objects that don't exist at that point (read it top to bottom once, listing each referenced table, column and function and where it is created). Report the list.
- `0002` contains no `publish_board`, no `clue_bank` changes, and re-running any single statement is safe (`if not exists` / `drop ... if exists` / `create or replace`).

## Out of scope

Running anything against Supabase, frontend changes, `publish_board`.
