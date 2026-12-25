# 0004. Schema and board SQL is applied by hand in the Supabase editor

> **Status:** accepted.

- **Context:** Solo project with no Supabase CLI or migration runner; the anon key cannot change schema or boards.
- **Decision:** Write SQL as numbered files in `supabase/migrations/` (or one-off scripts in `supabase/boards/`) and have the user paste them into the SQL editor. Tests live in `supabase/tests/` (e.g. `rls-check.sql`, which ends in `rollback`).
- **Consequences:** Order matters and is documented in `docs/guides/database-changes.md`. Agents must not assume a migration has been run; human run-steps are listed in `docs/backlog.md` until done.
