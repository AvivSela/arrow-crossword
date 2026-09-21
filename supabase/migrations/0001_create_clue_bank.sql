-- Clue Bank: flat, reusable library of {clue, answer} pairs, independent of any board.
-- See "Arrow Crossword — Board Design Spec.md" § Data model: Clue Bank.
--
-- Schema-only addition: no board's placements reference this table yet
-- (board-1 keeps its baked-in placement.snapshot), and there is no
-- authoring UI to write to it — entries are managed via the SQL editor
-- until that UI exists.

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
