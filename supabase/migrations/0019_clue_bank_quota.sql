-- A limit on how many clues one author can store: 10,000, archived ones included (nothing is ever
-- deleted, and a limit on active clues only could be passed by archiving).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0018_close_session_reads.sql. Idempotent: safe to run more than once. It does not depend on
-- a frontend deploy. Re-running 0005 or 0012 keeps it.
--
-- Existing rows are not checked or changed. An author already at or over the limit keeps every clue
-- and can still read, edit and archive them, and reuse one (an upsert of a stored pair included);
-- only a new row is refused.

begin;

-- Inserts of one owner take turns (a lock held until commit), so concurrent ones cannot step over the
-- limit together; this relies on read committed, where the count sees what the previous holder
-- committed. A multi-row insert counts its own earlier rows.
-- Runs after clue_bank_guard (triggers fire in name order), so new.clue is already trimmed.
create or replace function clue_bank_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  -- a stored pair adds no row: leave it to the unique constraint, so an upsert works at the limit
  if exists (select 1 from clue_bank
              where owner_id = new.owner_id and clue = new.clue and answer = new.answer) then
    return new;
  end if;
  if (select count(*) from clue_bank where owner_id = new.owner_id) >= 10000 then
    raise exception 'clue limit reached (10000)' using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function clue_bank_quota() from public, anon, authenticated;
drop trigger if exists clue_bank_quota_insert on clue_bank;
create trigger clue_bank_quota_insert before insert on clue_bank
  for each row execute function clue_bank_quota();

commit;
