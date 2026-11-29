-- Fixes the Supabase database linter finding auth_rls_initplan on boards and clue_bank:
-- auth calls wrapped in (select ...) are evaluated once per query instead of once per row.
-- is_author() is wrapped too, since it calls auth.uid() and auth.jwt().
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0010_lint_hardening.sql. Idempotent: safe to run more than once.
--
-- Depends on the policies and is_author() from 0002 and the clue_bank policies from 0005.
-- Re-run this file after re-running 0002 or 0005: they recreate the unwrapped conditions.
--
-- Access rules are unchanged. alter policy keeps each policy's name, roles and command.

begin;

alter policy boards_read_own on boards
  using (owner_id = (select auth.uid()));

alter policy boards_insert_own on boards
  with check ((select is_author()) and owner_id = (select auth.uid()) and status = 'draft');

alter policy boards_update_own_draft on boards
  using      ((select is_author()) and owner_id = (select auth.uid()) and status = 'draft')
  with check (owner_id = (select auth.uid()) and status = 'draft');

alter policy boards_delete_own_draft on boards
  using ((select is_author()) and owner_id = (select auth.uid()) and status = 'draft');

alter policy clue_bank_read_own on clue_bank
  using ((select is_author()) and owner_id = (select auth.uid()));

alter policy clue_bank_insert_own on clue_bank
  with check ((select is_author()) and owner_id = (select auth.uid()));

alter policy clue_bank_update_own on clue_bank
  using      ((select is_author()) and owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

commit;
