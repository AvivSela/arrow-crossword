-- Liked boards: a private per-user bookmark table. See docs/adr/0018-optional-accounts-private-likes.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0012_answer_spaces.sql. Idempotent: safe to run more than once (create ... if
-- not exists for the table and index, drop ... if exists before every policy and trigger,
-- create or replace for the function).
--
-- Depends on is_author() from 0002. Alters no existing table.
--
-- After this runs, only a signed-in (non-anonymous) user can read and delete their own
-- likes, and insert a like (board_id only; user_id comes from the default) for a published
-- board. Nobody updates. anon has no access. At most 500 likes per user. Likes go away
-- with their user or their board.

begin;

create table if not exists board_likes (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  board_id   text        not null references boards (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, board_id)
);
-- for the board_id foreign key (cascade, database linter)
create index if not exists board_likes_board_id_idx on board_likes (board_id);

alter table board_likes enable row level security;

revoke all on board_likes from anon, authenticated;
grant select, delete    on board_likes to authenticated;
grant insert (board_id) on board_likes to authenticated;

-- RLS: private to the owner, no update policy. auth calls are wrapped as in 0011.
drop policy if exists board_likes_read_own   on board_likes;
drop policy if exists board_likes_delete_own on board_likes;
drop policy if exists board_likes_insert_own on board_likes;

create policy board_likes_read_own on board_likes for select to authenticated
  using ((select is_author()) and user_id = (select auth.uid()));
create policy board_likes_delete_own on board_likes for delete to authenticated
  using ((select is_author()) and user_id = (select auth.uid()));
create policy board_likes_insert_own on board_likes for insert to authenticated
  with check (
    (select is_author()) and user_id = (select auth.uid())
    and exists (select 1 from boards b where b.id = board_likes.board_id and b.status = 'published')
  );

-- One quota: 500 likes per user. Race-tolerant, like boards_quota (0002).
create or replace function board_likes_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  -- the same board is left out, so re-liking at the limit reports the duplicate, not the limit
  if (select count(*) from board_likes
       where user_id = new.user_id and board_id <> new.board_id) >= 500 then
    raise exception 'like limit reached (500)' using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function board_likes_quota() from public, anon, authenticated;
drop trigger if exists board_likes_quota_insert on board_likes;
create trigger board_likes_quota_insert before insert on board_likes
  for each row execute function board_likes_quota();

commit;
