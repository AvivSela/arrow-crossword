# 0029: Secrets are scanned in CI, not on commit

> **Status:** accepted. Superseded in part by [0030](0030-ci-on-pull-requests-only.md) (the scan runs on pushes to `main`). Superseded in part by [0049](0049-cloudflare-workers-hosting.md) (the scan does not hold back a deploy).

## Context

Nothing scanned for committed secrets, and GitHub secret scanning is not enabled for this private repository. A commit hook would need a tool installed on every machine and can be skipped.

## Decision

- A CI job runs gitleaks over the full history of every branch, on pull requests and on pushes to `main`.
- The job downloads a pinned release and checks its SHA-256, so no third-party action runs ([0027](0027-least-privilege-ci.md)).

## Consequences

- A secret is found after it was pushed, so it must be rotated, not only removed.
- The scan does not hold back a deploy: a push to `main` deploys without waiting for CI.
- Dependabot does not update the gitleaks version; it is bumped by hand with its checksum.
