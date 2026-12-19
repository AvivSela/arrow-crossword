# 0030: CI runs on pull requests only

## Status

Accepted. Changes when the scan of [0029](0029-secret-scan-in-ci.md) runs. Changed by [0049](0049-cloudflare-workers-hosting.md): CI also runs on `main`, before a deploy. The repository is now public, so hosted minutes are free (0049).

## Context

The private repository's free Actions minutes ran out. A full run bills about 16 minutes, 14 of them E2E, and about half the runs were repeats on pushes to `main`.

## Decision

- CI runs on pull requests and by hand, not on pushes to `main`.
- A new push to a pull request cancels the older run.
- E2E is skipped when only `docs/` or `.md` files changed. The secret scan and `quality` always run.

## Consequences

- The merged result is not tested. Two pull requests that pass alone can break `main` together, and a push to `main` still deploys.
- A commit pushed straight to `main` is not checked until the next pull request or a manual run.
- The Playwright browser cache is no longer filled from `main`, so a pull request's first run downloads the browsers.
