# Code-quality plan

Order: measure, add cheap guardrails, add tests, then refactor under test cover, then lock it in with CI.

## Phase 0: Baseline (~1h, no code changes)
- Run `npx knip`, `npx jscpd src`, `npm audit`, `npm outdated`, and note the `npm run build` size.
- List the 5 largest files in `src/`.
- Save the numbers in `docs/stories/quality/baseline.md`.

Done when: the baseline file is committed.

## Phase 1: Cheap guardrails (~0.5d)
1. Formatter: Prettier + `eslint-config-prettier`; one reformat-only commit; `format` / `format:check` scripts.
2. Dead code and deps: fix knip findings; add a `knip` script and config (keep `scripts/*.mjs` entry points).
3. Dependency hygiene: resolve or accept each `npm audit` finding; document the ESLint 9 pin.
4. ESLint `complexity` and `max-lines-per-function` as warnings, thresholds just above today's worst; lower over time.
5. `eslint-plugin-jsx-a11y`; fix or justify each finding (inline disable with reason).

Done when: lint and `format:check` report 0 problems; knip clean or documented.

## Phase 2: Unit tests for pure logic (1-2d)
1. Add Vitest + `@vitest/coverage-v8`, `test` script.
2. Port existing checks first: `validate-fixtures.mjs` -> `validateBoard.test.js`; `draft-roundtrip.mjs` -> `boardDrafts.test.js`; author golden diff -> `boardSql.test.js` snapshot.
3. New tests for `boardRender.js`: `analyzeBoard`, `getCellInfo`, `displayArrow` (RTL), `turnDirection`, two-clue cells, `expectedLetter`, `isSolved`.
4. Delete the old scripts once the tests match them.
5. Coverage floor on these modules (start ~80%), raise later.

Done when: `npm test` passes and coverage is reported.

## Phase 3: Type safety (~1d, then incremental)
1. `jsconfig.json`, `typescript` dev dep, `typecheck` script (`tsc --noEmit`).
2. `// @ts-check` per file, starting with `validateBoard.js`, `boardRender.js`, `boardDrafts.js`, `boardSql.js`, `clueBank.js`.
3. JSDoc typedefs for `Board`, `Placement`, `Draft`, `Snapshot` in `src/types.js`.
4. Extend to hooks and components one file per PR.

Done when: pure modules typecheck cleanly.

## Phase 4: Structural cleanup (2-4d, guarded by Phase 2)
1. Split `SessionPage.jsx`: `Arrow`, grid/cell rendering, toolbar (pencil/check/reveal), realtime/presence hooks. Small commits; run e2e and a two-browser manual check after each.
2. Deduplicate per jscpd (shared editor/solver grid rendering; generate `add_board_*.sql` via `boardSql.js`).
3. Error-handling pass on Supabase calls (ignored `error`, unhandled rejections) via a shared helper.
4. Fix a11y findings: keyboard operation, labels, focus in RTL.

Done when: no file above the length cap, jscpd % down, e2e + manual check pass.

## Phase 5: Schema and docs drift (~0.5d, any time)
1. `supabase/migrations/0000_base_schema.sql` with `boards` / `solver_sessions` DDL plus the loose `add_*.sql` session scripts; verify against the live schema.
2. Trim the `CLAUDE.md` status paragraph; move detail to `docs/`.
3. Add "keep docs in sync" to the PR checklist.

Done when: a fresh Supabase project can be built from the repo alone.

## Phase 6: CI and trends (~0.5d)
1. `npm run quality`: lint, `format:check`, `typecheck`, `test --coverage`, knip, build.
2. GitHub Actions on push/PR: `quality` + Playwright e2e (stubbed Supabase, no secrets). Weekly job for `npm audit` / `npm outdated`.
3. Script appending metrics (lint warnings, coverage, jscpd %, largest file, bundle size) to `docs/stories/quality/log.csv`.
4. `rls-smoke.mjs` stays manual (or runs only against a throwaway project).

Done when: a PR with lint/type/test failures is blocked.

## Risks
- Phase 4 is where regressions happen; realtime, presence and RTL arrows are not covered by unit tests, so keep the two-browser check.
- Commit or stash uncommitted work before Phase 1 so the reformat commit stays clean.
