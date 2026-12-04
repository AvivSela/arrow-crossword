# Clue bank: stories

> **Status:** completed; kept as the record. Part of the [clue-bank plan](README.md), which holds the decisions, the global definition of done, the testing standards and the order.

## Stories

### B1. Bank table belongs to an owner (SQL, `0005_clue_bank_owner.sql`)

As an author, I want my clue bank to be private and writable by me, so that nobody else can read or deface it.

**Scope**

- Add `owner_id uuid not null default auth.uid()` and `archived_at timestamptz`. Change `id` to `text primary key default gen_random_uuid()::text`.
- `length` is already a column with `check (length = char_length(answer))`. Add a `before insert` trigger that sets it from `answer`, so clients never send it.
- Backfill: first run `select count(*) from clue_bank`. If it has rows, assign them to the author's id in the script; if empty, nothing to do.
- Drop "Anyone can read clue bank". Add owner-only `select`, `insert` and `update` policies, using `is_author()` as `0002` does. No `delete` policy.
- Trigger: reject any update that changes `answer`. `clue` is stored trimmed, 1-200 characters, with no control or bidi characters (same rule as `clue-text`). `answer` matches `^[א-ת]{1,30}$` (same rule as `answer-charset`).
- Unique `(owner_id, clue, answer)`.

**Acceptance criteria**

- AC1. Given the bank is empty or has rows, when `0005` is run twice, then neither run errors, and any pre-existing rows belong to the author named in the script.
- AC2. Given author A, when A inserts `{clue, answer}` without `id`, `owner_id` or `length`, then a row exists with A as owner, a generated id and `length` equal to the number of letters.
- AC3. Given A already has the pair, when A inserts the same clue and answer again, then a unique violation is raised; and an `upsert` on `(owner_id, clue, answer)` returns the existing row. The same answer with a different clue is accepted.
- AC4. Given A's rows, when author B or `anon` selects, then zero rows are returned; and when B updates A's row, or `anon` inserts, then the write is denied or affects zero rows.
- AC5. Given A's row, when A changes the clue text, then it succeeds and `updated_at` moves; when A changes the answer, then it fails.
- AC6. Given A's row, when A deletes it, then the row is still there (no delete policy).
- AC7. When A inserts an empty clue, a 201-character clue, a clue with a control or bidi character, an answer in Latin letters, a 31-letter answer or an answer containing a space, then each is rejected.
- AC8. When A sets `archived_at`, then A can still select the row and the answer is unchanged.

**Definition of done**

- `supabase/tests/rls-check.sql` has a new block covering AC2 to AC8 as author A, author B, an anonymous JWT and `anon`.
- The result of `select count(*) from clue_bank` before the migration is written in the report.

### B2. Data layer and "My clues" page (UI)

As an author, I want to manage my clues in one place, so that I can fix wording or archive a clue without opening a board.

**Scope**

- New `src/clueBank.js` with the only bank queries: `listClues()` (own, not archived, newest first), `listAllForResolution()` (including archived, for the editor), `findOrCreateClue({clue, answer})` (one `upsert` with `onConflict: 'owner_id,clue,answer'` that sets `archived_at: null` and returns the row; a batch form takes a list of pairs, for fork), `updateClueText`, `archiveClue`.
- Route `/author/clues` (lazy, under the existing `AuthProvider` and `RequireAuth`) and a link from `MyBoardsPage`.
- A table with search, an add form validated with the B1 rules, inline edit of the clue text, and archive with inline confirm. The answer is read-only after creation.
- Server errors show a readable message, as `insertErrorMessage` does for boards.

**Acceptance criteria**

