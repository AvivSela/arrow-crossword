-- Clue bank answers may keep the spaces between words. The board ignores them: only the
-- letters fill cells. See docs/decisions/0008-answers-keep-spaces.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0011_rls_initplan.sql. Idempotent: safe to run more than once.
-- Re-run it after re-running 0005, which restores the letters-only rule.
--
-- `answer` is words of Hebrew letters separated by single spaces, 1-30 letters in all.
-- `length` is the number of letters, spaces excluded. Existing rows already satisfy both.

begin;

-- Drop every check that mentions the answer, whatever its name: the two from 0001
-- (no spaces; length = char_length(answer)) and clue_bank_text_check from 0005.
do $$ declare c record; begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.clue_bank'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%answer%'
  loop
    execute format('alter table public.clue_bank drop constraint %I', c.conname);
  end loop;
end $$;

alter table clue_bank add constraint clue_bank_text_check check (
      clue = btrim(clue)
  and char_length(clue) between 1 and 200
  and clue !~ '[\u0001-\u001F‪-‮⁦-⁩]'     -- control + bidi-override chars
  and answer ~ '^[א-ת]+( [א-ת]+)*$'       -- Hebrew words, single spaces
  and char_length(replace(answer, ' ', '')) between 1 and 30
);

alter table clue_bank add constraint clue_bank_length_check
  check (length = char_length(replace(answer, ' ', '')));

-- As in 0005, except that length counts letters only.
create or replace function clue_bank_guard()
returns trigger language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.clue := btrim(new.clue);
  if tg_op = 'INSERT' then
    new.length := char_length(replace(new.answer, ' ', ''));
  elsif new.answer is distinct from old.answer then
    raise exception 'the answer of a clue cannot be changed; create a new clue';
  end if;
  return new;
end $$;

commit;
