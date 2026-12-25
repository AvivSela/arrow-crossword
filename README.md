[![Deploy](https://github.com/AvivSela/arrow-crossword/actions/workflows/deploy.yml/badge.svg)](https://github.com/AvivSela/arrow-crossword/actions/workflows/deploy.yml)

# Arrow crossword · תשבץ חצים

A Hebrew arrow crossword for the browser: clues sit in the grid, and friends who open
your link solve the same board with you in real time. The interface is in Hebrew
(right to left) or English; the puzzles are in Hebrew.

<p align="center">
  <img src="docs/images/board-mid-solve.png" width="360"
       alt="A 6×6 Hebrew arrow crossword, partly solved by three players">
</p>

**Stack:** React, Vite, Supabase (Postgres, Realtime, Auth, Storage), Cloudflare Workers.

## Run locally

You need Node 22.22.2 or later (22.x) and your own Supabase project.

1. `npm ci`
2. `cp .env.example .env`, then set the project URL and the publishable key.
3. In the new project, turn off "Automatically expose new tables". In the SQL editor,
   run every file in `supabase/migrations/` in number order, then
   `supabase/boards/add_board_4_6x6.sql` for a sample puzzle.
4. `npm run dev`, then open http://localhost:5173/play.

Solving needs no account. Signing in (to write boards) uses Google and needs
[more setup](docs/guides/database-changes.md#a-new-project).

## Checks

```sh
npm run quality                       # lint, types, unit tests, build
npx playwright install chromium       # once
npx playwright test e2e/landing.spec.js
```

CI runs the full end-to-end suite. See [testing](docs/guides/testing.md).

## Documentation

[docs/](docs/README.md): architecture, data model, guides and decision records.
To report a vulnerability, see [SECURITY.md](.github/SECURITY.md).

## License

All rights reserved. The code is public to read; no license to reuse it is granted.
