-- Picture definitions: a clue's definition is text or a picture (docs/adr/0028-picture-definitions.md).
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0020_board_images.sql, and before deploying the frontend that writes clue_bank.image.
-- Idempotent: safe to run more than once. Re-run it after re-running 0008, 0009 or 0019. 0005 and
-- 0012 restore text-only rules: re-run this after them, and do not run them at all once a picture
-- clue exists, as its empty description fails their check.
--
-- It only adds: the deployed frontend keeps working. boards.images (0020) is no longer used by
-- the frontend that follows, and can be dropped later.

begin;

-- 0. Boards with pictures from boards.images would lose them in the new frontend.
do $$
declare found text;
begin
  select string_agg(id || ' (' || status || ')', ', ') into found from boards where images <> '[]'::jsonb;
  if found is not null then
    raise exception 'boards with pictures in the old format: %. Nothing was changed.', found;
  end if;
exception when undefined_column then null; -- boards.images is dropped (0024)
end $$;

-- 1. clue_bank.image: a file in the board-images bucket. For a picture, `clue` is its optional
--    description (read by screen readers), so it may be empty.
alter table clue_bank add column if not exists image text;

alter table clue_bank drop constraint if exists clue_bank_text_check;
alter table clue_bank add constraint clue_bank_text_check check (
      clue = btrim(clue)
  and char_length(clue) <= case when image is null then 200 else 100 end
  and (image is not null or char_length(clue) >= 1)
  and (image is null or image ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$')
  and clue !~ '[\u0001-\u001F‪-‮⁦-⁩]'   -- control + bidi-override chars
  and answer ~ '^[א-ת]+( [א-ת]+)*$'     -- Hebrew words, single spaces
  and char_length(replace(answer, ' ', '')) between 1 and 30
);

-- Two pictures may share a description (often empty) and an answer.
alter table clue_bank drop constraint if exists clue_bank_owner_clue_answer_key;
create unique index if not exists clue_bank_owner_pair_key
  on clue_bank (owner_id, clue, answer, coalesce(image, ''));

-- As in 0012, plus: the picture of a clue cannot be changed.
create or replace function clue_bank_guard()
returns trigger language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.clue := btrim(new.clue);
  if tg_op = 'INSERT' then
    new.length := char_length(replace(new.answer, ' ', ''));
  elsif new.answer is distinct from old.answer then
    raise exception 'the answer of a clue cannot be changed; create a new clue';
  elsif new.image is distinct from old.image then
    raise exception 'the picture of a clue cannot be changed; create a new clue';
  end if;
  return new;
end $$;

grant insert (image) on clue_bank to authenticated;

-- As in 0019, with the picture part of what makes a stored pair.
create or replace function clue_bank_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  -- a stored pair adds no row: leave it to the unique index, so an upsert works at the limit
  if exists (select 1 from clue_bank
              where owner_id = new.owner_id and clue = new.clue and answer = new.answer
                and image is not distinct from new.image) then
    return new;
  end if;
  if (select count(*) from clue_bank where owner_id = new.owner_id) >= 10000 then
    raise exception 'clue limit reached (10000)' using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function clue_bank_quota() from public, anon, authenticated;

-- 2. publish_board ------------------------------------------------------------
-- As in 0008, plus: a picture clue's placement says where its 2x2 picture sits (`pictureAt`),
-- its snapshot carries the file, and its description may be empty.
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

  -- Every placement needs a clueId ...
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
  -- A picture clue has a place on the board, and only a picture clue has one.
  if exists (select 1
               from jsonb_array_elements(b.placements) e
               join clue_bank cb on cb.id = e ->> 'clueId' and cb.owner_id = auth.uid()
              where (cb.image is not null) <> (jsonb_typeof(e -> 'pictureAt') is not distinct from 'object')) then
    raise exception 'a picture clue and its place on the board do not match';
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', 'p' || t.ord,
             'clueCellPos', t.e -> 'clueCellPos',
             'path', t.e -> 'path',
             'snapshot', jsonb_build_object(
               'clue',   cb.clue,
               'answer', cb.answer,
               'length', jsonb_array_length(t.e -> 'path'))
               || case when cb.image is null then '{}'::jsonb else jsonb_build_object('image', cb.image) end,
             'clueId', cb.id)
           || case when cb.image is null then '{}'::jsonb
                   else jsonb_build_object('pictureAt', t.e -> 'pictureAt') end
           order by t.ord), '[]')
    into frozen
    from jsonb_array_elements(b.placements) with ordinality t(e, ord)
    join clue_bank cb on cb.id = t.e ->> 'clueId' and cb.owner_id = auth.uid();

  if jsonb_array_length(frozen) = 0 then raise exception 'a board needs at least one clue'; end if;
  if exists (select 1 from jsonb_array_elements(frozen) f
              where (f -> 'snapshot' ->> 'image' is null
                     and char_length(f -> 'snapshot' ->> 'clue') not between 1 and 200)
                 or (f -> 'snapshot' ->> 'clue') ~ '[\u0001-\u001F‪-‮⁦-⁩]') then
    raise exception 'clues must be 1-200 characters with no control characters';
  end if;

  update boards set status = 'published', placements = frozen,
         published_at = now(), listed = false                      -- unlisted until you list it
   where id = b.id;
end $$;

revoke execute on function publish_board(text) from public, anon;
grant  execute on function publish_board(text) to authenticated;

commit;
