# Clue bank: migration plan and stories
> **Status:** completed; kept as the record of decisions and stories. Superseded for day-to-day use by `docs/architecture/implementation-notes.md`.

**Status: completed 2026-10-31 (B10 implemented afterwards, see below).** Commits: B1 `8672507`, B2 `57be398`, B3 `40f8fd2`, B4 `fcdc64a`, B5 `19bf05e`, B6 `6b95707`, B7 `ed12da6`, B8 `a719c2a`, B9 the commit after it in `git log`. The sections below are the plan as written; "Where we are" is the starting point, kept as history.

Goal: let an author reuse a `{clue, answer}` across boards. Every clue lives in `clue_bank`, and a draft placement points to it with `clueId`. Published boards keep reading a frozen `snapshot`, so nothing a solver sees changes after publish.

## Where we are (history: the state before B1)

- `clue_bank` exists (`0001`) but nothing uses it. It has no owner, is readable by everyone, and has no write policy.
- A draft placement is stored inline: `{ clueCellPos, path, clue, answer }` (`toRow` in `src/boardDrafts.js`).
- `publish_board` (`0003`) freezes the inline text into `snapshot` with ids `p1..pN`.
- The editor holds placements as `{ clueCellPos, path, snapshot: { clue, answer } }`. `validateBoard.js` and the solver only ever see that shape.

## Target

```
clue_bank   (owner, clue, answer; clue text editable, answer immutable, archive instead of delete)
draft       placement { clueCellPos, path, clueId }              <- the only draft shape
published   placement { id, clueCellPos, path, clueId?, snapshot: { clue, answer, length } }
```

"Snapshot" exists only on published boards. A draft never holds clue text of its own.

## Decisions (kept simple on purpose)

1. **Bank first.** A new clue is written to the bank when the author commits it in the editor; the placement stores only `clueId`. There is no inline state in drafts.
2. **Reference in drafts, freeze on publish.** Only drafts follow bank edits. Published boards never change on their own.
3. **The bank is private per author.** Readable and writable only by its owner. Published boards read `snapshot`, so the solver never needs the bank. This replaces the open-read policy from `0001`.
4. **Answer is immutable, clue text is editable.** To change an answer, create a new bank entry. This keeps every use of an entry length-compatible with its path, and keeps saved sessions valid.
5. **Editing a clue in the board editor means relinking, not editing the bank entry.** Typing in the clue form drops the placement's `clueId`, so it becomes *pending*. Committing (blur or Enter, both fields valid) does find-or-create for the pair and points the placement at it. The old entry is untouched. Wording changes to an existing entry are made only on the "My clues" page, which is the one place where one edit reaches every draft that uses it.
6. **Find-or-create is a plain upsert.** A unique `(owner_id, clue, answer)` makes "commit the same pair twice" return the existing row, and the upsert also sets `archived_at = null`, so reusing an archived clue brings it back. The same call serves the editor and fork.
7. **No hard delete.** Placements are JSON, so Postgres can't enforce a foreign key. Use `archived_at`. An archived clue stays resolvable by drafts that already use it; it is just hidden from the picker. This also handles bank clutter from throwaway clues.
8. **The editor model keeps `snapshot`.** In the editor a placement is `{ clueCellPos, path, snapshot: { clue, answer }, clueId? }`: `snapshot` is always present and is the working text (the grid, letter count and clue cells all read it, as `BoardEditor.jsx` does today); `clueId` is set once the clue is committed. `fromRow` fills `snapshot` from the bank and `toRow` writes `clueId` back. The solver is untouched. `toBoardRow` in `boardSql.js` passes `clueId` through only when present, so the dev-only `/author/local` editor and its "Copy SQL" output are unchanged.
9. **A pending placement ends up saved as position and path only.** A placement with no `clueId` (just created, or being retyped) is written as `{ clueCellPos, path }`. Its typed-but-uncommitted text is not on the server; it survives a reload only through the existing `author:draft:${id}` localStorage copy. Publishing is blocked until every placement is committed. *During the cutover (B4 to B7) `toRow` still writes inline text for pending placements, so no typed text is lost while old drafts exist; B8 removes that.*
10. **Fork writes into the forker's bank.** A fork never points into someone else's bank. It runs the same find-or-create for each clue of the source's snapshot, then inserts the draft. This is not atomic; if the draft insert fails, the extra bank rows are harmless (archive them).
11. **Cutover, then remove the old path.** Existing inline drafts are converted once by a SQL script. Afterwards the inline fallbacks in `publish_board`, `fromRow` and `toRow` are deleted, so the code ends with exactly one draft shape.
12. **Correcting a published typo is optional and last** (B10). Until then the answer is "fork and republish".

