# Code quality: stories

Source plan: `docs/stories/quality/plan.md`. Starting numbers: `docs/stories/quality/baseline.md` (2026-10-31).

Goal: catch quality problems automatically (format, lint, dead code, types, tests, CI) and shrink the two biggest components, without changing behaviour.

## Status (the single source of truth for resuming)

Update this table in the same commit as the story it describes. Values: `todo`, `done <commit>`, `blocked: <reason>`.

| Story | Title | Depends on | Status |
|---|---|---|---|
| Q1 | Prettier + one reformat-only commit | none | done d5469ce (reformat) + tooling commit "Add Prettier tooling" |
| Q2 | knip config and dead-code cleanup | Q1 | done 27ec99b |
| Q3 | Audit triage | none | done b3c9b5e |
| Q4 | Complexity and size warnings | Q1 | done f153e0c |
| Q5 | Accessibility lint | Q1 | done 16400bf |
| Q6 | Vitest + port `validate-fixtures` | Q1 | done 11c327f |
| Q7 | Port `draft-roundtrip` and author golden | Q6 | done 70a9caf |
| Q8 | Tests for `boardRender.js` | Q6 | done 568ac86 |
| Q9 | Coverage reporting and floor | Q7, Q8 | done d16dec5 |
| Q10 | Typecheck setup and shared typedefs | Q9 | done (see git log "Add typecheck setup and typedefs") |
| Q11 | `@ts-check` on the pure modules | Q10 | done (see git log "Add ts-check to pure modules") |
| Q12 | Extract `Arrow` from `SessionPage` | Q8 | done (see git log "Move Arrow to components"; visual check passed 2026-11-01) |
| Q13 | Extract grid and cell rendering | Q12 | done 1114d91 (user check passed 2026-11-01) |
| Q14 | Extract toolbar (pencil, check, reveal) | Q13 | done 60f8885 (user check passed 2026-11-01) |
| Q15 | Extract realtime/session hook | Q14 | done b55aecf (user two-browser check passed 2026-11-01, incl. shared green flash and warning style in 605ba29) |
| Q16 | Split `BoardEditor.jsx` | Q9 | done (see git log "Split BoardEditor") |
| Q17 | Shared Supabase error handling | Q9 | done (see git log "Add shared Supabase error handling") |
| Q18 | Fix a11y findings in the grid and toolbar | Q5, Q15 | done af85dac (user keyboard check passed 2026-11-01) |
| Q19 | Base schema migration `0000` | none | done (file in git log "Add base schema migration 0000"; compared with the live schema 2026-11-01) |
| Q20 | Trim `CLAUDE.md` status paragraph | none | done (see git log "Trim CLAUDE.md status paragraph") |
| Q21 | `npm run quality` script | Q2, Q4, Q9, Q11 | done (see git log "Add quality script") |
| Q22 | GitHub Actions CI | Q21 | done (workflow in 74a5646, lock fix fa0a815; first green run confirmed by the user 2026-11-01) |
| Q23 | Weekly audit job and metrics log | Q22 | done (see git log "Add weekly audit and quality metrics") |

Dropped from the original plan: the dedupe step (jscpd found 0.35%, not worth a story).

## Progress log

Append one line per finished or blocked story: date, story, commit, anything the next session must know.

- 2026-10-31 Q0 baseline recorded (`docs/stories/quality/baseline.md`).
- 2026-10-31 Q1 done. Reformat was its own commit d5469ce (printWidth 120, no semis, single quotes, es5 commas, endOfLine auto; `*.md` and `*.sql` are in `.prettierignore`). Run `npm run format` before committing; `format:check` is the gate.