- AC1. Given a signed-out visitor, when they open `/author/clues`, then they get the same sign-in handling as the other `/author` routes.
- AC2. Given the author has clues, when the page loads, then it lists only their non-archived clues, newest first, with clue, answer and length; with none, it shows an empty-state message.
- AC3. Given a valid clue and answer, when the author adds them, then the row appears; when they add the same pair again, then no second row appears and no error is shown.
- AC4. Given an invalid clue or answer (empty, too long, non-Hebrew answer, over 30 letters), when the author submits, then a message names the problem and no request is sent.
- AC5. Given a listed clue, when the author edits its text, then the new text is saved and shown; the answer cell cannot be edited.
- AC6. Given a listed clue, when the author clicks Archive, then an inline confirm appears; confirming removes the row from the list, cancelling changes nothing.
- AC7. Given several clues, when the author types in the search box, then the list narrows to rows whose clue or answer contains the text.
- AC8. `listAllForResolution()` returns archived rows as well as active ones.

**Definition of done**

- `e2e/` has a spec covering add, duplicate add, edit and archive request shapes, with `stubSupabase` extended for `clue_bank`.
- A short manual run of AC3, AC5 and AC6 against the real Supabase project is in the report.

### B3. Publish resolves from the bank (SQL, `0006_publish_board_bank.sql`)

As an author, I want publishing to freeze bank clues into the board, so that published boards are stable and don't depend on my bank.

**Scope**

- `create or replace function publish_board`: for a placement with `clueId`, load the row from `clue_bank` where `owner_id = auth.uid()` (archived allowed); fail with a clear message if not found. Write `snapshot` as before, plus `'clueId'` at placement level for provenance.
- **Temporary:** a placement without `clueId` still freezes its inline text, exactly as in `0003`, so drafts keep publishing until the cutover. Mark this branch with a comment `-- remove in 0008`.
- Everything else stays as in `0003`: ids `p1..pN`, validations, `listed = false`.

**Acceptance criteria**

- AC1. Given a draft with only inline placements, when it is published, then the stored placements are identical to what `0003` produced for the same input.
- AC2. Given a draft whose placements all carry `clueId`, when it is published, then each `snapshot.clue` and `snapshot.answer` equal the bank row's values, `snapshot.length` equals the path length, the placement keeps its `clueId`, and ids are `p1..pN`.
- AC3. Given a draft mixing both kinds, when it is published, then both are frozen correctly.
- AC4. Given a `clueId` that belongs to another author, when the owner publishes, then it fails with a clear message and the board stays a draft.
- AC5. Given a `clueId` that does not exist, when the owner publishes, then it fails with a clear message and the board stays a draft.
- AC6. Given a `clueId` whose row is archived, when the owner publishes, then it succeeds.
- AC7. Given a published board, when the author later edits the bank clue's text, then the board's `snapshot` is unchanged.
- AC8. `anon` cannot execute the function; the 0003 checks (not a draft, empty board, bad clue text) still fail as before.

**Definition of done**

- The last block of `supabase/tests/rls-check.sql` covers AC1 to AC8.
- The solver opens one board published before `0006` and one published after, and both play normally (reported).

### B4. Placement mapping and validation (code, no UI)

As a developer, I want `fromRow`/`toRow`, `toBoardRow` and the validator to understand `clueId`, so that the editor can use bank clues without changing its model.

**Scope**

Why these files: `BoardEditor.jsx` reads `p.snapshot` in about fifteen places (grid letters, clue cells, letter count) and creates blank placements with `snapshot: {clue:'', answer:''}`. `validateBoard` is fed `toBoardRow(draft)`, which today rebuilds each placement without any id field and reads `p.snapshot.clue` (it would throw on a null snapshot). So `snapshot` must stay non-null in the editor model (decision 8), and `clueId` must travel through `toBoardRow` for the validator to see it.

- `fromRow(row, bank)`: for a placement with `clueId`, look it up in `bank` (a `Map` id to `{clue, answer}`) and fill `snapshot`. If the id is not in the bank, drop it: `clueId` is `null` and `snapshot` is blank, so the existing `clue-text` and `answer-charset` errors already flag it and no separate "missing" rule is needed. Legacy inline and published placements still work (temporary, removed in B8).
- `toRow(draft)`: a placement with `clueId` writes `{ clueCellPos, path, clueId }`. A placement without it still writes inline text (temporary, see decision 9).
- `toBoardRow` (`src/boardSql.js`): add `clueId` to the placement only when present.
- `src/validateBoard.js` (pure): add `clue-duplicate` as a **warning**, not an error (the spec lists duplicate `clueId` as a warning). Add an optional second argument `{ requireClueId }`; when true, a placement without `clueId` is the error `clue-uncommitted`. Update the header comment that says bank rules are not implemented.
- Keep all of these modules pure (no Supabase import).

