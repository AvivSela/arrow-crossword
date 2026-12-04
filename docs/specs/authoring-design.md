# Authenticated board authoring — design (simplified)

> **Status:** design for the authoring epic, implemented. **Authority:** wins over `docs/stories/authoring/`.

Written 2026-10-14. Originally a design-only draft; the epic is now built (see `docs/stories/authoring/`) and the SQL lives in `supabase/migrations/`. Where this text and a migration differ, the migration is what runs.

Inputs: `CLAUDE.md`, `docs/specs/board-design-spec.md`, `docs/backlog.md`, `supabase/migrations/0001_create_clue_bank.sql`, `src/pages/AuthorPage.jsx`, `src/boardSql.js`, `src/validateBoard.js`, `add_session_sharing.sql`.

## 0. Decisions and the one principle

| Question | Answer | Consequence |
| --- | --- | --- |
| Who authors? | Open sign-up | Anyone with a Google account. New boards are **unlisted** until you list them. |
| Auth | Google OAuth | Disable Email and anonymous sign-ins. |
| Published board | Lock + fork | Published rows are immutable in the database. Changes happen by forking. |
| Board ids | Server-generated (`b-` + 10 hex) | No squatting. `board-1..3` keep their ids. |

**Principle: unlisted-by-default is the safety net, so the server stays thin.** A board nobody lists is reachable only by its link, and you review a board before listing it. So the server enforces ownership, immutability, size limits and unlisted-by-default. Puzzle correctness (lengths, crossings, adjacency) is checked by the existing `validateBoard.js` in the editor only. The worst a hostile author can do with a bad board is break their own unlisted page.

Playing stays anonymous and untouched: `solver_sessions` and its RPCs are not modified.

## 1. Auth

- **Dashboard:** Authentication → Providers: Google on, **Email off**, **anonymous sign-ins off** (an anonymous user has `role = authenticated`, so it would pass every `to authenticated` policy; `is_author()` also rejects the `is_anonymous` claim). Site URL = production origin; Redirect URLs also include `http://localhost:5173/**`.
- **Google Cloud:** Web OAuth client with Supabase's callback URL (`https://<ref>.supabase.co/auth/v1/callback`). Consent screen **External**; request only `openid email profile`. **Google does not gate sign-in for these scopes:** even in "Testing", accounts not on the test-user list can sign in (confirmed 2026-10-19 with an unlisted new account; [Google Cloud Help](https://support.google.com/cloud/answer/15549945) says basic-scope users "do not need to be in the trusted user list"). So the consent screen's publishing status is not an access control. The gate is Supabase: **Authentication → Sign In / Providers → "Allow new users to sign up"**. Off = only accounts already in Users can sign in; on = open sign-up (the decision in section 0). To add an author while it is off, turn it on, let them sign in once, turn it off.
- **SPA:** `src/supabaseClient.js` stays the only client, with `auth: { flowType: 'pkce' }`. New `src/auth/AuthProvider.jsx` (`getSession`, `onAuthStateChange`, `signIn` = `signInWithOAuth({ provider: 'google', options: { redirectTo: origin + '/author' } })`, `signOut`). It wraps **only the author routes**, so solver pages never touch auth state.
- Superseded for the wrapped routes and the redirect target by [ADR 0009](../decisions/0009-auth-on-public-pages.md): the public pages offer optional sign-in too, and the game page still has none.
- A signed-in author who plays a board sends an `authenticated` JWT. That works because `add_session_sharing.sql` grants the RPCs to `anon, authenticated` and the session policies have no `TO` clause. Checked in slice 1.
- **Route:** replace the `import.meta.env.DEV` gate in `App.jsx` with a lazy `AuthorRoutes` chunk at `/author/*`: `/author` (my boards), `/author/:boardId` (editor). `RequireAuth` shows a sign-in screen when signed out. The guard is UX only; RLS is the security boundary. (**Superseded by [ADR 0011](../decisions/0011-one-personal-area.md)** for `/author` as the board list: it is now `/me/boards`, `/author` redirects there, and only the editor stays under `/author`.)

## 2. Schema: one migration, `supabase/migrations/0002_boards_authoring.sql`

The clue bank is **not touched** (see section 7). Run by hand in the SQL editor, like every other change here.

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

## 3. Publishing and immutability

