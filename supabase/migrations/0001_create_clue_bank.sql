-- Clue Bank: flat, reusable library of {clue, answer} pairs, independent of any board.
-- See "Arrow Crossword — Board Design Spec.md" § Data model: Clue Bank.
--
-- Schema-only addition: no board's placements reference this table yet
-- (board-1 keeps its baked-in placement.snapshot), and there is no
-- authoring UI to write to it — entries are managed via the SQL editor
-- until that UI exists.
--
-- RLS below only grants SELECT; there is no INSERT/UPDATE/DELETE policy,
-- so writes are only possible via the SQL editor / service role today —
-- by design, not an oversight. When an authoring UI is built, adding
-- write policies is a real access-control decision, not a formality:
-- this project has no auth system at all yet (no supabase.auth usage
-- anywhere), and the one existing "writable table" precedent
-- (solver_sessions) uses fully open anon-write policies, which is fine
-- for that table's ephemeral per-board session state but would let
-- anyone with the anon key deface the clue_bank — a permanent library
-- shared across every board. Don't copy that pattern here without
-- deciding how writes should actually be gated (likely requires auth).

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
