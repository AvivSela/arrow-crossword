-- publish_board: the only way a board reaches `published`.
-- See docs/adr/0016-thin-server-authoring.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0002_boards_authoring.sql.
-- Idempotent: safe to run more than once (create or replace; revoke/grant repeat harmlessly).
--
-- Depends on is_author() and the boards columns (owner_id, published_at, listed)
-- from migration 0002. Contains only this function and its grants.
--
-- Freezes the draft's inline { clue, answer } into placement snapshots, assigns
-- ids p1..pN, ignores any client-supplied snapshot or id, and leaves the board
-- unlisted. The bidi-override range is written as \u escapes (U+202A-202E,
-- U+2066-2069) so the invisible characters cannot be lost when this file is
-- copy-pasted.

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

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', 'p' || ord,
           'clueCellPos', e -> 'clueCellPos',
           'path', e -> 'path',
           'snapshot', jsonb_build_object(
             'clue',   btrim(e ->> 'clue'),
             'answer', regexp_replace(e ->> 'answer', '\s', '', 'g'),
             'length', jsonb_array_length(e -> 'path'))
         ) order by ord), '[]')
    into frozen
    from jsonb_array_elements(b.placements) with ordinality t(e, ord);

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
