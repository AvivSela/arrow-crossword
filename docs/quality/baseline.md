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

## Audit triage (2026-10-31, Q3)

`npm audit fix` (no `--force`) changed nothing in `package.json`; every remaining fix is a major bump or unavailable. 10 findings remain (9 moderate, 1 high), none reach the shipped bundle: all are dev-time tooling.

| Package | Severity | Note |
|---|---|---|
| `vite` (direct) | high | Path traversal in optimized-deps `.map` handling (plus a `launch-editor` NTLM issue). Dev server only; the fix is vite 6+ (a major). Accepted: the dev server is bound to localhost and `dist/` has no such path. Revisit when moving off vite 5. |
| `esbuild` (via vite) | moderate | Dev server accepts cross-origin requests. Dev-only, goes away with the vite major. Accepted. |
| `minimatch` | moderate | DoS via globparts amplification; no fixed release yet. Used by ESLint's file globbing on our own source. Accepted. |
| `@eslint/config-array`, `@eslint/eslintrc`, `eslint-plugin-react` | moderate | Depend on vulnerable `minimatch`. Accepted, same reason. |
| `eslint`, `@eslint-community/eslint-utils`, `eslint-plugin-react-refresh`, `eslint-config-prettier` | moderate | Pulled in transitively by the above. The only offered fix is ESLint 10, which CLAUDE.md rules out until `eslint-plugin-react` supports it. Accepted. |

## Coverage floor (2026-10-31, Q9)

`npm run test:coverage` (vitest + v8) over `validateBoard.js`, `boardRender.js`, `boardDrafts.js`, `boardSql.js`. Reached: statements 93.98, branches 85.52, functions 100, lines 93.98 (`validateBoard.js` 85.3 / 67.2 branches is the weak file; the others are 100 statements). Thresholds in `vite.config.js` are the reached numbers rounded down: 93 / 85 / 100 / 93. Raise them when coverage rises; never lower them to make a build pass.
