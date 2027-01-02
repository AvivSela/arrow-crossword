# Running the tests
> **Status:** current how-to.

There is no single test runner. The repo has four kinds of checks; each is triggered on its own. All Node commands run from the repo root.

| Kind | Needs network / Supabase? | Where |
|---|---|---|
| End-to-end (Playwright) | No (everything is stubbed) | `e2e/` |
| Unit tests and offline checks | No | `src/**/*.test.js`, `scripts/` |
| Live Supabase checks | Yes (env vars) | `scripts/test-connection.mjs`, `scripts/rls-smoke.mjs`, `scripts/validate-board.mjs --board` |
| SQL policy checks | Yes (paste into SQL editor) | `supabase/tests/rls-check.sql` |

## 1. End-to-end tests (Playwright)

Cover the public pages, the solver, the personal area (sections, likes, boards list, clue bank) and the board editor (auth guard included) with stubbed Supabase responses; the author specs use a fake session. `author-pages.spec.js` and `author-editor.spec.js` check each author page in Hebrew and English, including axe and a 320px width check (`e2e/helpers/a11y.js`; set the language with its `setLang`, as specs that select English text do). No Google, real user or network is involved, and the app never sees your `.env`.

One-time setup on a new machine:

```
npm install
npx playwright install chromium
```

Run:

| Goal | Command |
|---|---|
| All e2e tests (CI, or by hand; refused in Claude Code sessions) | `npm run test:e2e` |
| One spec file | `npx playwright test e2e/me-boards.spec.js` |
| Tests matching a name | `npx playwright test -g "quota"` |
| Watch in a browser window | `npx playwright test --headed` |
| Interactive UI mode | `npx playwright test --ui` |
| Open the HTML report | `npx playwright test --reporter=html` then `npx playwright show-report` |

The suite starts its own dev server on port 5199 (`--strictPort`, so free that port if it fails to start) and stops it afterwards; you don't need `npm run dev`. To run the suite in two folders at once, give one of them another port: `E2E_PORT=5200 npm run test:e2e`. Failures leave traces and screenshots in `test-results/` (gitignored; open a trace with `npx playwright show-trace <trace.zip>`). When an e2e shard fails in CI, its `test-results/` is uploaded to the run as `test-results-<shard>`.

Helpers live in `e2e/helpers/auth.js`: `fakeSignIn(page)` writes the fake session, `stubSupabase(page, handlers)` answers the `boards` REST calls and aborts any other Supabase request, so an unstubbed call fails loudly. It and the solver stubs also mock the realtime WebSocket (it opens and never answers) unless `stubRealtime` takes over. In `e2e/helpers/solver.js`, `stubSessionServer(page, options)` keeps one session row, applies the solver RPCs as the SQL does (ignores and `revision` included), serves `get_session` and broadcasts through `stubRealtime`. It returns controls: `fail(rpc, { status, code, times, applied })` (`applied: true` = response lost), `hold(rpc)` and release, `friend(change)`, and `drop()` to force a realtime rejoin. `solver-save-retry.spec.js` and `session-server.spec.js` use it.

Limits: these check UI behaviour and request shape only, not RLS. Use the SQL and live checks below for that.

## 2. Unit tests and offline checks

| Command | What it guards |
|---|---|
| `npm test` | Vitest (`src/**/*.test.js`): validation rules (a passing and a failing case per rule), the draft row mapping (`toRow`/`fromRow`/`forkRow`), `boardSql.js` output against `src/__fixtures__/author-golden.expected.txt`, rendering, the other pure modules and the session, likes, players and pinch-zoom hooks (jsdom; `src/realtimeHarness.js` fakes Realtime). Pilot: component tests (`*.test.jsx`, jsdom and Testing Library) for the screen states of `/admin`; no layout, so layout, keyboard and request headers stay end-to-end |
| `npm run test:coverage` | The same with coverage floors (`vite.config.js`) on the pure modules and those four hooks. Raise the floors when coverage rises; never lower them to make a build pass |
| `npm run quality` | Lint, format check, typecheck, coverage, knip and build, stopping at the first failure |
| `node scripts/validate-board.mjs <file.sql\|file.json>...` | A board script against the validation rules before you paste it into Supabase (`--legacy` drops the Hebrew answer check for `board-1`) |

Change the golden fixture only for an intended output change.

`npm run typecheck` checks every app file under `src/` from its JSDoc types ([ADR 0079](../adr/0079-jsdoc-type-checking.md)); the board and placement shapes are in `src/types.js`. Tests, harnesses, fakes and fixtures are left out by the `exclude` patterns in `jsconfig.json`, so name a new support file to match one.

## 3. Live Supabase checks

