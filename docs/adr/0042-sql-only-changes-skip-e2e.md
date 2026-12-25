# 0042: SQL-only changes skip E2E

> **Status:** accepted. Superseded in part by [0049](0049-cloudflare-workers-hosting.md) (the image scan). Adds to [0030](0030-ci-on-pull-requests-only.md) (SQL-only changes also skip E2E).

## Context

Actions minutes are limited, and E2E is most of a run. E2E stubs Supabase and the app build does not read `supabase/`, so SQL there cannot change what E2E or the image scan tests.

## Decision

E2E and the image scan are skipped when only `docs/`, `supabase/` or `.md` files changed. The secret scan and `quality` always run.

## Consequences

- CI never runs the SQL itself, before or after this change: it is checked by hand in the Supabase SQL editor.
- A unit test reads a file in `supabase/`, so `quality` must stay unskipped.
- If E2E or the build starts reading `supabase/`, remove it from the skip rule.
