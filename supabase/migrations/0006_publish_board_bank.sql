-- publish_board resolves clue_bank entries: a placement with a `clueId` is frozen
-- from the author's own bank row. See docs/stories/clue-bank/README.md, story B3.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0003_publish_board.sql and 0005_clue_bank_owner.sql.
-- Idempotent: safe to run more than once (create or replace; revoke/grant repeat harmlessly).
--
-- Depends on is_author() and the boards columns from 0002, and on the clue_bank
-- owner column from 0005. Contains only this function and its grants; it replaces
-- the 0003 version.
--
-- Changes from 0003, nothing else:
--   * A draft placement with a non-empty `clueId` is frozen from the clue_bank row
--     with that id and owner_id = auth.uid() (archived rows are allowed). The
--     snapshot is { clue, answer } from the bank plus length = path length, and the
--     published placement keeps `clueId` for provenance. A missing id, or an id that
--     belongs to another author, stops the publish with the same message.
--   * A placement without `clueId` is frozen from its inline clue/answer exactly as
--     in 0003. -- remove in 0008 (story B7), once every draft is on the bank. Removed by 0008.
--
-- Ids p1..pN, the validations, listed = false and the grants are as in 0003. The
-- bidi-override range is written as \u escapes (U+202A-202E, U+2066-2069) so the
-- invisible characters cannot be lost when this file is copy-pasted.

create or replace function publish_board(p_board_id text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare b boards%rowtype; frozen jsonb;
begin
  if not is_author() then raise exception 'sign in required' using errcode = '42501'; end if;

  select * into b from boards where id = p_board_id for update;
  if not found or b.owner_id is distinct from auth.uid() then
    raise exception 'board not found' using errcode = '42501';     -- same message for foreign ids
  end if;
  if b.status <> 'draft' then raise exception 'only a draft can be published'; end if;

  -- Every clueId must resolve to one of the caller's own bank rows (archived is fine).
  if exists (select 1
               from jsonb_array_elements(b.placements) e
               left join clue_bank cb on cb.id = e ->> 'clueId' and cb.owner_id = auth.uid()
              where coalesce(e ->> 'clueId', '') <> '' and cb.id is null) then
    raise exception 'a clue was not found in your clue bank';      -- same message for foreign ids
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', 'p' || t.ord,
             'clueCellPos', t.e -> 'clueCellPos',
             'path', t.e -> 'path',
             'snapshot', case
               when cb.id is not null then jsonb_build_object(
                 'clue',   cb.clue,
                 'answer', cb.answer,
                 'length', jsonb_array_length(t.e -> 'path'))
               else jsonb_build_object(            -- remove in 0008: inline text, as in 0003
                 'clue',   btrim(t.e ->> 'clue'),
                 'answer', regexp_replace(t.e ->> 'answer', '\s', '', 'g'),
                 'length', jsonb_array_length(t.e -> 'path'))
             end)
           || case when cb.id is not null then jsonb_build_object('clueId', cb.id) else '{}'::jsonb end
           order by t.ord), '[]')
    into frozen
    from jsonb_array_elements(b.placements) with ordinality t(e, ord)
    left join clue_bank cb on cb.id = t.e ->> 'clueId' and cb.owner_id = auth.uid();

  if jsonb_array_length(frozen) = 0 then raise exception 'a board needs at least one clue'; end if;
  if exists (select 1 from jsonb_array_elements(frozen) f
              where char_length(f -> 'snapshot' ->> 'clue') not between 1 and 200
                 or (f -> 'snapshot' ->> 'clue') ~ '[\u0001-\u001F‪-‮⁦-⁩]') then
    raise exception 'clues must be 1-200 characters with no control characters';
  end if;

  update boards set status = 'published', placements = frozen,
         published_at = now(), listed = false                      -- unlisted until you list it
   where id = b.id;
end $$;

revoke execute on function publish_board(text) from public, anon;
grant  execute on function publish_board(text) to authenticated;
