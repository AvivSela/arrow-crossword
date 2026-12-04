-- Likes of a board go away when it stops being published. A taken-down board is not shown on the
-- Liked tab and cannot be opened, so its owner of the like could never remove it, while it would
-- still count toward the 500-likes limit. Putting the board back does not restore the likes.
--
-- Run by hand in the Supabase dashboard's SQL editor, after 0013_board_likes.sql. Idempotent.
-- Also deletes the likes already left on unpublished boards.

begin;

-- security definer: whoever changes the status must be able to delete other users' likes.
create or replace function board_likes_drop_unpublished()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  delete from board_likes where board_id = new.id;
  return null;
end $$;
revoke execute on function board_likes_drop_unpublished() from public, anon, authenticated;
drop trigger if exists board_likes_drop_unpublished on boards;
create trigger board_likes_drop_unpublished after update of status on boards
  for each row when (old.status = 'published' and new.status <> 'published')
  execute function board_likes_drop_unpublished();

delete from board_likes where board_id in (select id from boards where status <> 'published');

commit;
