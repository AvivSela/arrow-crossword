# Quality baseline (2026-10-31)

| Metric | Value |
|---|---|
| Source size | 3143 lines in `src/` (js/jsx) |
| Largest files | `SessionPage.jsx` 499, `author/BoardEditor.jsx` 472, `author/DraftEditorPage.jsx` 356, `author/MyBoardsPage.jsx` 172, `validateBoard.js` 169, `boardRender.js` 156 |
| Duplication (jscpd, `src`) | 2 clones, 13 lines, 0.35% |
| knip unused files | 5, all standalone Node scripts (need knip entry config): `rls-smoke.mjs`, `scripts/author-golden.mjs`, `scripts/clue-bank-checks.mjs`, `test-connection.mjs`, `validate-board.mjs` |
| knip unused exports | 4: `direction`, `ARROWS`, `displayArrow` (`boardRender.js`), `createSession` (`sessions.js`) |
| `npm audit` | 9 vulnerabilities (8 moderate, 1 high), via `minimatch` in the ESLint toolchain (`@eslint/eslintrc`, `eslint-plugin-react`) |
| `npm outdated` (beyond wanted) | eslint/@eslint/js 10, react/react-dom 19, vite 8, @vitejs/plugin-react 6 |
| Build | main JS 435.23 kB (127.85 kB gzip); `AuthorRoutes` lazy chunk 40.18 kB (13.44 kB gzip); CSS 9.34 kB |
| Tests | no unit tests; ad-hoc scripts + Playwright e2e |

## Reading the numbers
- Duplication is negligible, so Phase 4 step 2 (dedupe) can be dropped or shrunk.
- knip's unused files are false positives until its config lists the scripts as entries. The unused exports need a look: `direction` and `displayArrow` are used inside `boardRender.js` itself, so the likely fix is un-exporting them (check the planned unit tests first, which may want them exported).
- The audit findings are dev-only (lint toolchain), none ship in the bundle.
- The main bundle is 435 kB, mostly React and supabase-js; the author chunk is already split off.

## Audit triage (2026-12-05)

`npm audit` reports 0 vulnerabilities. It had reached 10 (3 critical, 1 high, 6 moderate), all dev dependencies. Moving to vite 8, @vitejs/plugin-react 6, vitest 5 and @vitest/coverage-v8 5, then running `npm audit fix` (for `cross-spawn`), cleared them. This replaces the 2026-10-31 (Q3) triage.

When accepting a dev-server finding in future: the dev server is not limited to localhost (`vite.config.js` sets `server.host: true`).

Side effects of the upgrade:
- `build.target` is not set, so the production build follows Vite 8's default browser target, which is newer than Vite 5's. Older browsers were not tested.
- Vitest 5 counted coverage differently on the same source and tests (statements 98.93, branches 95.63, under the floor). Tests were added; the eight covered modules are now at 100 / 100 / 100 / 100. Floors are unchanged.

## Coverage floor (2026-10-31, Q9)

`npm run test:coverage` (vitest + v8) over `validateBoard.js`, `boardRender.js`, `boardDrafts.js`, `boardSql.js`. Reached: statements 93.98, branches 85.52, functions 100, lines 93.98 (`validateBoard.js` 85.3 / 67.2 branches is the weak file; the others are 100 statements). Thresholds in `vite.config.js` are the reached numbers rounded down: 93 / 85 / 100 / 93. Raise them when coverage rises; never lower them to make a build pass.