## How to read a story

Each story has four parts:

- **Scope:** what to build, so the story is not bigger than it looks.
- **Acceptance criteria (AC):** observable behaviour, written as Given / When / Then. Each AC can be checked by running a script, a SQL block, an e2e test or a short manual step. A story is accepted only when every AC passes.
- **Definition of done (DoD):** the artefacts and checks that must exist beyond the ACs: tests added, files written, SQL run, results reported.
- The **global DoD** below applies to every story and is not repeated.

## Global definition of done

A story is done only when all of these are true:

1. `npm run build` passes.
2. `node scripts/author-golden.mjs | diff - scripts/author-golden.expected.txt` prints nothing.
3. Every script the story touches passes: `scripts/draft-roundtrip.mjs`, `scripts/validate-fixtures.mjs`, and `npm run test:e2e` where the story says so.
4. Every acceptance criterion has a recorded result (pass, or a stated reason it was checked another way).
5. For a SQL story: the migration file has a header comment in the style of `0003` (what it does, what it depends on, that it is idempotent and run by hand), is safe to run twice, and has a test block in `supabase/tests/`. The user has run both in the Supabase editor and every check passed. The test file still ends in `rollback`.
6. For a UI story: checked at a 360px and a 1200px viewport (no horizontal scroll), Hebrew text renders right-to-left in its fields, and existing Hebrew and English strings are kept.
7. No source file queries `clue_bank` outside `src/clueBank.js` (once B2 exists).
8. **Tests, per "Testing standards" and the test plan table:** every acceptance criterion maps to a named check (or has a stated reason it does not); each new check was seen to fail before the code made it pass; passing, failing, boundary and permission cases are covered; `npm run test:unit` (from B4 on) and, where the plan says so, `npm run test:e2e` pass with no skipped or commented-out cases; and a second run gives the same result.
9. The story report contains: the AC-to-test mapping, the exact commands run with their pass/fail result, the manual steps done, and anything not verified, with the reason.
10. One commit on main (conventions in `CLAUDE.md` apply). Stop after each story.

## Testing standards

The repo has no unit-test framework, and this plan does not add one. It keeps the three kinds of check it already has and applies the same discipline to each. Pick the cheapest level that can prove an acceptance criterion.

| Level | Where | Use for |
|---|---|---|
| Pure-function checks | Node scripts in `scripts/` (`draft-roundtrip.mjs`, `validate-fixtures.mjs`, `author-golden.mjs`) | `fromRow`/`toRow`/`forkRow`, `toBoardRow`, `validateBoard`, search and filter helpers. No network, no DOM. |
| Database checks | `supabase/tests/rls-check.sql`, one transaction ending in `rollback` | Policies, triggers, constraints, `publish_board`, `refresh_snapshot`. Run as author A, author B, an anonymous JWT and `anon`. |
| End-to-end checks | Playwright in `e2e/` with `stubSupabase` | UI flows and the request shape the UI sends. It cannot prove RLS; the database checks do that. |
| Manual check | A short numbered list in the story report | Only what the levels above cannot reach: real Supabase round trip, two browsers, visual layout. |

Rules for every test written in this plan:

