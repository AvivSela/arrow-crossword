# CLAUDE.md

An arrow crossword app (Hebrew, right to left): React and Vite on Supabase. Clues sit in cells with an arrow, and each answer runs along a path of adjacent cells.

Details are in `docs/` (index: `docs/README.md`): `architecture.md`, `data-model.md`, `guides/`. Check `docs/adr/` before changing a settled design.

## Commands

- `npm run dev`: dev server on `localhost:5173`
- `npm run build` / `npm run preview`: production build into `dist/` (ignore it) and preview
- `npm run quality`: lint, format check, typecheck, coverage, knip, build. Must pass.
- `npm test`: unit tests (Vitest)
- `npm run test:e2e`: Playwright with Supabase stubbed; needs `npx playwright install chromium` once
- `npm run format`: Prettier; run before committing
- `npm run lint`: must report 0 errors and 0 warnings (stay on ESLint 9)
- `node scripts/validate-board.mjs <file>`: check a board before pasting it into Supabase
- `node scripts/test-connection.mjs`, `node scripts/rls-smoke.mjs`: live checks; export the `VITE_` variables first

Only CI runs the full E2E suite: never run it locally, not even before a PR. `playwright.config.js` refuses it in Claude Code sessions. `npm run quality` does not include E2E.

- Locally, run only the specs for what you changed (`npx playwright test e2e/<file>.spec.js`); after a failure, `--last-failed`.
- After opening the PR, read the full result from CI (`gh pr checks`).

More in `docs/guides/testing.md`; Deploy in `docs/guides/deploy.md`: a push to `main` deploys to Cloudflare Workers after CI and the owner's approval.

## UI verification

After any UI change, before calling it done (Playwright MCP servers `iphone` and `android`, set up in `.mcp.json`):

1. Start the dev server (`npm run dev`, `http://localhost:5173`).
2. Screenshot each affected page with both the `iphone` and `android` tools.
3. Also resize to 360px and 768px wide (`browser_resize`) and screenshot again.
4. Look for horizontal scrolling, clipped or overlapping text, tap targets under 44px and content hidden behind fixed bars.
5. Fix, screenshot again, and show me the results with the screenshot file paths. Save them under `.playwright-mcp/`.

The dev server uses the live Supabase from `.env`: don't start games, like or save anything there without asking.

## Working style

- Do small and medium changes yourself, without subagents. Chains of execute, review and fix agents are for large epics, when asked.
- Review once, just before the PR: `/code-review low` for small diffs, `medium` for data, RLS or session writes.

## Security tasks

Unfixed weaknesses are tracked in the private repo `AvivSela/arrow-crossword-security` (`gh issue list -R AvivSela/arrow-crossword-security`). Never copy their details into this repo's code comments, commits, issues or PRs.

## Environment

Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Vite reads `.env`; plain Node scripts don't.

## Rules

- SQL is run by hand in the Supabase SQL editor. Write it as a file in `supabase/` and ask the user to run it; never assume it has run. SQL that new code depends on runs before the PR is merged (`docs/guides/database-changes.md`).
- `src/supabaseClient.js` is the only Supabase client. `src/clueBank.js`, `src/likes.js` and `src/admin.js` are the only callers of the clue bank, likes and admin RPCs. `src/boardImages.js` is the only caller of Storage.
- Board coordinates are stored logically and mirrored only for display. Never "fix" path data to match the screen.
- Arrows and cell roles are derived from paths, never stored.
- Published boards read only `placement.snapshot`.
- Public board queries filter `status = 'published'` (lists also `listed`): signed-in owners can read their own unpublished rows.
- Never add a user id to `solver_sessions`. Session rows are created only through `src/sessions.js`.
- Nothing validates drafts or SQL writes (only publish checks structure); malformed paths crash rendering.
- UI text is in `src/copy/`, in Hebrew (the source) and English.
- Comment only what the code can't say: a constraint, a gotcha, or why not the obvious way. One or two lines. No restating the code, no change history. Update or delete stale comments. JSDoc types stay.
- Only the publishable Supabase key belongs on this machine. Review a new dependency before adding it (`docs/guides/secrets.md`).

## Documentation

- Never create markdown or doc files in the repo root or `src/`. The one exception is the root `README.md`: keep it to about one screen and link to `docs/` for details.
- Write temporary plans to `.claude/plans/` (gitignored).
- Record design decisions as a short ADR in `docs/adr/NNNN-title.md` (Context, Decision, Consequences; one page at most). Never rewrite a decision: add a new ADR and mark the old one superseded.
- Update `docs/architecture.md` instead of creating new overview docs.
- Do not create summary or "what I did" documents unless asked.
- When a feature is finished, distill the lasting parts of its plan into `docs/architecture.md` or an ADR and delete the plan. Open checks go in `docs/backlog.md`.
- Keep this file short and link to `docs/` for details.
