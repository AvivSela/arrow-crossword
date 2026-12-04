# U3 plan: `board_likes` table (SQL)

> **Status:** target (built: `supabase/migrations/0013_board_likes.sql`). Intent: [README.md](README.md#u3-board_likes-table-sql). Read [plan.md](plan.md) first; story status lives in the README table.

The README's acceptance cases are blocks of `supabase/tests/rls-check.sql`; only running the scripts below proves them. Decision applied: [Q4](plan.md#decisions-on-open-questions).

## User-only steps

1. Supabase dashboard → SQL editor: paste all of `supabase/migrations/0013_board_likes.sql`, run. Expected: success, no rows. Run it a second time; expected: success again.
2. Paste all of `supabase/tests/rls-check.sql`, run. Expected: no error and no `UNEXPECTED SUCCESS`; the transaction rolls back. If the `auth.users` insert fails on a NOT NULL column, follow the note at the top of the file.
3. Optional: Database → Advisors. Expected: no new security finding for `board_likes`.
4. Tell the agent the result (paste any error text).

Until step 2 passes, record U3 as `blocked: awaiting user to run 0013 and rls-check`.

## Stop conditions

- The user reports any error from either script: fix the file and have them rerun; if an **earlier** block of `rls-check.sql` fails, report it, do not edit that block or policy.
- `board_likes` already exists in the live project with another shape.
- A requirement would need public counts, an update path, or a user id on `solver_sessions`.
