# U3 plan: `board_likes` table (SQL)

> **Status:** target (execution plan). Intent: [README.md](README.md#u3-board_likes-table-sql). Read [plan.md](plan.md) first; story status lives in the README table.

## Goal

A private per-user table of liked boards, written as SQL the user runs by hand, with checks in `rls-check.sql`.

## Preconditions

| Condition | Proof |
| --- | --- |
| `0013` is free | `ls supabase/migrations` ends at `0012_answer_spaces.sql` |
| `rls-check.sql` ends in one rollback | `grep -n '^rollback' supabase/tests/rls-check.sql` gives one line, the last |
| Not on `main` (Q1) | `git branch --show-current` |
| Decision read | [plan.md](plan.md#decisions-on-open-questions): Q4 |

## Files to read

- [database changes](../../guides/database-changes.md), [ADR 0004](../../decisions/0004-sql-applied-by-hand.md)
- `supabase/migrations/0002_boards_authoring.sql` (`is_author()`, grants, `boards_quota`, policies), `0005_clue_bank_owner.sql`, `0010_lint_hardening.sql`, `0011_rls_initplan.sql`
- `supabase/tests/rls-check.sql` (whole file: its pattern, users `...a1` and `...b2`, the end state)

## Tasks

### T1. Write the checks first

Append the blocks in "Tests" to `supabase/tests/rls-check.sql`, just before the final `rollback;`, and add a header comment line: the `board_likes` blocks need `0013`. They cannot run here, so "failing first" does not apply.

Verify: still exactly one `rollback;`, at the end; every negative case is a `do` block that raises `UNEXPECTED SUCCESS` on success.

### T2. Migration

New `supabase/migrations/0013_board_likes.sql`. Header comment in the style of `0011`: run by hand after `0012`, idempotent, depends on `is_author()` (0002).

```sql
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
```

Then, each preceded by `drop policy if exists`, all `to authenticated`:

| Policy | Command | Condition |
| --- | --- | --- |
| `board_likes_read_own` | select, `using` | `(select is_author()) and user_id = (select auth.uid())` |
| `board_likes_delete_own` | delete, `using` | same |
| `board_likes_insert_own` | insert, `with check` | the same, `and exists (select 1 from boards b where b.id = board_likes.board_id and b.status = 'published')` |

No update policy and no update grant.

Quota, modelled on `boards_quota`:

```sql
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
```

Verify: read the file against this list: every statement is safe to run twice; every `auth.uid()` / `is_author()` in a policy is wrapped in `(select ...)`; `boards`, `solver_sessions` and `clue_bank` are not altered.

### T3. Guide

`docs/guides/database-changes.md`: change the range to `0000`-`0013`; add a sentence: `0013_board_likes.sql` (run after 0012) creates the private `board_likes` table, its RLS and the 500-likes-per-user trigger; run `rls-check.sql` after it. Fix the `0000`-`0012` range in `CLAUDE.md` ("Database changes") in the same edit.

Verify: `grep -n "0012" CLAUDE.md docs/guides/database-changes.md` shows no line that still gives `0012` as the end of the migration range.

## Tests (blocks for `rls-check.sql`)

Setup block, after `reset role;`: insert three boards with explicit ids `like-pub` (published), `like-draft` (draft), `like-gone` (removed), each with `owner_id` **null** (the jwt claims setting survives `reset role`, so do not rely on the default) and valid `title, rows, cols, cells, placements`. Then switch with `set local role ...` and `set_config('request.jwt.claims', ...)` as the file does.

| Actor | Check | Expect |
| --- | --- | --- |
| A | insert `(board_id)` `like-pub` | 1 row; `user_id` is `...a1` |
| A | same insert again | `unique_violation` |
| A | like `like-draft`; like `like-gone` | `insufficient_privilege` each |
| A | insert with explicit `user_id` | `insufficient_privilege` (column grant) |
| A | `update board_likes` | `insufficient_privilege` |
| B | `count(*)` | 0 |
| B | `delete ... where board_id = 'like-pub'` | 0 rows |
| B | like `like-pub` | 1 row (own) |
| anonymous JWT with A's `sub`, `is_anonymous: true` | `count(*)`; delete; insert | 0; 0 rows; `insufficient_privilege` |
| `anon` | select; insert; delete | `insufficient_privilege` each |
| A | `count(*)` after all that | 1 |
| owner (`reset role`) | add 500 published boards `like-q-1..500` (`generate_series`, `owner_id` null) and 499 likes for B (B then has 500) | succeeds |
| B | like one more published board | `program_limit_exceeded` (54000) |
| B | like `like-pub` again, at the limit | `unique_violation` |
| owner | delete board `like-q-1` | B's like of it is gone (cascade) |
| owner | `delete from auth.users where id = '...b2'` | B's likes are gone (cascade) |

Where a count is checked, raise an exception on a wrong value rather than leaving a number to eyeball. Put the user-delete last, since earlier blocks use B.

## Acceptance map

| README criterion | Task | Proof |
| --- | --- | --- |
| A cannot read or delete B's likes | T2 policies | B/A rows above (symmetric) |
| `anon` and anonymous JWTs get nothing | T2 grants, policies | anon and anonymous rows |
| Liking a draft or removed board fails | T2 insert policy | A rows |
| Duplicate like fails | T2 primary key | A, and B at the limit |
| 500-per-user limit (Do 4) | T2 trigger | quota rows |
| Guide updated (Do 5) | T3 | grep |
| Needs user: run `0013`, then `rls-check.sql` | - | user steps |

## Final gate

`npm run format`, `npm run quality`, `npm run test:e2e` (Prettier ignores `*.sql` and `*.md`, so nothing should change). None of these runs SQL: **passing them does not prove the migration.**

## User-only steps

1. Supabase dashboard → SQL editor: paste all of `supabase/migrations/0013_board_likes.sql`, run. Expected: success, no rows. Run it a second time; expected: success again.
2. Paste all of `supabase/tests/rls-check.sql`, run. Expected: no error and no `UNEXPECTED SUCCESS`; the transaction rolls back. If the `auth.users` insert fails on a NOT NULL column, follow the note at the top of the file.
3. Optional: Database → Advisors. Expected: no new security finding for `board_likes`.
4. Tell the agent the result (paste any error text).

Until step 2 passes, record U3 as `blocked: awaiting user to run 0013 and rls-check`.

## Stop conditions

- The user reports any error from either script: fix the file and have them rerun; if an **earlier** block of `rls-check.sql` fails, report it, do not edit that block or policy.
- `board_likes` already exists in the live project with another shape.
- A requirement would need public counts, an update path, or a user id on `solver_sessions`.
