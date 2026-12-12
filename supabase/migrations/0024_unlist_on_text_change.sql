-- A listed board leaves the public list when its owner changes its text. See
-- docs/adr/0035-unlist-on-text-change.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0023. Idempotent: safe to run more than once.
--
-- Replaces set_board_text from 0016 and refresh_snapshot from 0015: re-run this file
-- after re-running 0009, 0015 or 0016. Each function is the earlier body plus
-- `listed = false` wherever it sends the board back to the review queue (reviewed_at
-- = null). A moderator lists the board again through admin_moderate('list'). Unchanged
-- text changes nothing.

begin;

-- 1. set_board_text ----------------------------------------------------------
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
         reviewed_at = null,
         listed      = false
   where id = b.id;
end $$;

-- 2. refresh_snapshot --------------------------------------------------------
create or replace function refresh_snapshot(p_board_id text, p_placement_id text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare b boards%rowtype; idx int; pl jsonb; cb clue_bank%rowtype;
begin
  if not is_author() then raise exception 'sign in required' using errcode = '42501'; end if;

  select * into b from boards where id = p_board_id for update;
  if not found or b.owner_id is distinct from auth.uid() then
    raise exception 'board not found' using errcode = '42501';     -- same message for foreign ids
  end if;
  if b.status <> 'published' then raise exception 'only a published board can be refreshed'; end if;

  select t.ord - 1, t.e into idx, pl
    from jsonb_array_elements(b.placements) with ordinality t(e, ord)
   where t.e ->> 'id' = p_placement_id;
  if not found then raise exception 'placement not found'; end if;

  if coalesce(pl ->> 'clueId', '') = '' then
    raise exception 'this clue has no bank entry to refresh from';
  end if;

  select * into cb from clue_bank where id = pl ->> 'clueId' and owner_id = auth.uid();
  if not found then raise exception 'a clue was not found in your clue bank'; end if;

  if cb.answer is distinct from pl -> 'snapshot' ->> 'answer' then
    raise exception 'the bank answer differs from the board''s answer; refresh refused';
  end if;

  update boards
     set placements  = jsonb_set(placements, array[idx::text, 'snapshot', 'clue'], to_jsonb(cb.clue)),
         reviewed_at = case
                         when pl -> 'snapshot' ->> 'clue' is distinct from cb.clue then null
                         else reviewed_at
                       end,
         listed      = case
                         when pl -> 'snapshot' ->> 'clue' is distinct from cb.clue then false
                         else listed
                       end
   where id = b.id;
end $$;

revoke execute on function set_board_text(text, text, text) from public, anon;
revoke execute on function refresh_snapshot(text, text)     from public, anon;
grant  execute on function set_board_text(text, text, text) to authenticated;
grant  execute on function refresh_snapshot(text, text)     to authenticated;

commit;