**Acceptance criteria**

- AC1. Given a stored placement with `clueId` that is in the bank, when `fromRow` runs, then the placement has the bank's `clue` and `answer` in `snapshot` and keeps its `clueId`.
- AC2. Given a stored `clueId` that is not in the bank, when `fromRow` runs, then `clueId` is `null` and `snapshot` is blank (no throw).
- AC3. Given legacy inline and published rows, when `fromRow` runs, then the result is the same as before this story.
- AC4. Given a draft with a `clueId` placement, when `toRow` runs, then that placement is exactly `{ clueCellPos, path, clueId }`; and given one without, it still has inline `clue` and `answer`.
- AC5. Given a draft with no `clueId` anywhere, when `toBoardRow` and `boardToSql` run, then the output is byte-identical to before (`author-golden` diff is empty); with a `clueId`, the placement carries it.
- AC6. Given the same `clueId` on two placements, when `validateBoard` runs, then `warnings` has one `clue-duplicate` entry and `errors` has none from it.
- AC7. Given a placement without `clueId`, when `validateBoard` runs with `{ requireClueId: true }`, then `errors` has `clue-uncommitted` for it; without the option, it does not.

**Definition of done**

- `scripts/draft-roundtrip.mjs` has cases for: `clueId` resolved, `clueId` not in the bank, legacy inline, published.
- `scripts/validate-fixtures.mjs` has a passing and a failing case for `clue-duplicate` and for `clue-uncommitted`.
- The app behaves exactly as before in the browser (no UI change); smoke-checked by opening and autosaving one existing draft.

### B5. Editor creates and picks bank clues (UI) and fork uses the bank

As an author, I want to type a new clue or pick an existing one while editing a board, and to fork a board without losing the link to the bank.

**Scope**

B5 does not change `toRow`, so inline text keeps being saved for uncommitted placements and nothing typed is lost before B6 runs. It is safe to merge B5 and run B6 later.

Only the clue form of `BoardEditor.jsx` changes (the `fieldset` with the clue and answer inputs). The grid rendering and the two places that create a blank placement stay as they are, because `snapshot` is still always present.