These talk to the real project, so export the env vars first (a `.env` file is not read by plain Node).

Git Bash:

```
export VITE_SUPABASE_URL=...
export VITE_SUPABASE_ANON_KEY=...
```

PowerShell:

```
$env:VITE_SUPABASE_URL = '...'
$env:VITE_SUPABASE_ANON_KEY = '...'
```

| Command | What it checks |
|---|---|
| `node scripts/test-connection.mjs` | Connection works; fetches `board-1` (fails if that board is unpublished or removed, even when the connection is fine) |
| `node scripts/rls-smoke.mjs` | Anon-key RLS: only published boards readable, board writes rejected, sessions can be created, written and read by id but not listed (fails until `0018`) or created prefilled, `publish_board`, `admin_boards`, `admin_moderate` and `set_board_text` rejected (each `SKIP` until deployed). Prints `PASS`/`FAIL` per check; leaves one session row behind |
| `node scripts/validate-board.mjs --board <id>` | Validates a published board fetched from Supabase |
| `node scripts/session-limit-check.mjs` | The rate limits of `0027`, on a **test project only**: reads `TEST_SUPABASE_URL` / `TEST_SUPABASE_ANON_KEY`, fires 1,000 session inserts, tries forged client headers and leaves some rows behind. Needs one published board there, and prints one query to run afterwards |

## 4. SQL policy checks

`supabase/tests/rls-check.sql` exercises the policies as author A, author B, an anonymous JWT and `anon` inside one transaction that ends in `rollback`, so it leaves nothing behind. Paste it into the Supabase SQL editor and run it after any policy change; it needs every migration in `supabase/migrations/` applied. It can't be scripted from here.

`supabase/tests/grants-check.sql` lists what `anon` and `authenticated` are granted and compares it with the expected rows in the file. Run it on a new project and after a migration that changes a grant or adds a table or function.

`supabase/tests/security-definer-check.sql` is select-only and lists database-wide settings: `SECURITY DEFINER` functions without a fixed `search_path`, tables with row level security off, policies that are a bare `true`, `pg_cron` jobs and owners, and sign-in providers and anonymous users (counts only, no email addresses). Run it on a new project and after a migration that adds a function, table, policy, job or provider.

## Writing tests

- Pick the cheapest level that can prove the behaviour: unit test, SQL check, then end-to-end.
- For a new feature, unit test the rules. Add end-to-end tests only for the main paths and the main failure, and don't repeat there what a unit test already proves.
- Run a layout check in several languages, pages or widths only where the layout can actually differ between them; every combination is another test.
- See a new check fail for the right reason before making it pass. Reproduce a bug in a test before fixing it.
- Cover the unhappy paths: boundary values, and for permissions the owner, another author and `anon`.
- Keep tests deterministic: fixed fixtures, rolled-back SQL, every request stubbed, waits on visible state only.

## Manual checks

- Realtime and player-roster features need two separate browsers or profiles on the same session URL (tabs of one browser share `localStorage`, so they count as one person). `localhost:5173` and the LAN-IP URL are different origins, so they also act as two players.
- On-screen keyboard and pinch zoom can only be checked on real devices.

## CI and dependency audit

- Nothing runs on commit. CI (`.github/workflows/ci.yml`) runs `npm run quality` and `npm run test:e2e` on pull requests, before each deploy (`deploy.yml` calls it), and by hand from the Actions tab ([ADR 0030](../adr/0030-ci-on-pull-requests-only.md)); a pull request that changes only docs or SQL (`supabase/`) skips E2E ([ADR 0042](../adr/0042-sql-only-changes-skip-e2e.md)). Live and SQL checks stay manual. A push to `main` deploys only if CI passes on it.
- CI also scans the full history for secrets with gitleaks ([ADR 0029](../adr/0029-secret-scan-in-ci.md)). A finding means [rotating](secrets.md#rotating) the credential. Record a false positive's fingerprint in `.gitleaksignore`.
- A weekly workflow reports `npm audit` and `npm outdated` and appends numbers to `docs/quality-log.csv` on the `quality-log` branch (`scripts/quality-metrics.mjs`).
- Actions are pinned to commit SHAs and workflows get the least access they need ([ADR 0027](../adr/0027-least-privilege-ci.md)). Dependabot opens weekly update pull requests (`.github/dependabot.yml`).
- Accept an audit finding only with a written reason here. The dev server is not limited to localhost (`vite.config.js` sets `server.host: true`). No findings were open on 2026-12-05.
- `build.target` is not set, so production follows Vite's default browser target.
- Stay on ESLint 9 until `eslint-plugin-react` supports 10. The size and complexity caps in `eslint.config.js` are meant to be lowered over time.
