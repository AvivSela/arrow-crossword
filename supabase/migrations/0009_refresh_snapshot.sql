-- refresh_snapshot: correct the wording of one clue on a published board from the
-- owner's clue bank. See docs/stories/clue-bank/README.md, story B10 (optional).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0008_publish_board_bank_only.sql. Idempotent: safe to run more than once
-- (create or replace; revoke/grant repeat harmlessly).
--
-- Depends on is_author() and the boards columns from 0002 and on the clue_bank owner
-- column from 0005. Contains only this function and its grants.
--
-- refresh_snapshot(p_board_id, p_placement_id) overwrites ONLY
-- placements[i].snapshot.clue of the placement whose published id is p_placement_id,
-- with the current text of its bank entry. Answer, length, path, clueCellPos, ids and
-- every other placement are untouched, so saved sessions stay valid. Refused (same
-- message for foreign ids, so existence is not leaked) unless the caller owns the board,
-- the board is published, the placement carries a `clueId` that is one of the caller's
-- own bank rows (archived is fine) and that row's answer equals the snapshot's answer
-- (0005 makes the answer immutable, so a mismatch is a safety net).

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
     set placements = jsonb_set(placements, array[idx::text, 'snapshot', 'clue'], to_jsonb(cb.clue))
   where id = b.id;
end $$;

revoke execute on function refresh_snapshot(text, text) from public, anon;
grant  execute on function refresh_snapshot(text, text) to authenticated;
