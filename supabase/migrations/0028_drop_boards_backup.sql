-- Drop the draft backup made by 0007. A fresh project gets an empty one from running 0007, so this is
-- part of the normal run.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0007. No frontend deploy needed.
-- Idempotent: safe to run more than once. Re-running 0007 makes the table again: re-run this after.
--
-- On a project whose drafts 0007 converted, this permanently deletes the copies of those drafts as they
-- were before. After it, the two checks in supabase/tests/drafts-to-bank-check.sql that read the backup
-- fail because the table is gone.

drop table if exists boards_backup_0007;
