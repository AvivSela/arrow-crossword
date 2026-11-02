-- publish_board requires a bank clue: the inline fallback of 0006 is removed. See
-- docs/stories/clue-bank/README.md, story B7.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0006_publish_board_bank.sql, and only once the B6 check query
-- (supabase/tests/drafts-to-bank-check.sql) shows zero inline drafts: from here on a
-- draft that still holds inline text cannot be published.
-- Idempotent: safe to run more than once (create or replace; revoke/grant repeat harmlessly).
--
-- Depends on is_author() and the boards columns from 0002 and on the clue_bank owner
-- column from 0005. Contains only this function and its grants; it replaces the 0006 version.
--
-- Changes from 0006, nothing else:
--   * Every placement must carry a non-empty `clueId`. One without it (inline text, or
--     the pending { clueCellPos, path } shape) stops the publish with
--     'every clue must come from your clue bank'. Inline clue/answer text is never read.
--   * A `clueId` that is not one of the caller's own bank rows (archived is fine) still
--     stops it with 'a clue was not found in your clue bank'.
--
-- The snapshot is { clue, answer } from the bank plus length = path length, and the
-- published placement keeps `clueId`. Ids p1..pN, the validations, listed = false and the
-- grants are as in 0003.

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

  -- Every placement needs a clueId (inline text is no longer accepted) ...
  if exists (select 1 from jsonb_array_elements(b.placements) e
              where coalesce(e ->> 'clueId', '') = '') then
    raise exception 'every clue must come from your clue bank';
  end if;
  -- ... and it must resolve to one of the caller's own bank rows (archived is fine).
  if exists (select 1
               from jsonb_array_elements(b.placements) e
               left join clue_bank cb on cb.id = e ->> 'clueId' and cb.owner_id = auth.uid()
              where cb.id is null) then
    raise exception 'a clue was not found in your clue bank';      -- same message for foreign ids
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', 'p' || t.ord,
             'clueCellPos', t.e -> 'clueCellPos',
             'path', t.e -> 'path',
             'snapshot', jsonb_build_object(
               'clue',   cb.clue,
               'answer', cb.answer,
               'length', jsonb_array_length(t.e -> 'path')),
             'clueId', cb.id)
           order by t.ord), '[]')
    into frozen
    from jsonb_array_elements(b.placements) with ordinality t(e, ord)
    join clue_bank cb on cb.id = t.e ->> 'clueId' and cb.owner_id = auth.uid();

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
