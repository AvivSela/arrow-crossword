-- Keeps the answer of a clue that a moderator's picture take-down deletes, so the editor can tell its author
-- what happened (docs/adr/0078-removed-clues-keep-their-answer.md).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner), after 0032, and before
-- deploying the frontend that reads the table. Idempotent: safe to run more than once. Re-running 0032
-- restores a take-down that does not fill the table: re-run this file after it.

begin;

-- The description is left out: it may describe what was taken down.
create table if not exists removed_clues (
  id         text primary key,  -- the deleted clue_bank.id, which drafts still hold as clueId
  owner_id   uuid not null references auth.users (id) on delete cascade,
  answer     text not null,
  created_at timestamptz not null default now()
);
create index if not exists removed_clues_owner_id_idx on removed_clues (owner_id);

-- The owner reads. Only admin_take_down_picture() writes.
alter table removed_clues enable row level security;
revoke all on removed_clues from anon, authenticated;
grant select on removed_clues to authenticated;
drop policy if exists removed_clues_read_own on removed_clues;
create policy removed_clues_read_own on removed_clues for select to authenticated
  using ((select is_author()) and owner_id = (select auth.uid()));

create or replace function admin_take_down_picture(p_name text)
returns table (boards int, clues int)
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare nb int; nc int;
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;
  -- The name is matched inside placements: anything but an upload name could match every board.
  if p_name is null or p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$' then
    raise exception 'not a picture name';
  end if;

  with gone as (
    update boards b
       set status = 'removed', listed = false, reviewed_at = now()
     where b.status = 'published' and strpos(b.placements::text, p_name) > 0
    returning b.id, b.title
  ), logged as (
    insert into moderation_log (board_id, board_title, admin_id, action)
      select g.id, g.title, auth.uid(), 'remove' from gone g
  )
  select count(*)::int into nb from gone;

  with d as (
    delete from clue_bank where image = p_name returning id, owner_id, answer
  ), kept as (
    insert into removed_clues (id, owner_id, answer)
      select d.id, d.owner_id, d.answer from d
    on conflict (id) do nothing
  )
  select count(*)::int into nc from d;

  return query select nb, nc;
end $$;

revoke execute on function admin_take_down_picture(text) from public, anon;
grant  execute on function admin_take_down_picture(text) to authenticated;

commit;
