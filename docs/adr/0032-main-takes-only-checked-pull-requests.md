# 0032: `main` takes only pull requests with passing checks

> **Status:** accepted. Superseded in part by [0049](0049-cloudflare-workers-hosting.md) (docker-host deploys what reaches `main`).

## Context

The repository is public, so rulesets are available, and docker-host deploys whatever reaches `main`. The weekly audit pushed its row straight to `main`, and the E2E shard checks do not report under their own names when E2E is skipped.

## Decision

- A ruleset on `main` requires a pull request and the checks `secrets`, `quality` and `e2e-result`, and blocks deletion and force pushes. Nobody bypasses it.
- `e2e-result` passes when E2E passed or was skipped.
- The weekly audit commits to the `quality-log` branch.

## Consequences

- Nothing reaches the server without passing CI on its pull request.
- The quality history after this change is on the `quality-log` branch, not on `main`.
- Renaming a required job also means editing the ruleset.