- 2026-10-31 Q2 done. `npm run knip` exits 0 (`knip.json`). `ARROWS` deleted, `createSession` unexported (still used by `useStartSession` in `sessions.js`); `direction` and `displayArrow` stay exported with a `@public` tag for Q8's tests (remove the tag if Q8 doesn't import them).
- 2026-10-31 Q3 done. No non-breaking fix exists; 10 findings documented in `docs/stories/quality/baseline.md` ("Audit triage"). The vite high finding clears only with a vite major bump, a candidate future story.
- 2026-10-31 Q4 done. Caps in `eslint.config.js`: complexity 35, function 650 lines, file 750 lines (worst today: 33 / 624 / 702, all `validateBoard.js` or `BoardEditor.jsx`). Lower them after Q12-Q16 (targets in the config comment).
- 2026-10-31 Q5 done. `eslint-plugin-jsx-a11y` recommended on `src/`. Two `autoFocus` disables (PlayerBadge rename, MyCluesPage edit: justified, user-opened inline inputs). For Q18: mouse-only grid cell/clue-half disables at `SessionPage.jsx` (2: clue half, cell) and `BoardEditor.jsx` (4 cell handlers + 1 `interactive-supports-focus` on the placement-list button, whose tabIndex is unset when readOnly). Find them with `grep -rn "Q18 revisits" src`.
- 2026-10-31 Q6 done. `npm test` = `vitest run`, config in `vite.config.js` (`include: src/**/*.test.js`, so Playwright's `e2e/` is not picked up). Pinned `vitest@^3` because vitest 5 needs vite 6+ and the repo is on vite 5 (a vite bump is the same candidate story as the audit finding). `scripts/validate-fixtures.mjs` deleted; `test:unit` now runs `npm test` + draft-roundtrip + check-golden.
- 2026-10-31 Q7 done. `scripts/draft-roundtrip.mjs`, `author-golden.mjs`, `check-golden.mjs` deleted; golden text moved to `src/__fixtures__/author-golden.expected.txt` (still in `.prettierignore`). `test:unit` is now just `npm test`. The definition-of-done golden/roundtrip commands no longer exist; `npm test` covers them.
- 2026-12-05 Audit fix: vite 8 and vitest 5, so the `vitest@^3` and `@vitest/coverage-v8@^3` pins from Q6 and Q9 are gone. Current triage is in `baseline.md`. e2e runs against the dev server; against `vite preview`, 10 tests that depend on dev-only routes or source URLs fail on both vite 5 and vite 8.

## How to read a story

- **Scope:** what to change, kept small enough for one commit (INVEST: independent where possible, small, testable).
- **AC:** observable results, Given / When / Then, each checkable by a command or a short manual step.
- **Needs user:** steps only the user can do (two browsers, Supabase editor). The agent stops and asks; it does not skip them.

## Global definition of done

Every story, in addition to its own AC:

1. `npm run lint` reports 0 errors and 0 warnings.
2. `npm run build` passes.
3. `node scripts/author-golden.mjs | diff - scripts/author-golden.expected.txt` prints nothing, pass (the old scripts were retired in Q7; `npm test` covers them).
4. From Q6 on: `npm test` passes. From Q10 on: `npm run typecheck` passes.
5. One commit per story on `main` (solo repo), message ends with the Co-Authored-By line, and the Status table and Progress log are updated in that same commit.
6. No behaviour change unless the story says so. Refactor stories (Q12-Q16) change structure only.
7. The story report lists the AC with pass/fail, the commands run, and anything not verified.

---

## Q1: Prettier + reformat-only commit

**Scope:** add `prettier` and `eslint-config-prettier`; `.prettierrc` matching the existing style (check what the code already uses before choosing options); `format` and `format:check` scripts; `.prettierignore` for `dist/`, lockfile and generated SQL/expected files.
**AC:**
- Given the repo, when `npm run format:check` runs, then it exits 0.
- Given the config, when `npm run lint` runs, then 0 errors, 0 warnings and no rule conflicts with Prettier.
- Given the reformat, then it is its own commit containing only whitespace/style changes (`git diff -w --stat` is near-empty or explained), and the build and golden diff still pass.

## Q2: knip config and dead-code cleanup

**Scope:** add `knip` with a config listing the standalone scripts (`rls-smoke.mjs`, `test-connection.mjs`, `validate-board.mjs`, `scripts/*.mjs`, `e2e`, `eslint.config.js`) as entries; script `npm run knip`. Resolve the 4 unused exports (`direction`, `ARROWS`, `displayArrow`, `createSession`): remove the `export` if the symbol is only used in-file, delete it if unused, or list it in the knip config with a reason if Q8's tests will need it.
**AC:**
- Given the config, when `npm run knip` runs, then it exits 0.
- Given the cleanup, then lint, build and the golden diff pass, and the app still creates sessions (e2e or a code read confirms `useStartSession` still works).

## Q3: Audit triage

**Scope:** run `npm audit`; apply only non-breaking fixes (`npm audit fix`, no `--force`); document the rest in `docs/stories/quality/baseline.md` (package, severity, why it is dev-only or accepted). Do not move ESLint to 10 (CLAUDE.md).
**AC:**
- Given the result, then every remaining finding has a one-line note, and `npm run lint` and `npm run build` still pass.
- Given `package.json`, then no major version changed.

## Q4: Complexity and size warnings

**Scope:** add `complexity` and `max-lines-per-function` (and `max-lines` per file) to `eslint.config.js` for `src/`, thresholds set just above today's worst case so lint stays at 0 warnings; note in the config comment that the numbers are meant to be lowered as Q12-Q16 land.
**AC:**
- Given the thresholds, when lint runs, then 0 warnings.
- Given a function over the threshold (temporary check, not committed), then lint warns.

## Q5: Accessibility lint

**Scope:** add `eslint-plugin-jsx-a11y` (recommended). Fix easy findings; for findings that need Q18's grid/toolbar work, add an inline `eslint-disable-next-line` with a reason and list them in the Progress log for Q18.
**AC:**
- Given the plugin, when lint runs, then 0 errors and 0 warnings, and every disable has a reason.

## Q6: Vitest + port `validate-fixtures`

**Scope:** add `vitest`; `npm test` script; port `scripts/validate-fixtures.mjs` to `src/validateBoard.test.js` keeping each passing/failing case. Keep the old script until the port passes and covers the same cases, then delete it and update CLAUDE.md's mention.
**AC:**
- Given the port, when `npm test` runs, then every former fixture case is a named test and passes.
- Given a deliberately broken rule (temporary), then the matching test fails.

## Q7: Port `draft-roundtrip` and author golden

**Scope:** port `scripts/draft-roundtrip.mjs` to `src/boardDrafts.test.js`; turn the author golden diff into a `boardSql.test.js` snapshot (reuse `scripts/author-golden.expected.txt` content as the expected value). Remove the old scripts and update CLAUDE.md commands.
**AC:**
- Given the ports, when `npm test` runs, then the roundtrip cases and the SQL snapshot pass with output identical to the old golden file.
- Given a changed SQL output (temporary), then the snapshot test fails.

## Q8: Tests for `boardRender.js`

**Scope:** tests for `analyzeBoard`, `getCellInfo` (including `rtl: true`), `displayArrow`, `turnDirection` (down-then-left), two-clue cells with `slot` ordering, `expectedLetter`, `isSolved`, `MAX_SIZE`. Use small inline boards plus one real board shape from an `add_board_*.sql`.
**AC:**
- Given each exported function, then there is at least one passing, one failing/edge case.
- Given the RTL rule, then a test asserts logical `left` displays mirrored and stored coordinates are unchanged.

## Q9: Coverage reporting and floor

**Scope:** `@vitest/coverage-v8`; `npm run test:coverage`; set a threshold of the coverage actually reached (rounded down) for `validateBoard.js`, `boardRender.js`, `boardDrafts.js`, `boardSql.js`; record numbers in the baseline doc.
**AC:**
- Given the threshold, when coverage runs, then it passes; given a lowered coverage (temporary), then it fails.

## Q10: Typecheck setup and shared typedefs

**Scope:** `typescript` dev dep, `jsconfig.json` (`checkJs: false`, `noEmit`), `npm run typecheck`, `src/types.js` with JSDoc typedefs for `Board`, `Cell`, `Placement`, `Draft`, `Snapshot`, taken from the spec and the real code, not guessed.
**AC:**
- Given the setup, when `npm run typecheck` runs, then it exits 0 with no file opted in yet.
- Given the typedefs, then each field matches how `fromRow`/`toRow`/`analyzeBoard` actually use it (cite the lines in the report).

## Q11: `@ts-check` on the pure modules

**Scope:** add `// @ts-check` to `validateBoard.js`, `boardRender.js`, `boardDrafts.js`, `boardSql.js`, `clueBank.js`; fix errors with JSDoc, not casts to `any`. Real bugs found are reported in the Progress log, fixed only if trivially safe, otherwise left as a new todo.
**AC:**
- Given the five files, when `npm run typecheck` runs, then 0 errors; and `npm test` and the golden checks still pass.

## Q12: Extract `Arrow` from `SessionPage`

**Scope:** move the `Arrow` component and `BORDER_POINT` into `src/components/Arrow.jsx` unchanged. No visual change.
**AC:**
- Given the extraction, then `SessionPage.jsx` imports it and shrinks by the moved lines; lint, build, tests and e2e pass.
- **Needs user:** one open session on a board with a bent arrow and a two-clue cell looks identical (360px and 1200px).

## Q13: Extract grid and cell rendering

**Scope:** move the grid and per-cell rendering (RTL container, clue halves, letter/pencil/check styling) into `src/components/Grid.jsx` (and a `Cell` if natural). Props in, no Supabase calls inside.
**AC:**
- Given the extraction, then `SessionPage.jsx` no longer contains cell markup; lint, build, tests, e2e pass.
- **Needs user:** typing, pencil letters, check tint and the solved overlay still work.

## Q14: Extract toolbar

**Scope:** move the pencil toggle, בדיקה/חשיפה menus and related handlers into `src/components/SolverToolbar.jsx`.
**AC:**
- Given the extraction, then Alt+P still toggles pencil, check/reveal act on the cursor cell and active word; lint, build, tests, e2e pass.
- **Needs user:** check and reveal verified in a live session.

## Q15: Extract realtime/session hook

**Scope:** move the session load, `postgres_changes` subscription, and `set_cell`/`set_pencil_cell`/`set_checked_cells`/`mark_completed` calls into `src/useSessionState.js`. `SessionPage.jsx` becomes composition only.
**AC:**
- Given the extraction, then `SessionPage.jsx` is under 200 lines, and lint, build, tests, e2e pass.
- **Needs user:** two browsers/profiles on the same session see each other's letters within ~2s; presence chips still appear.

## Q16: Split `BoardEditor.jsx`

**Scope:** separate grid editing, clue form and validation list into components within `src/pages/author/`, keeping the controlled `{ value, onChange, readOnly, children }` interface.
**AC:**
- Given the split, then no file in `src/pages/author/` exceeds the Q4 cap, the author golden/tests and e2e pass, and `readOnly` still disables every editing control.

## Q17: Shared Supabase error handling

**Scope:** grep every `supabase` call for ignored `error` or unhandled rejections; add one helper (extend `insertErrorMessage`'s pattern) and use it; list calls deliberately left as is.
**AC:**
- Given the grep, then the report lists every call and its handling; given a failing call (stubbed in e2e), then the user sees a message, not a silent failure.

## Q18: Fix a11y findings in the grid and toolbar

**Scope:** work through the disables left by Q5 and add labels/roles/keyboard operation to the grid and toolbar, without changing how Hebrew RTL typing works.
**AC:**
- Given the grid and toolbar, then lint a11y disables from Q5 are gone or re-justified, and **Needs user:** keyboard-only play still works in Hebrew.

## Q19: Base schema migration `0000`

**Scope:** write `supabase/migrations/0000_base_schema.sql` for `boards` and `solver_sessions` (from the MVP guide Step 2 plus `add_session_sharing.sql`, `add_pencil_cells.sql`, `add_check_marks.sql`), idempotent, header comment in the `0003` style. Do not run it.
**AC:**
- Given the file, then it is safe to run twice by reading; **Needs user:** compare with the live schema in the Supabase editor (`information_schema.columns`) and report differences.

## Q20: Trim `CLAUDE.md` status paragraph

**Scope:** split the dense "Current implementation status" and "Data flow" text into short sections; move detail into `docs/`. Keep every fact (nothing deleted without a new home).
**AC:**
- Given the edit, then a checklist of every command and rule in the old text is shown mapped to its new location.

## Q21: `npm run quality` script

**Scope:** one script running lint, `format:check`, `typecheck`, `test:coverage`, `knip`, build in order, stopping on first failure.
**AC:**
- Given a clean tree, when `npm run quality` runs, then exit 0; given a lint error (temporary), then it exits non-zero at the lint step.

## Q22: GitHub Actions CI

**Scope:** `.github/workflows/ci.yml` on push and PR: Node setup, `npm ci`, `npm run quality`, Playwright chromium install, `npm run test:e2e`. No secrets (e2e stubs Supabase; the dummy env is in the Playwright config).
**AC:**
- Given the workflow, then it validates (`actionlint` or a read-through) and **Needs user:** first run on GitHub is green (the user pushes and reports).

## Q23: Weekly audit job and metrics log

**Scope:** a scheduled workflow for `npm audit` and `npm outdated`; a script `scripts/quality-metrics.mjs` appending date, lint warnings, coverage, largest file lines, bundle size to `docs/stories/quality/log.csv`.
**AC:**
- Given the script, when run, then one new CSV row is appended with all columns filled.
- 2026-10-31 Q8 done. `src/boardRender.test.js` (32 tests) covers every export, incl. `layoutClues`, RTL mirroring with unchanged stored coords, bent/vertical turns, two-clue cells and crossings. The fixture is an inline 3x3 modelled on `add_board_3_two_clue_cell.sql` (that file's own comment diagram disagrees with its JSON, so not copied verbatim). Removed the `@public` tags on `direction`/`displayArrow` (tests import them; `npm run knip` still exits 0). Hash: see `git log` for "Add boardRender tests".
- 2026-10-31 Q9 done. `npm run test:coverage`, floors 93/85/100/93 (statements/branches/functions/lines) in `vite.config.js`, numbers in `docs/stories/quality/baseline.md`. Pinned `@vitest/coverage-v8@^3` to match vitest 3. Q8's hash is 568ac86. `validateBoard.js` branches (67%) is the obvious place to add tests.
- 2026-10-31 Q10 done. `npm run typecheck` = `tsc -p jsconfig.json` (`checkJs: false`, `strict`, include `src`); typescript@^5. `src/types.js` has typedefs `Cell`, `Pos`, `Snapshot`, `Placement`, `StoredPlacement`, `Board`, `Draft`; it is a knip `entry` until Q11 imports it (then drop it from `knip.json`). Sources: `fromRow` boardDrafts.js:15-36 (id,title,rows,cols,cells,placements; snapshot {clue,answer}, clueId), `toRow` :39-51 (StoredPlacement), `analyzeBoard` boardRender.js:49-73 (placement.clueCellPos/path), `getCellInfo` :98 (cells[r][c].role), `expectedLetter` :141 (snapshot.answer); `id` p1..pN and snapshot `length` from migration 0008 lines 52-56. `status`/`listed` on Board come from the `boards` row, not from boardDrafts.
- 2026-10-31 Q11 done. `// @ts-check` on validateBoard/boardRender/boardDrafts/boardSql/clueBank, `npm run typecheck` = 0 errors under `strict`. Typedefs added to `src/types.js` (`Direction`, `Analysis`, `ClueInfo`, `CellInfo`, `Issue`); `types.js` is no longer a knip entry (JSDoc `import()` references keep it used). Database rows (`row` in `fromRow`/`forkRow`, validateBoard's `board`) are typed `any` on purpose since they come from untrusted JSON. `checkClueInput` in `clueBankRules.js` got a `@returns` so `clueBank.js` narrows. Two trivially safe edits: `ok.error !== undefined` and `data?.[0]` in `clueBank.js` (no behaviour change). No real bugs found.
- 2026-10-31 Q12 code done, awaiting the user's visual check. `Arrow` had already been extracted to `src/Arrow.jsx` (restyle S3), so the story reduced to `git mv` to `src/components/Arrow.jsx` plus two import updates (SessionPage, BoardEditor); file content is unchanged, `SessionPage.jsx` did not shrink. Lint, build, typecheck, knip, 76 unit tests and 29 e2e pass. Needs user: open a session on a board with a bent arrow and a two-clue cell (e.g. board-3) at 360px and 1200px and confirm it looks the same as before. Q13 depends on Q12 but only on the code, so it may proceed once this is accepted.
- 2026-11-01 Q16 done. `BoardEditor.jsx` 767 -> 341 lines; new in `src/pages/author/`: `EditorGrid.jsx` (cells, clue halves, drag state, 306), `ClueForm.jsx` (form + bank picker, 159), `SizeInput.jsx`, `ValidationList.jsx`, `editorStyles.js` (shared constants). Interface `{ value, onChange, readOnly, bank, onCommitClue, requireClueId, children }` unchanged; `readOnly` still disables all controls (e2e passes). Selection, bank-commit state and `pickQuery` stay in `BoardEditor`. The Q18 a11y disables: grid cells now go through `CellBox` with spread props, so those three disables are gone (jsx-a11y can't see the handlers, still mouse-only; `grep -rn "Q18 revisits" src` finds the comment); the clue-half `interactive-supports-focus` disable moved to `EditorGrid.jsx`. Lint caps in `eslint.config.js` are unchanged, and the remaining worst offender is `validateBoard.js`. Not verified: visual check of `/author/:id` in a browser (e2e only).
- 2026-11-01 Q17 done. New `src/supabaseErrors.js`: `insertErrorMessage` (moved from `boardActions.js`) and `watchWrite(name, request, onError, onOk)` (logs, handles both returned errors and rejections). Solver writes `set_cell`/`set_pencil_cell`/`set_checked_cells` now show a Hebrew `role="alert"` line ("לא הצלחנו לשמור...") until the next successful write; before they only hit `console.error`. `mark_completed` goes through `watchWrite` without UI (idempotent; the overlay derives `solved` locally). Added `.catch` to the load promises in SessionPage, BoardLandingPage, HomePage, DraftEditorPage Loader and MyBoardsPage so a rejection shows the error screen, not an endless "Loading…". Already handled, left as is: `clueBank.js` (callers in MyCluesPage, DraftEditor `commitClue`, `forkBoard` read `error`), `sessions.js createSession` (`failed` flag), DraftEditor save/overwrite/publish/refresh, MyBoardsPage create/delete, AuthProvider (supabase.auth calls, no data errors surfaced). Presence channels (`usePlayers`) are best-effort by design. New `e2e/solver-errors.spec.js` (stubs a failing and a passing `set_cell`). Not verified: a real offline session in a browser.
- 2026-11-01 Q19 code done, awaiting the user's schema comparison. `supabase/migrations/0000_base_schema.sql` creates `boards` (MVP columns only; 0002 adds the rest) and `solver_sessions` (with the sharing, pencil and check columns), the open-read/empty-insert policies, the realtime publication (guarded) and the final `set_cell`/`set_pencil_cell`/`set_checked_cells`/`mark_completed`. The boards read policy is skipped when `boards_read_public` exists. Not run anywhere. Needs user: in the Supabase editor run `select table_name, column_name, data_type, column_default, is_nullable from information_schema.columns where table_schema='public' and table_name in ('boards','solver_sessions') order by table_name, ordinal_position;` and compare with the file (expect the live `boards` to also have the 0002 columns; `board_id` nullability and defaults are the likeliest differences), then report differences. Only the JSON-free docs changed besides the new SQL; `CLAUDE.md` now says `0000`-`0009`.
- 2026-11-01 Q20 done. The former status paragraph and Data flow bullets now live verbatim (split into sections, one wording fix: `insertErrorMessage` is in `src/supabaseErrors.js`) in `docs/architecture/implementation-notes.md`; `CLAUDE.md` keeps short summaries of each plus a pointer (23.2 KB -> 16.2 KB). Commands, Database changes, RTL rendering and Validation sections are untouched.
- 2026-11-01 Q12 done: the user's visual check passed. Q13 is now unblocked.
- 2026-11-01 Q13 code done, awaiting the user's check. New `src/components/Grid.jsx` (`Grid`, props only, no Supabase; the per-cell markup is inline in it, no separate `Cell`) holds the `.sv-grid` div with block/clue/answer cells, `Arrow`s and the two Q18 a11y disables (moved verbatim). The hidden input stays in `SessionPage.jsx` (it is a sibling in `.sv-frame`, not part of the grid). `SessionPage.jsx` 647 -> 578 lines; it has no `sv-cell` markup left. Lint, build, typecheck, knip, format:check, 76 unit tests and 31 e2e pass. Needs user: in a live session confirm typing, pencil letters, the Check tint and the solved overlay look and work as before. Q14 depends on Q13 only in code, so it may proceed once this is accepted.
- 2026-11-01 Q21 done. `npm run quality` chains lint, format:check, typecheck, test:coverage, knip, build with `&&`. It does not run e2e (Q22 adds that in CI). Verified exit 0 on a clean tree and exit 1 at the lint step with a temporary unused-variable file (removed).
- 2026-11-01 Q22 workflow written, awaiting the first GitHub run. `.github/workflows/ci.yml` runs on push and PR: checkout, Node 22 with npm cache, `npm ci`, `npm run quality`, `npx playwright install --with-deps chromium`, `npm run test:e2e`. No secrets. `actionlint` is not installed here, so it was only read through and Prettier-checked. Node 22 is a guess (no `engines` or `.nvmrc` in the repo). Needs user: push, open the Actions tab and report whether the run is green; Q23 depends on this.
- 2026-11-01 Q13 done: the user checked typing, pencil, check tint and solved overlay in a live session; all passed. Q14 is unblocked.
- 2026-11-01 Q14 code done, awaiting the user's check. New `src/components/SolverToolbar.jsx` (props only, no Supabase) renders the `.sv-toolbar` with the pencil toggle and Check/Reveal menus and owns the `menu` state; `top` (player roster) and `children` (SessionMenu) are slots. `checkScope`/`revealScope` stay in `SessionPage.jsx` (they use `filled`/`checked`/timers; Q15 moves them) and no longer call `setMenu`: the toolbar closes its own menu after `onCheck`/`onReveal`. Alt+P stays a window listener in the page. `SessionPage.jsx` 578 -> 506 lines. Quality (lint, format, typecheck, coverage, knip, build) and 31 e2e pass. Needs user: Alt+P toggles pencil; Check cell/word and Reveal cell/word (with confirm and cancel) act on the cursor cell and active word; buttons disable once solved.
- 2026-11-01 Q14 done: the user checked Alt+P, Check and Reveal (with confirm) in a live session; all as expected. Q15 is unblocked.
- 2026-11-01 Q15 code done, awaiting the user's two-browser check. New `src/useSessionState.js` (load, `postgres_changes` subscription, mark_completed stamp, and every solver write: `writeCell`, `checkKeys`, `revealKeys`, the wrong-mark fade timer, `syncError`; a `sync(name, args)` helper wraps `watchWrite`) and `src/useSolverCursor.js` (cursor, selection, keyboard/typing, the hidden input via `inputProps`; no Supabase). The second hook is beyond the story text but needed to reach the AC: `SessionPage.jsx` 506 -> 189 lines, composition only (the Alt+P window listener and body class stay there). One lint fix: the `clearWrong` ref is now updated in an effect, not during render. Quality and 31 e2e pass. Needs user: two browsers/profiles on one session URL see each other's letters within ~2s, pencil and check marks sync, presence chips appear, solving stamps once.
- 2026-11-01 Q15 follow-up (user request, behaviour change outside the refactor): the green "right" flash from Check is now broadcast over the session channel (`broadcast` event `flash`, not stored, no SQL) so other players see it as well as the red marks; the save-failed line is styled as a warning (`.sv-warning`, ⚠, tomato border). Retest in the two-browser check: A's Check shows green in B, and the offline warning looks like a warning.
- 2026-11-01 Q15 done: the user's two-browser check passed (sync, pencil, check marks incl. the shared green flash, presence, offline warning). Q18 is unblocked (depends on Q5, Q15); it ends with a keyboard-only Hebrew play check.
- 2026-11-01 Q18 code done, awaiting the user's keyboard check. Clue halves in `Grid.jsx` are now `role="button"` with `tabIndex=0`, Enter/Space select the word (which focuses the hidden input) and `aria-current` marks the active one; their disable is gone, with a `:focus-visible` outline in `solver.css`. Answer cells keep one re-justified disable (pointer shortcut; keyboard users go through the clue buttons, then arrows/Tab in the input). Escape in the hidden input blurs it, because Tab is taken for word-jumping and would otherwise trap keyboard users. The Check/Reveal popover is `role="group"` with an aria-label instead of a `role="menu"` with no menuitems. Typing, normalisation and RTL arrow mapping are untouched. The `EditorGrid.jsx` author-side disables are out of scope (editor, not the solver). Quality and 31 e2e pass. Needs user: keyboard-only play, see below.
- 2026-11-01 Q18 done: the user's keyboard-only Hebrew play check passed. Remaining: Q19 (schema comparison) and Q22 (first green GitHub run) need the user; Q23 waits on Q22.
- 2026-11-01 Q22 first CI run failed at `npm ci`: the Windows-generated lock lacked top-level `@emnapi/core`/`@emnapi/runtime` (peer deps of knip's optional `@oxc-resolver/binding-wasm32-wasi`, which Linux installs). Fixed by adding both as devDependencies (listed in `knip.json` `ignoreDependencies`, with this as the reason) so the lock carries them. A plain `npm install --package-lock-only` does not fix it. Local `npm ci --dry-run` and `npm run quality` pass; still needs the user to push and report the next run.
- 2026-11-01 Q22 done: the user confirmed the GitHub run is green after fa0a815. Q23 is unblocked.
- 2026-11-01 Q23 done. `node scripts/quality-metrics.mjs` runs eslint (JSON), vitest coverage (json-summary, written to a temp dir) and a vite build, then appends `date,lint_warnings,coverage_statements_pct,largest_file,largest_file_lines,bundle_bytes` to `docs/stories/quality/log.csv` (first row committed as the seed: 0 warnings, 95.1%, DraftEditorPage.jsx 471 lines, 489071 bytes). `.github/workflows/weekly-audit.yml` runs Mondays 06:00 UTC and on manual dispatch: `npm audit` and `npm outdated` go to the job summary and never fail the job, then the script runs and the CSV is committed to main by `github-actions[bot]` (`contents: write`). Not verified: the workflow itself has only been read through; trigger it once from the Actions tab ("Run workflow") to confirm the push works (it fails if main is branch-protected). All stories are now done except Q19 (needs the user's schema comparison).
- 2026-11-01 Q19 done. The user ran the `information_schema.columns` query and I compared all 20 live columns with `0000` + `0002`: names, types and nullability match for both tables, and `solver_sessions` matches exactly (defaults included). The only two differences are on `boards` and are intended: live `status` defaults to `'draft'` and `id` to `'b-' || substr(...)`, because `0002` (lines 36-38) runs `alter column ... set default` after `0000` created them with `'published'` and no default; `0002` also adds `owner_id`, `created_at`, `updated_at`, `published_at`, `listed`. No change to `0000` needed. Constraints, policies, indexes and function bodies were not compared (the query covers columns only). All quality stories Q1-Q23 are now done.
- 2026-12-04 Q23 follow-up: `log.csv` gained `js_bytes,css_bytes,font_bytes` after `bundle_bytes` (still the total of `dist/assets`). The 11-30 jump from 489 KB to 1,033 KB was mostly self-hosted fonts (472 KB; JS +49 KB, CSS +23 KB). Older rows were backfilled from rebuilds with matching totals; the first row (489071) was not rebuilt and its new fields are empty.
