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

B1 to B10 are in [stories.md](stories.md), each with its scope, acceptance criteria and definition of done.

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
