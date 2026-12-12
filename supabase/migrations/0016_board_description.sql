-- A short description for boards, and owner editing of a published board's title and
-- description. See docs/adr/0012-published-board-text-editable.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0015_admin.sql, and before deploying the frontend that reads the column.
-- Idempotent: safe to run more than once. Re-run it after re-running 0002 (whose
-- revoke drops the column grants) or 0015 (which restores the old admin_boards()).
--
-- Depends on is_author() and the boards columns from 0002 and on reviewed_at,
-- is_admin() and the admin tables from 0015.

begin;

-- 1. boards.description -------------------------------------------------------
alter table boards add column if not exists description text not null default '';

-- Separate from boards_limits_check, so re-running 0004 keeps it. Newlines are control
-- characters, so a description is a single line.
alter table boards drop constraint if exists boards_description_check;
alter table boards add  constraint boards_description_check check (
      char_length(description) <= 300
  and description !~ '[\u0001-\u001F‪-‮⁦-⁩]'   -- control + bidi-override chars
);

grant insert (description), update (description) on boards to authenticated;

-- 2. set_board_text -----------------------------------------------------------
-- The only way to change a published board's title or description (drafts are written
-- directly). A change sends the board back to the review queue. 0025 replaces this body
-- and also unlists the board: re-run 0025 after re-running this file.
create or replace function set_board_text(p_board_id text, p_title text, p_description text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  b boards%rowtype;
  new_title       text := btrim(coalesce(p_title, ''));
  new_description text := btrim(coalesce(p_description, ''));
begin
  if not is_author() then raise exception 'sign in required' using errcode = '42501'; end if;

  select * into b from boards where id = p_board_id for update;
  if not found or b.owner_id is distinct from auth.uid() then
    raise exception 'board not found' using errcode = '42501';     -- same message for foreign ids
  end if;
  if b.status <> 'published' then raise exception 'only a published board can be edited this way'; end if;
  if new_title = '' then raise exception 'a board needs a title'; end if;

  if new_title = b.title and new_description = b.description then return; end if;

  update boards
     set title       = new_title,
         description = new_description,
         reviewed_at = null
   where id = b.id;
end $$;

revoke execute on function set_board_text(text, text, text) from public, anon;
grant  execute on function set_board_text(text, text, text) to authenticated;

-- 3. admin_boards -------------------------------------------------------------
-- As in 0015, plus `description`. The return type changes, so drop first.
drop function if exists admin_boards();

create function admin_boards()
returns table (
  id text, title text, description text, rows int, cols int, status text, listed boolean,
  published_at timestamptz, reviewed_at timestamptz, updated_at timestamptz,
  placements jsonb, owner_short text
)
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not is_admin() then raise exception 'not a moderator' using errcode = '42501'; end if;

  return query
    select b.id, b.title, b.description, b.rows, b.cols, b.status, b.listed,
           b.published_at, b.reviewed_at, b.updated_at,
           b.placements, left(b.owner_id::text, 8)
      from boards b
     where b.status <> 'draft'
     order by (b.status = 'published' and b.reviewed_at is null) desc,
              case when b.status = 'published' and b.reviewed_at is null then b.published_at end,
              b.published_at desc nulls last,
              b.id;
end $$;

revoke execute on function admin_boards() from public, anon;
grant  execute on function admin_boards() to authenticated;

commit;
