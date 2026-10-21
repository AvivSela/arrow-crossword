# Running the tests

There is no single test runner. The repo has four kinds of checks; each is triggered on its own. All Node commands run from the repo root.

| Kind | Needs network / Supabase? | Where |
|---|---|---|
| End-to-end (Playwright) | No (everything is stubbed) | `e2e/` |
| Pure-logic scripts | No | `scripts/` |
| Live Supabase checks | Yes (env vars) | `test-connection.mjs`, `rls-smoke.mjs`, `validate-board.mjs --board` |
| SQL policy checks | Yes (paste into SQL editor) | `supabase/tests/rls-check.sql` |

## 1. End-to-end tests (Playwright)

Cover the `/author` auth flow (sign-in guard, boards list, New board, Delete, Sign out) with a fake session and stubbed Supabase responses. No Google, real user or network is involved, and the app never sees your `.env`.

One-time setup on a new machine:

```
npm install
npx playwright install chromium
```

Run:

| Goal | Command |
|---|---|
| All e2e tests | `npm run test:e2e` |
| One spec file | `npx playwright test e2e/author-auth.spec.js` |
| Tests matching a name | `npx playwright test -g "quota"` |
| Watch in a browser window | `npx playwright test --headed` |
| Interactive UI mode | `npx playwright test --ui` |
| Open the HTML report | `npx playwright show-report` |

The suite starts its own dev server on port 5199 (`--strictPort`, so free that port if it fails to start) and stops it afterwards; you don't need `npm run dev`. Failures leave traces and screenshots in `test-results/` (gitignored).

Helpers live in `e2e/helpers/auth.js`: `fakeSignIn(page)` writes the fake session, `stubSupabase(page, handlers)` answers the `boards` REST calls and aborts any other Supabase request, so an unstubbed call fails loudly.

Limits: these check UI behaviour and request shape only, not RLS. Use the SQL and live checks below for that.

## 2. Pure-logic scripts (offline)

No framework: each prints results and exits non-zero on failure.

| Command | What it guards |
|---|---|
| `node scripts/validate-fixtures.mjs` | One passing and one failing case per `validateBoard` rule |
| `node scripts/draft-roundtrip.mjs` | `toRow`/`fromRow`/`forkRow` in `boardDrafts.js` are lossless |
| `node scripts/author-golden.mjs \| diff --strip-trailing-cr - scripts/author-golden.expected.txt` | `boardSql.js` and `validateBoard.js` output unchanged; **prints nothing when OK** (run in Git Bash; PowerShell has no `diff`; `--strip-trailing-cr` because the expected file is checked out with CRLF on Windows) |
| `node validate-board.mjs <file.sql\|file.json>...` | A board script against the validation rules before you paste it into Supabase (`--legacy` drops the Hebrew answer check for `board-1`) |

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
| `node test-connection.mjs` | Connection works; fetches `board-1` (fails if that board is unpublished or removed, even when the connection is fine) |
| `node rls-smoke.mjs` | Anon-key `boards` RLS: only published rows readable, writes rejected, sessions and `set_cell` still work, `publish_board` rejected (`SKIP` until deployed). Prints `PASS`/`FAIL` per check; leaves one session row behind |
| `node validate-board.mjs --board <id>` | Validates a published board fetched from Supabase |

## 4. SQL policy checks

`supabase/tests/rls-check.sql` exercises the `boards` policies as author A, author B, an anonymous JWT and `anon` inside one transaction that ends in `rollback`, so it leaves nothing behind. Paste it into the Supabase SQL editor and run it after `0002_boards_authoring.sql`, after any policy change, and (for the last block) after `0003_publish_board.sql`.

## Run everything that works offline

Git Bash, from the repo root; stops at the first failure:

```
node scripts/validate-fixtures.mjs \
  && node scripts/draft-roundtrip.mjs \
  && node scripts/author-golden.mjs | diff --strip-trailing-cr - scripts/author-golden.expected.txt \
  && npm run test:e2e
```

## Run everything (offline plus live)

Export the env vars (section 3), then:

```
node scripts/validate-fixtures.mjs \
  && node scripts/draft-roundtrip.mjs \
  && node scripts/author-golden.mjs | diff --strip-trailing-cr - scripts/author-golden.expected.txt \
  && npm run test:e2e \
  && node test-connection.mjs \
  && node rls-smoke.mjs
```

Then run `supabase/tests/rls-check.sql` by hand in the SQL editor; it can't be scripted from here.

## Notes

- Realtime and player-roster features need two separate browsers or profiles on the same session URL (tabs of one browser share `localStorage`). They are manual checks; there is no automated test for them.
- Nothing runs automatically on commit or push yet.
