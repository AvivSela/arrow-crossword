-- Moves existing draft placements onto the clue bank: every inline { clue, answer }
-- becomes a clue_bank row owned by the board's owner, and the placement is rewritten
-- to { clueCellPos, path, clueId }. See docs/data-model.md.
--
-- Run by hand in the Supabase dashboard's SQL editor (no CLI/migration runner),
-- after 0005_clue_bank_owner.sql (and after the B5 editor is deployed).
-- Idempotent: safe to run more than once. The backup is created only if it does not
-- exist yet, and a second run finds nothing left to convert, so it changes nothing.
--
-- RUN IT WITH NO DRAFT OPEN IN AN EDITOR: converting a board moves its updated_at,
-- so an open editor would hit the "board changed elsewhere" prompt.
--
-- What it does:
--   1. boards_backup_0007: a copy of (id, placements) of every draft, made once. Row
--      level security is switched on and anon/authenticated lose all access, so the
--      backup is not readable through the API. Drop it when you are satisfied
--      (story B8): drop table boards_backup_0007;
--   2. convert_drafts_to_bank_0007(): for every draft board
--        * a placement that already has a clueId is left alone;
--        * a placement with inline text gets a bank row for (owner, clue, answer)
--          (on conflict do nothing: an existing or archived row is reused) and becomes
--          { clueCellPos, path, clueId };
--        * a placement with no text at all (an unfinished one: clue and answer both
--          blank) becomes { clueCellPos, path }, the pending shape, as nothing is lost;
--        * a board is SKIPPED, whole and untouched, when any placement fails the
--          clue_bank rules (clue 1-200 characters, no control/bidi characters; answer
--          1-30 Hebrew letters; a clue without an answer or the reverse) or the board
--          has no owner. Nothing is created for a skipped board. Fix it in the editor
--          and run this script again.
--      Published, removed and legacy boards are never touched: the function compares a
--      hash of all of them before and after and raises an error if it ever differs.
--   3. The last statement returns one row per converted or skipped board and a summary
--      row (drafts, converted, skipped, new bank rows).
--
-- Leading/trailing spaces of clue and answer are trimmed, as the editor does when it
-- commits a clue. An answer with a space inside it is skipped (the bank's answer is
-- letters only); remove the space in the editor.
--
-- The function stays in the database for supabase/tests/drafts-to-bank-check.sql; it
-- can be called by the postgres role only. The bidi-override range is written as \u
-- escapes (U+202A-202E, U+2066-2069) so the invisible characters cannot be lost when
-- this file is copy-pasted.
--
-- BEFORE (note the numbers, they are the report's "before"):
--   select count(*) as drafts,
--          count(*) filter (where exists (select 1 from jsonb_array_elements(placements) e
--                                          where nullif(btrim(e ->> 'clueId'), '') is null)) as drafts_without_clueid
--     from boards where status = 'draft';
-- AFTER (AC1): boards that still hold inline text without a clueId. Expect only the
-- boards the run reported as skipped:
--   select id, owner_id from boards b
--    where status = 'draft' and exists (
--      select 1 from jsonb_array_elements(b.placements) e
--       where nullif(btrim(e ->> 'clueId'), '') is null
--         and (nullif(btrim(coalesce(e ->> 'clue', '')), '') is not null
--           or nullif(btrim(coalesce(e ->> 'answer', '')), '') is not null));

-- 1. Backup, once, and closed to the API.
create table if not exists boards_backup_0007 as
  select id, placements from boards where status = 'draft';
alter table boards_backup_0007 enable row level security;
revoke all on boards_backup_0007 from anon, authenticated;

-- 2. The conversion.
create or replace function convert_drafts_to_bank_0007()
returns table (board_id text, outcome text, detail text)
language plpgsql
set search_path = public, pg_temp
as $$
declare
  b record;
  e jsonb;
  o bigint;
  c text;
  a text;
  cid text;
  reason text;
  new_pl jsonb;
  rc int;
  n_drafts int := 0;
  n_conv int := 0;
  n_skip int := 0;
  n_new int := 0;
  h_before text;
  h_after text;
begin
  select md5(coalesce(string_agg(id || ':' || placements::text, '|' order by id), ''))
    into h_before from boards where status <> 'draft';

  for b in select id, owner_id, placements from boards where status = 'draft' order by id for update loop
    n_drafts := n_drafts + 1;
    reason := null;

    -- Pass 1: every placement with inline text must be convertible, or the board is skipped
    -- before anything is written for it.
    for e, o in select t.v, t.o from jsonb_array_elements(b.placements) with ordinality t(v, o) order by t.o loop
      if nullif(btrim(e ->> 'clueId'), '') is null and (e ? 'clue' or e ? 'answer') then
        c := btrim(coalesce(e ->> 'clue', ''));
        a := btrim(coalesce(e ->> 'answer', ''));
        if c <> '' or a <> '' then
          if b.owner_id is null then
            reason := 'the board has no owner';
          elsif c = '' then
            reason := format('p%s has an answer but no clue', o);
          elsif a = '' then
            reason := format('p%s has a clue but no answer', o);
          elsif char_length(c) > 200 then
            reason := format('p%s: the clue is longer than 200 characters', o);
          elsif c ~ '[\u0001-\u001F‪-‮⁦-⁩]' then
            reason := format('p%s: the clue has control or bidi-override characters', o);
          elsif a !~ '^[א-ת]{1,30}$' then
            reason := format('p%s: the answer must be 1-30 Hebrew letters, no spaces', o);
          end if;
          exit when reason is not null;
        end if;
      end if;
    end loop;

    if reason is not null then
      n_skip := n_skip + 1;
      return query select b.id::text, 'skipped'::text, reason;
      continue;
    end if;

    -- Pass 2: write the bank rows and build the new placements.
    new_pl := '[]'::jsonb;
    for e, o in select t.v, t.o from jsonb_array_elements(b.placements) with ordinality t(v, o) order by t.o loop
      if nullif(btrim(e ->> 'clueId'), '') is null and (e ? 'clue' or e ? 'answer') then
        c := btrim(coalesce(e ->> 'clue', ''));
        a := btrim(coalesce(e ->> 'answer', ''));
        if c = '' and a = '' then
          new_pl := new_pl || jsonb_build_array(jsonb_build_object('clueCellPos', e -> 'clueCellPos', 'path', e -> 'path'));
        else
          insert into clue_bank (owner_id, clue, answer) values (b.owner_id, c, a)
            on conflict do nothing;
          get diagnostics rc = row_count;
          n_new := n_new + rc;
          -- not a picture entry with that description (0021, absent on a first run)
          select cb.id into cid from clue_bank cb
           where cb.owner_id = b.owner_id and cb.clue = c and cb.answer = a and (to_jsonb(cb) ->> 'image') is null;
          new_pl := new_pl || jsonb_build_array(
            jsonb_build_object('clueCellPos', e -> 'clueCellPos', 'path', e -> 'path', 'clueId', cid));
        end if;
      else
        new_pl := new_pl || jsonb_build_array(e);
      end if;
    end loop;

    if new_pl is distinct from b.placements then
      update boards set placements = new_pl where id = b.id;
      n_conv := n_conv + 1;
      return query select b.id::text, 'converted'::text, format('%s placement(s)', jsonb_array_length(new_pl));
    end if;
  end loop;

  select md5(coalesce(string_agg(id || ':' || placements::text, '|' order by id), ''))
    into h_after from boards where status <> 'draft';
  if h_after is distinct from h_before then
    raise exception 'a published, removed or legacy board changed during the conversion';
  end if;

  return query select null::text, 'summary'::text,
    format('%s draft(s) scanned, %s converted, %s skipped, %s new bank row(s)', n_drafts, n_conv, n_skip, n_new);
end $$;

revoke execute on function convert_drafts_to_bank_0007() from public, anon, authenticated;

-- 3. Run it. One row per converted or skipped board, then the summary.
select * from convert_drafts_to_bank_0007();