- `DraftEditorPage` loads the bank with `listAllForResolution()` next to the board and passes the `Map` to `fromRow`, and passes the bank list, an `onCommitClue` callback and `requireClueId` to `BoardEditor`.
- In the clue form, add a picker (search, filtered to the path's length) next to the clue and answer fields. Typing in either field clears `clueId` (the placement is pending). Leaving a field or pressing Enter, when both are valid, calls `onCommitClue`, which runs `findOrCreateClue` and sets `clueId` (decision 5). A linked placement shows a "from bank" mark; a pending one shows "not saved to bank".
- `BoardEditor` stays a controlled component with no Supabase code. Without the new props, as in the dev-only `/author/local` page, it behaves exactly as today with plain snapshots.
- Pass `requireClueId` to `validateBoard` (B4), so the existing gate (Publish disabled while errors exist) blocks publishing while any placement is uncommitted. Render warnings below the error list in a muted colour.
- Fork (`forkBoard` in `src/pages/author/boardActions.js`, called from `MyBoardsPage` and the read-only editor view, so its `{ id } | { error }` result stays the same): read the published board, run the batch `findOrCreateClue` for the distinct snapshot pairs, then insert `forkRow(source, idByPair)` with `clueId`s. `forkRow` stays pure and takes the pair-to-id map.

**Acceptance criteria**

- AC1. Given a placement with a valid path, when the author types a new clue and answer and leaves the field, then a bank row exists for the pair, the placement is linked ("from bank"), and the next autosave stores `clueId`.
- AC2. Given a pair already in the bank, when the author commits it again (here or on another board), then no second bank row appears and the placement links to the existing one.
- AC3. Given the picker is open on a placement whose path has N cells, when the author searches, then only entries with N letters are offered, and archived entries are not; choosing one fills both fields and links it.
- AC4. Given a linked placement, when the author edits either field, then the link mark changes to "not saved to bank" and, after commit, the placement points to the found or created entry while the old entry is unchanged.
- AC5. Given a draft with a linked clue, when the author edits that clue's text on the My clues page and reloads the draft, then the new text shows in the editor.
- AC6. Given a draft with any uncommitted placement, then Publish is disabled and the error list shows `clue-uncommitted`; once all are committed, Publish is available.
- AC7. Given the same `clueId` used twice on one board, then a muted warning appears and Publish stays available.
- AC8. Given a `clueId` that is no longer in the bank (for example deleted by SQL), when the draft loads, then the placement shows blank and the usual clue errors, not a crash.
- AC9. Given a published board, when its owner or another author forks it, then the new draft's placements all have `clueId`, the bank rows belong to the forker, and the original board is unchanged.
- AC10. Given `/author/local` (dev only), then it works as before and "Copy SQL" output is unchanged.

**Definition of done**

- `scripts/draft-roundtrip.mjs` updated for `forkRow(source, idByPair)`.
- `e2e/` has specs for commit-creates-row, commit-reuses-row, uncommitted-blocks-publish and fork-uses-bank, with `stubSupabase` extended. `npm run test:e2e` passes.
- Manual run of AC1, AC4 and AC9 in two browsers (author and a second signed-in author for fork) is in the report.

### B6. Convert existing drafts (SQL, `0007_drafts_to_bank.sql`)

As an author, I want my current drafts moved onto the bank, so that every draft uses the single shape.

**Scope**

- For each draft board (`status = 'draft'`), insert each distinct inline `(clue, answer)` pair into the board owner's bank (`on conflict do nothing`), then rewrite that board's `placements` to `{ clueCellPos, path, clueId }`.
- Only drafts are touched. Published and removed boards keep their snapshots, and legacy `board-1..3` are ownerless and untouched.
- Skip a board whose inline pair fails the B1 rules and print its id instead, so a bad row is never silently dropped.
- Take a backup first: `create table boards_backup_0007 as select id, placements from boards where status = 'draft';`
- Run with no draft open in an editor (the migration changes `updated_at`, which triggers the conflict prompt).

**Acceptance criteria**

- AC1. After the migration, a check query returns zero drafts that contain a placement without `clueId` (apart from boards listed as skipped).
- AC2. Given any converted draft, when it is opened in the editor, then every clue and answer shows the same text as before the migration.
- AC3. The number of new bank rows equals the number of distinct `(owner, clue, answer)` pairs in the drafts, and no bank row was created for another owner.
- AC4. Published, removed and legacy boards are byte-identical before and after (compare `placements` using the backup or a hash).
- AC5. Running the migration a second time changes nothing and raises no error.
- AC6. Every skipped board is printed with its id and the reason.

**Definition of done**

- `boards_backup_0007` exists and is mentioned in the report.
- The report lists how many drafts, pairs and skipped boards were involved.
- A draft converted by the script is opened, edited and published once as a manual end-to-end check.

### B7. Publish requires a bank clue (SQL, `0008_publish_board_bank_only.sql`)

As a maintainer, I want the temporary inline path removed from publishing, so that only one shape exists.

**Scope**

- Remove the inline fallback from `publish_board`: every placement must carry a resolvable `clueId`. Run only after B6's check query shows zero inline drafts.

**Acceptance criteria**

- AC1. Given a draft with an inline placement, when it is published, then it fails with a clear message and the board stays a draft.
- AC2. Given a draft whose placements all have a resolvable `clueId`, when it is published, then it succeeds as in B3 AC2.
- AC3. The B3 cases for another author's `clueId`, a missing `clueId`, an archived `clueId`, a frozen snapshot and `anon` still pass.

**Definition of done**

- `rls-check.sql` updated: the inline-only cases from B3 now expect failure.
- The `-- remove in 0008` comment in `0006` no longer applies and the temporary branch is gone from the function.

### B8. Remove inline code paths (code)

As a maintainer, I want the inline branches gone from the app, so that a reader sees one shape.

**Scope**

- Delete the legacy inline reading in `fromRow` (published rows still read `snapshot`) and change `toRow` so a placement without `clueId` is written as `{ clueCellPos, path }` only (decision 9). The dev-only `/author/local` editor is out of scope: it keeps plain snapshots and never calls `toRow`.
- Only after B7.

**Acceptance criteria**

- AC1. Given a draft with a pending placement, when `toRow` runs, then that placement is exactly `{ clueCellPos, path }`.
- AC2. Given a row with legacy inline placement fields, when `fromRow` runs, then they are ignored (the placement loads blank).
- AC3. Given a published row, when `fromRow` runs, then it still reads `snapshot` and opens read-only.
- AC4. A pending placement's text is restored from the `author:draft:${id}` localStorage copy after a reload.

**Definition of done**

- The round-trip and fixture scripts pass with the inline cases removed.
- A grep for `p.clue` / `p.answer` style inline access in `src/boardDrafts.js` finds none.
- `boards_backup_0007` is dropped (one line of SQL, run by the user) once they are satisfied, and this is noted in the report.

### B9. Documentation

As a future contributor, I want the docs to match the code, so that the next change doesn't start from the old model.

**Scope**

- Update `CLAUDE.md` ("Current implementation status", "Drafts") and `docs/specs/authoring-design.md` with the bank, the single placement shape, the immutable-answer rule, relink-on-edit, the archive rule and the `/author/clues` route.
- Replace the stale `0001` header comment about "no auth, no write policy" with a pointer to `0005`.
- Add the bank migrations (`0005` to `0008`) to the "Database changes" paragraph.

**Acceptance criteria**

- AC1. A grep for "nothing references it yet", "no placement carries a `clueId`" and the old inline draft shape `{ clueCellPos, path, clue, answer }` finds only statements marked as history.
- AC2. A new contributor following only `CLAUDE.md` can find where the bank is queried (`src/clueBank.js`), how a draft is stored, and which SQL files to run and in what order.

**Definition of done**

- Every command, route and file name mentioned in the new text exists (checked by running or opening it).
- This plan file is marked as completed at the top, with the date and the commit that finished each story.

### B10 (optional). Fix a typo on a published board (SQL + small UI)

As an author, I want to correct a clue's wording on a published board, so that I don't need to fork it and lose its link.

**Scope**

- RPC `refresh_snapshot(p_board_id, p_placement_id)` (`0009_refresh_snapshot.sql`): owner only, board must be published, placement must have `clueId`. Reads the bank row and overwrites **only** `snapshot.clue`. Refuses if the bank's `answer` differs from the snapshot's, which can't normally happen given B1.
- A "Refresh clue text" action on the read-only editor view for the owner, shown for placements whose bank text differs from the snapshot.
- Skip this story if "fork and republish" is acceptable.

**Acceptance criteria**

- AC1. Given a published board whose bank clue text was changed, when the owner refreshes that placement, then `snapshot.clue` equals the bank text and every other field of the board is unchanged.
- AC2. Given another author, `anon`, a draft board, or a placement without `clueId`, when they call the RPC, then it is rejected.
- AC3. Given a bank answer that differs from the snapshot's, when the owner refreshes, then it is refused with a clear message.
- AC4. Given an existing session on the board, when the text is refreshed, then its `filled_cells` are untouched and the board still solves.
- AC5. The action shows only for placements whose text actually differs, and only for the owner.

**Definition of done**

- `rls-check.sql` covers AC1 to AC4.
- A manual run on a real published board (change the bank text, refresh, open the solver) is in the report.
