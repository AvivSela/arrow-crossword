# Authoring design §2: schema

> **Status:** design for the authoring epic, implemented. **Authority:** part of [authoring-design](authoring-design.md) (its section 2), with the same authority. Where this text and a migration differ, the migration is what runs.

## 2. Schema: one migration, `supabase/migrations/0002_boards_authoring.sql`

The clue bank is **not touched** (see [authoring-design](authoring-design.md) §7). Run by hand in the SQL editor, like every other change here.

```sql
create or replace function is_author()
returns boolean language sql stable
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

alter table boards
  add column if not exists owner_id     uuid references auth.users (id) on delete set null,
  add column if not exists created_at   timestamptz not null default now(),
  add column if not exists updated_at   timestamptz not null default now(),
  add column if not exists published_at timestamptz,
  add column if not exists listed       boolean not null default false;

-- Legacy boards (board-1..3) stay on the home page. `published_at is null`
-- marks pre-migration rows, so a re-run never lists a user board.
update boards set listed = true, published_at = now()
 where published_at is null and status = 'published';

alter table boards alter column status   set default 'draft';
alter table boards alter column owner_id set default auth.uid();
alter table boards alter column id       set default
  ('b-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

-- draft | published | removed (moderator take-down: hidden from everyone but its owner)
alter table boards drop constraint if exists boards_status_check;
alter table boards add  constraint boards_status_check
  check (status in ('draft', 'published', 'removed'));

-- Size limits, applied to every write (SQL editor included).
alter table boards drop constraint if exists boards_limits_check;
alter table boards add  constraint boards_limits_check check (
      rows between 1 and 15 and cols between 1 and 15
  and char_length(title) between 1 and 80
  and title !~ '[\u0001-\u001F‪-‮⁦-⁩]'     -- control + bidi-override chars
  and jsonb_typeof(cells) = 'array'      and jsonb_array_length(cells) <= 15
  and jsonb_typeof(placements) = 'array' and jsonb_array_length(placements) <= 150
  and octet_length(cells::text) <= 20000
  and octet_length(placements::text) <= 150000
);

-- `description` (added by 0016, with its own check and column grants) and the owner's editing of a
-- published board's title and description: docs/decisions/0012-published-board-text-editable.md.

-- Explicit privileges (Supabase grants everything by default; RLS alone is not enough).
-- owner_id / status / listed / published_at are set only by defaults and publish_board.
revoke all on boards from anon, authenticated;
grant select on boards to anon, authenticated;
grant insert (title, rows, cols, cells, placements) on boards to authenticated;
grant update (title, rows, cols, cells, placements) on boards to authenticated;
grant delete on boards to authenticated;

-- updated_at is also the editor's optimistic-concurrency token.
drop trigger if exists boards_set_updated_at on boards;
create trigger boards_set_updated_at before update on boards
  for each row execute function set_updated_at();               -- defined in 0001

-- One quota: 50 boards per author (about 8.5 MB worst case). Race-tolerant.
create or replace function boards_quota()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if (select count(*) from boards where owner_id = new.owner_id) >= 50 then
    raise exception 'board limit reached (50)' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists boards_quota_insert on boards;
create trigger boards_quota_insert before insert on boards
  for each row when (new.owner_id is not null) execute function boards_quota();

-- RLS
drop policy if exists "Anyone can read published boards" on boards;     -- name from the MVP guide
drop policy if exists boards_read_public      on boards;
drop policy if exists boards_read_own         on boards;
drop policy if exists boards_insert_own       on boards;
drop policy if exists boards_update_own_draft on boards;
drop policy if exists boards_delete_own_draft on boards;

create policy boards_read_public on boards for select to anon, authenticated
  using (status = 'published');
create policy boards_read_own on boards for select to authenticated
  using (owner_id = auth.uid());
create policy boards_insert_own on boards for insert to authenticated
  with check (is_author() and owner_id = auth.uid() and status = 'draft');
create policy boards_update_own_draft on boards for update to authenticated
  using      (is_author() and owner_id = auth.uid() and status = 'draft')
  with check (owner_id = auth.uid() and status = 'draft');
create policy boards_delete_own_draft on boards for delete to authenticated
  using (is_author() and owner_id = auth.uid() and status = 'draft');
```

Notes:

- Column-level `GRANT` means a client cannot set `status`, `owner_id`, `listed` or `published_at` even if a policy allowed it; PostgREST returns a permission error.
- Drafts are free-form JSON that only the owner can read; the size limits are the only server rule on them.
- `solver_sessions.board_id` is a plain FK with no cascade, so a board that ever had a session can never be hard-deleted. That is desired and needs no code.
- `owner_id ... on delete set null`: deleting an account leaves its boards playable but ownerless and therefore locked. The moderator cleans up orphaned drafts.
- **Known leak, accepted:** `owner_id` (an opaque uuid) is readable by anon on public rows. It identifies nothing but links one author's boards. Hiding it would break `select('*')`.
- **Legacy boards** (`board-1..3`) stay ownerless, public and listed; nobody can edit them. To edit one, run once after your first sign-in (uid from Authentication → Users), then fork it from the editor:

```sql
update boards set owner_id = '<your-auth-uid>' where id in ('board-1', 'board-2', 'board-3');
```