1. **Written with the story, not after.** Each acceptance criterion maps to at least one check, and the story report lists the mapping (AC to test name). A criterion with no check needs a stated reason.
2. **Fail first.** Before the code is written (or before the fix is applied), run the new check and see it fail for the right reason. Then make it pass. A check that never failed proves nothing.
3. **Cover the unhappy paths.** For each rule, include at least one passing and one failing case (as `validate-fixtures.mjs` already does), the boundary values (empty, 1, 200 and 201 characters; 30 and 31 letters; N and N+1 path cells) and the permission cases (owner, other author, `anon`).
4. **Assert behaviour, not wiring.** Check the output of a function, the row in the database or the visible UI state. Do not assert on internal calls or exact styling.
5. **Deterministic and isolated.** No real clock, random ids, network or shared state. Scripts use fixed fixtures, SQL checks roll back, e2e specs stub every request and start from a known session. A re-run gives the same result.
6. **Fail loudly.** Every script exits non-zero on the first failed assertion and prints which case failed. No check passes by printing and being read by a human.
7. **Regression guard.** When a bug is found while working on a story, add a check that reproduces it before fixing it, and keep it.
8. **Golden files change only on purpose.** `author-golden.expected.txt` must not change in any story of this plan. If a diff appears, treat it as a bug in the change, not a file to regenerate.
9. **One command.** Add an npm script `test:unit` (in B4, where the first pure checks for this plan land) that runs `draft-roundtrip.mjs`, `validate-fixtures.mjs` and the golden diff, and exits non-zero if any fails. `npm run test:e2e` stays separate because it starts a dev server.
10. **Keep them fast.** Pure checks run in seconds; e2e specs add no real waits, only waits on visible state.

### Test plan by story

| Story | Pure-function checks | Database checks | End-to-end | Manual |
|---|---|---|---|---|
| B1 | none | AC1 to AC8 (new block in `rls-check.sql`) | none | Run `0005` and the test block |
| B2 | `listAllForResolution` and search filter helper (extract the filter as a pure function) | none | Add, duplicate add, edit, archive request shapes | AC3, AC5, AC6 on the real project |
| B3 | none | AC1 to AC8 (publish block of `rls-check.sql`) | none | Open one old and one new published board in the solver |
| B4 | AC1 to AC7 in `draft-roundtrip.mjs` and `validate-fixtures.mjs`; golden diff; add `test:unit` | none | none | Open and autosave one existing draft |
| B5 | `forkRow(source, idByPair)` cases; commit/relink helper if extracted | none | AC1, AC2, AC4, AC6, AC9 (commit creates, commit reuses, relink, uncommitted blocks publish, fork) | AC1, AC4, AC9 in two browsers |
| B6 | none | Check queries for AC1 to AC6 (run before and after, results pasted in the report) | none | Open, edit and publish one converted draft |
| B7 | none | Updated publish block: inline now fails | none | Publish one bank-linked draft |
| B8 | Round-trip cases for AC1 to AC3 (pending placement shape, legacy ignored, published read) | none | Reload restores uncommitted text from localStorage (AC4) | none |
| B9 | none | none | none | Grep and follow the documented steps |
| B10 | none | AC1 to AC4 | Refresh button shows only for owner and only when text differs (AC5) | Real board: change bank text, refresh, solve |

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

## Order and dependencies

```
B1 -> B2 -> B3 -> B4 -> B5 -> B6 -> B7 -> B8 -> B9
                                   \-> B10 (needs B3 and B7)
```

- B3 must be run before B5 reaches real users: a draft holding a `clueId` must not be published by the old `publish_board`, which would freeze blank text.
- B5 keeps saving inline text, so B6 can run any time after B5 without a rush. If you edit a draft's clue between B5 and B6, it just becomes a bank clue when you commit it.
- B6 and autosave can race: B6 changes `updated_at`, so an open editor hits the existing conflict prompt and reloads. Run B6 with no draft open.
- B7 only after B6's check query shows zero inline drafts.
- B8 only after B7, since B8 stops saving inline text.
- B1 to B4 are safe to ship one by one; the app behaves as today until B5.

## Risks

- **Orphaned references.** JSON has no foreign keys. Mitigated by archive-not-delete (decision 7); a `clueId` that still cannot be resolved turns into a blank placement that the existing rules flag (B4).
- **Bank clutter.** Every committed clue lands in the bank. Mitigated by the unique key and by archive, and the picker hides archived entries.
- **Cutover window.** Between B5 and B6, an old inline draft opened in the new editor shows as "not saved to bank" and cannot be published (the editor blocks it). No data is lost, and B6 converts it.
- **Uncommitted text after B8.** A pending placement is saved without its text (decision 9), so after a reload the text exists only in the localStorage copy. Typing then leaving the field is the commit, so the exposure is small.
- **Bank edit surprises a draft.** The text changes under the author. Expected for a reference, and answer immutability prevents length or crossing breakage.
- **Fork is not atomic.** A failed draft insert leaves harmless extra bank rows.
- **Large bank.** Client-side search is fine for hundreds of rows. Revisit with server-side search only if the bank grows past a few thousand.
