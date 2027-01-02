# 0079: App code is type-checked from JSDoc, without TypeScript sources

> **Status:** accepted. Written 2027-01-02.

## Context

Wrong shapes and missing values showed up only at run time. Converting to TypeScript would rename every file and change the build.

## Decision

- `jsconfig.json` has `checkJs` and `strict`; types are JSDoc. `npm run typecheck`, part of `npm run quality`, checks every app file under `src/`.
- Tests, harnesses, fakes and fixtures are excluded, by the file name patterns in `jsconfig.json`. `e2e/` and `scripts/` are not checked.
- The database types (`src/dbTypes.js`) are written by hand from `supabase/migrations/`.

## Consequences

- A new app file is checked without a marker. A new support file needs a name one of the patterns matches, or it is checked too.
- An excluded file that app code imports is checked anyway.
- A migration that changes a table or an RPC the app uses has to change `src/dbTypes.js`; nothing compares the two.
