-- Clue bank belongs to an author: owner column, private RLS, validation, immutable answer.
-- See docs/stories/clue-bank/README.md, story B1.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0001 and 0002.
-- Idempotent: safe to run more than once (add column if not exists, drop ... if
-- exists before every constraint/trigger/policy, create or replace for functions;
-- the backfill only touches rows with no owner).
--
-- BEFORE RUNNING: execute `select count(*) from clue_bank;` and note the result.
--   * 0 rows: run the script as it is.
--   * Any rows: paste the owning author's uid (Authentication -> Users) into
--     v_owner in the first DO block below. Without it the script stops with a
--     message and changes nothing.
--
-- Depends on set_updated_at() (0001) and is_author() (0002).
--
-- After this runs, only the signed-in (non-anonymous) author who owns a row can
-- read it, insert (clue, answer) or update (clue, archived_at). Nobody can delete
-- (no policy, no grant): retire a clue with archived_at instead. `answer` never
-- changes after insert; `length` is always derived from it; `clue` is stored
-- trimmed. The bidi-override range is written as \u escapes (U+202A-202E,
-- U+2066-2069) so the invisible characters cannot be lost when this file is
-- copy-pasted.

-- 1. Owner column, backfilled before it becomes NOT NULL.
alter table clue_bank
  add column if not exists owner_id    uuid references auth.users (id) on delete cascade,
  add column if not exists archived_at timestamptz;

do $$
declare
  v_owner uuid := null;   -- <== paste the owning author's uid here if clue_bank already has rows
  n int;
begin
  select count(*) into n from clue_bank where owner_id is null;
  if n > 0 then
    if v_owner is null then
      raise exception 'clue_bank has % row(s) with no owner: set v_owner at the top of this script', n;
    end if;
    update clue_bank set owner_id = v_owner where owner_id is null;
  end if;
end $$;

alter table clue_bank alter column owner_id set not null;
alter table clue_bank alter column owner_id set default auth.uid();
alter table clue_bank alter column id       set default gen_random_uuid()::text;

-- 2. Content rules (same as boards: clue-text and answer-charset in validateBoard.js).
alter table clue_bank drop constraint if exists clue_bank_text_check;
alter table clue_bank add  constraint clue_bank_text_check check (
      clue = btrim(clue)
  and char_length(clue) between 1 and 200
  and clue !~ '[\u0001-\u001F\u202A-\u202E\u2066-\u2069]'   -- control + bidi-override chars
  and answer ~ '^[\u05D0-\u05EA]{1,30}$'                    -- Hebrew letters only
);

alter table clue_bank drop constraint if exists clue_bank_owner_clue_answer_key;
alter table clue_bank add  constraint clue_bank_owner_clue_answer_key unique (owner_id, clue, answer);

-- 3. Derived and immutable columns.
create or replace function clue_bank_guard()
returns trigger language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.clue := btrim(new.clue);
  if tg_op = 'INSERT' then
    new.length := char_length(new.answer);
  elsif new.answer is distinct from old.answer then
    raise exception 'the answer of a clue cannot be changed; create a new clue';
  end if;
  return new;
end $$;

drop trigger if exists clue_bank_guard on clue_bank;
create trigger clue_bank_guard before insert or update on clue_bank
  for each row execute function clue_bank_guard();

-- updated_at: clue_bank_set_updated_at already exists from 0001.

-- 4. Privileges. owner_id, length, tags and id are never written by a client.
--    archived_at is insertable only so that an upsert can un-archive a row.
revoke all on clue_bank from anon, authenticated;
grant select on clue_bank to authenticated;
grant insert (clue, answer, archived_at) on clue_bank to authenticated;
grant update (clue, archived_at)         on clue_bank to authenticated;

-- 5. RLS: private to the owner, no delete policy.
drop policy if exists "Anyone can read clue bank" on clue_bank;       -- name from 0001
drop policy if exists clue_bank_read_own   on clue_bank;
drop policy if exists clue_bank_insert_own on clue_bank;
drop policy if exists clue_bank_update_own on clue_bank;

create policy clue_bank_read_own on clue_bank for select to authenticated
  using (is_author() and owner_id = auth.uid());
create policy clue_bank_insert_own on clue_bank for insert to authenticated
  with check (is_author() and owner_id = auth.uid());
create policy clue_bank_update_own on clue_bank for update to authenticated
  using      (is_author() and owner_id = auth.uid())
  with check (owner_id = auth.uid());
