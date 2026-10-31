-- Clue Bank: flat, reusable library of {clue, answer} pairs, independent of any board.
-- See "Arrow Crossword — Board Design Spec.md" § Data model: Clue Bank.
--
-- HISTORY: this is the original schema, with an open-read policy and no write
-- policy. 0005_clue_bank_owner.sql supersedes it: the bank is per-author private
-- (owner_id, owner-only select/insert/update RLS, no delete, immutable answer,
-- archived_at). Run 0005 after this file; see docs/clue-bank-stories.md.

create table clue_bank (
  id text primary key,
  clue text not null,
  answer text not null,
  length int not null check (length = char_length(answer)),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (answer !~ ' ')
);

alter table clue_bank enable row level security;

create policy "Anyone can read clue bank"
  on clue_bank for select
  using (true);

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger clue_bank_set_updated_at
before update on clue_bank
for each row execute function set_updated_at();
