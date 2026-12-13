-- Leave the API roles only the column inserts on solver_sessions (0017). A project that grants every
-- privilege on new tables also gave them others, which nothing uses.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0018. No frontend deploy needed.
-- Idempotent: safe to run more than once. Re-running 0000 does not bring the privileges back.

begin;
  -- Revoking at table level also drops the column grants, so they are granted again.
  revoke all on solver_sessions from anon, authenticated;
  grant insert (id, board_id, filled_cells) on solver_sessions to anon, authenticated;
commit;