### Draft and published shapes

A draft placement is `{ clueCellPos, path, clueId }` (text lives in the author's clue bank; a pending clue is saved as `{ clueCellPos, path }`). A published placement is the spec shape with a frozen snapshot: `{ id, clueCellPos, path, snapshot: { clue, answer, length } }`. Ids are `p1..pN` in array order, as `AuthorPage` already derives them. The renderer reads only `snapshot`.

### `publish_board`: the only way to reach `published`

`publish_board` ships as its own migration, `supabase/migrations/0003_publish_board.sql`, so `0002` stays unchanged once it has been run. The SQL below is the original (history): `0006` made it resolve `clueId` from the caller's own bank (archived allowed, provenance `clueId` kept on the placement) and `0008` removed the inline fallback, so today every placement must carry a resolvable `clueId`.

```sql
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
```

Any client-supplied `snapshot` or `id` is ignored. `revoke ... from public` alone is not enough on Supabase (default privileges grant `EXECUTE` to `anon` by name), so `anon` is revoked explicitly and tested.

**Not checked server-side:** length match, crossings, adjacency, bounds. The editor runs `validateBoard.js` and enables Publish only when it reports no errors. A bypassed client can publish a board that crashes its own page; it is unlisted, and you check it before listing. This removes the plpgsql port of the validator and the JS/SQL parity test.

### Edit flow and why there is no unpublish

- **To change a live board:** Fork, edit, Publish. The old board stays published (unlisted or listed), so existing session URLs keep working. To retire it, take it down in the SQL editor (section 5).
- **Fork is client-side:** read the published board, insert a draft whose placements point (`clueId`) at the forker's own bank entries, created by find-or-create from the snapshot's clue/answer pairs (a fork never points into someone else's bank). It needs no RPC, since the source is public and the insert is an ordinary own-draft insert. The 50-board quota applies.
- **The lock is enforced in the database:** `boards_update_own_draft` requires the *existing* row to be a draft, so no client call can modify a published row, and `publish_board` is the only writer.
- **Why a lock at all:** `filled_cells` is keyed `"r,c"`, so any geometry or letter edit silently corrupts every existing session.
- **"I published too early":** fork it (the original stays as an unlisted orphan, which costs nothing). With no unpublish there is no race with `set_cell` and no "has progress" logic.

## 4. Editor evolution (`AuthorPage` to real editor)

Reuse the existing editor UI and `validateBoard.js`; change persistence and identity only.

1. **Extract** `BoardEditor({ value, onChange, readOnly })` from `AuthorPage.jsx` (everything from `renderGrid` down, no `localStorage` or routing). Behavior-neutral.
2. **`validateBoard.js` gets the rules the server no longer enforces but a published board needs:** `answer-charset` (1-30 Hebrew letters `א-ת`; otherwise a Latin answer publishes but is unsolvable, because `isSolved` compares against `normalizeLetter` output, which is `null` for non-Hebrew), `clue-text` (1-200 chars, no control or bidi characters), and rows/cols ≤ 15 via a `MAX_SIZE` exported from `boardRender.js`. `board-1` (English "APPLE") would fail `answer-charset`, so give `validate-board.mjs` a `--legacy` flag that skips it.
3. **Routes:** `/author` lists the author's boards (title, status, updated, listed badge; New, Fork, Delete draft; **superseded by [ADR 0011](../decisions/0011-one-personal-area.md):** the list is `/me/boards`, and Fork reads "Edit a copy"). `/author/:boardId` is the editor; a published board opens read-only with that button.
4. **New:** `insert({ title, rows, cols, cells, placements })` (id, owner, status from defaults), then navigate to the editor, `/author/:id`.
5. **Autosave:** debounce about 1.5 s, `update({...}).eq('id', id).eq('updated_at', loadedAt).select('updated_at')`. Zero rows means it changed elsewhere: show "reload / overwrite", never clobber silently. Also keep `author:draft:${id}` in `localStorage` as a safety net.
6. **Publish button:** enabled when `validateBoard` has no errors; calls `publish_board`, then goes to `/b/:id` with "published, unlisted: share the link".
7. **Export SQL stays** behind a disclosure: the only way to create a *listed*, specific-id board, and a lifeboat if the app is down. `boardSql.js` must emit `listed = true` (insert and `on conflict`) and leave `owner_id` null, or an exported board never reaches the home page. JSON import creates a new draft.
8. **Solver pages:** `HomePage` becomes `.eq('listed', true)`; `BoardLandingPage` and `SessionPage` add `.eq('status', 'published')`. Without the second change, an author opening their own draft URL would load a snapshot-less draft and crash the renderer.

RTL: nothing changes. Geometry stays logical in the database; the editor keeps mirroring at render time.

## 5. Security summary

Assume a hostile person with a Google account (cheap) and the public anon key.

| Attack | What stops it |
| --- | --- |
| Read or edit another author's board | Every policy requires `owner_id = auth.uid()`; `publish_board` repeats the check and gives the same "not found" for missing and foreign ids. |
| Forge `status`, `listed`, `owner_id`, `published_at` | Column `GRANT`s plus `WITH CHECK (owner_id = auth.uid() and status = 'draft')`. |
| Edit a published board under live sessions | Update policy needs the existing row to be a draft; no RPC edits content. |
| Reach `published` without the RPC | There is no other write path. |
| Oversized payloads | `boards_limits_check` (≤21×21, ≤150 placements, 20 kB cells, 150 kB placements, title ≤80) and the 50-board quota. |
| Anonymous Supabase user | Anonymous sign-ins off; `is_author()` rejects `is_anonymous`. |
| `SECURITY DEFINER` abuse | `search_path` pinned, `is_author()` and owner checked first, revoked from `public` and `anon`. |
| Spam on the home page | Never listed without you. |
| Bidi/control-character spoofing | Title in the CHECK; clues in `publish_board` and `validateBoard`. React renders text (verify `grep dangerouslySetInnerHTML src` at implementation). |

**Residual risks, not closed:** "unlisted" is not private (anon can enumerate `published` rows via the API, matching the known session-enumeration gap); many cheap accounts can fill storage (watch with the query below; about 60 maxed-out accounts to fill 500 MB); an author can share an offensive board by link; a bypassed client can publish an invalid board that breaks only its own page.

**Moderation: SQL editor only, no admin UI** (superseded by [admin-design](admin-design.md); the queries below still work, unlogged)

```sql
select id, title, owner_id, listed, published_at from boards
 where status = 'published' order by published_at desc limit 50;           -- review
update boards set listed = true  where id = 'b-xxxxxxxxxx' and status = 'published';   -- promote
update boards set status = 'removed', listed = false where id = 'b-xxxxxxxxxx';        -- take down
-- Block a user: delete them in Authentication → Users (boards become ownerless and locked).
select owner_id, count(*) boards, sum(octet_length(placements::text) + octet_length(cells::text)) bytes
  from boards group by 1 order by bytes desc limit 20;                      -- storage watch
```

## 6. Slices (each deployable and testable alone)

> History, as built then. **Superseded by [ADR 0011](../decisions/0011-one-personal-area.md)** where `/author` means the board list: that is now `/me/boards`.

**Slice 0, dashboard setup (no code):** Google Cloud OAuth client; Supabase Google on, Email off, anonymous off, URLs.

**Slice 1, auth + guarded `/author` shell:** `AuthProvider`, `RequireAuth`, lazy `AuthorRoutes`; `/author` shows "signed in as …" and links to the dev editor. No DB change. Tests:
1. Signed out: `/author` shows sign-in; `/`, `/b/board-1` and session URLs work unchanged.
2. Sign in, land back at `/author` with the email; reload keeps it; sign out works.
3. Signed in, type a letter in a session; a second anonymous browser sees it (proves `set_cell` works for `authenticated`).
4. `POST /auth/v1/signup` with an email, and with an empty body (anonymous): both rejected.
5. Production build: `/author` deep link works and the main bundle has no editor code.

**Slice 2, schema + RLS + solver-page filters:** run `0002`, then deploy the `HomePage` / `BoardLandingPage` / `SessionPage` filters and the `boardSql.js` change. The order is safe: the `listed` column must exist before the new query, and nothing can be published before slice 4. Tests: the SQL below plus `rls-smoke.mjs`.

**Slice 3, server-persisted drafts:** `BoardEditor` extraction, My boards, new/load/autosave with the `updated_at` check, local backup, Fork, Export SQL kept; no Publish yet. Tests: reload persists; editing in two browsers shows the conflict message and loses nothing; a draft is invisible to anon and to a second Google account; the 51st board fails readably; a known board imported as JSON renders as in the old `/author`; Export SQL output matches the old `boardSql.js` for the same board.

**Slice 4, publish:** `publish_board`, the new `validateBoard` rules, `--legacy` flag, Publish button. Tests:
1. A valid board opens at `/b/:id`, plays from a second anonymous browser, and is **not** on the home page.
2. As the author via the API: `update boards set status='published'` is denied; editing the published row affects 0 rows.
3. Another author calling `publish_board` on it gets "board not found".
4. You list it with the runbook query and it appears on the home page.
5. Fork a published board (including `board-2` after the claim script): an editable draft whose inline text equals the snapshot.

### RLS check without a test suite

Run in the SQL editor in one transaction, always ending in `rollback`:

```sql
begin;
  insert into auth.users (id) values                       -- if required columns block this, use two real uids
    ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2');

  set local role authenticated;                            -- author A
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  insert into boards (title, rows, cols, cells, placements)
    values ('t', 1, 1, '[[{"role":"open"}]]', '[]');       -- OK: draft owned by A
  select id, owner_id, status, listed from boards where owner_id = auth.uid();   -- 1 row, draft, unlisted
  -- each of these must FAIL (permission denied for column):
  --   insert ... (..., status) values (..., 'published');   update boards set status = 'published';   update boards set owner_id = ...;

  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
  select count(*) from boards where status = 'draft';      -- author B: 0
  update boards set title = 'x' where title = 't';         -- UPDATE 0
  delete from boards where title = 't';                    -- DELETE 0

  reset role; set local role anon;
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  select id from boards;                                   -- only published rows
  select publish_board('board-1');                         -- permission denied for function
  insert into boards (title, rows, cols, cells, placements) values ('x', 1, 1, '[]', '[]');   -- permission denied
rollback;
```

Also check that a JWT with `"is_anonymous": true` is refused by every write policy, and that a published row updates 0 rows after `publish_board`.

`rls-smoke.mjs` (same style as `test-connection.mjs`, anon key only) asserts: `select` on `boards` returns only published rows; `insert`/`update`/`delete` on `boards` and `publish_board` are rejected; `set_cell` on a fresh session still works. Exit non-zero on any failure; run it before and after the migration.

## 7. Deliberately left out

- **Server-side `validate_board` and the parity test.** Reinstate if listed-by-default or untrusted clients ever matter.
- **Clue bank ownership and `clueId`** (orphan handling, bank manager UI). Done: see `docs/stories/clue-bank/README.md` and migrations `0005`-`0008`. The bank is per-author private (`owner_id`, owner-only RLS), the answer is immutable, entries are archived rather than deleted, and drafts relink on edit; the manager UI is `/me/clues` (`/author/clues` until [ADR 0011](../decisions/0011-one-personal-area.md)) and `src/clueBank.js` is the only code that queries the table. (History: originally nothing referenced the bank and `0001` made it read-only.)
- `unpublish_board`, `archive_board` and `fork_board` RPCs, the `archived` status and the `forked_from` column. Retire by taking a board down; fork on the client.
- Publish rate limits, draft/published count quotas, bank quotas.
- Allowlists, profiles, bylines, in-app reports, an admin UI, co-authoring, draft playtest, version history, hiding `owner_id`, closing session enumeration, a migration runner.

## 8. Open items (defaults chosen)

1. **Limits:** 50 boards per author, 21×21, ≤150 placements, answers ≤30, clues ≤200. Loosen freely.
2. **Answers must be Hebrew letters only** on new boards (`board-1` is exempt because legacy rows are never re-validated). Say so if you want Latin or digits.
3. **Unlisted by default** means a new author cannot reach the home page without you. Listed-by-default is not advisable with open sign-up and no server-side validation.
4. **Open sign-up is a Supabase switch, not a Google one.** Leave "Allow new users to sign up" off until you want public authors (section 1). Publishing the consent screen is optional for these scopes.
5. **The thin server is reversible.** If you want server-side validation later, use a plpgsql validator or an Edge Function (which could import `validateBoard.js` directly, at the cost of a deploy toolchain you do not have).
