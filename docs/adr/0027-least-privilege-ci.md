# 0027: CI runs pinned code with the least access it needs

> **Status:** accepted.

## Context

Actions were pinned to tags, which their owner can move. The weekly audit ran `npm ci` in a job that could write to the repository, and a push to `main` deploys.

## Decision

- Every action is pinned to a full commit SHA, with the version in a comment. Dependabot moves both.
- Every workflow declares `permissions`, and checkouts do not keep the token unless the job pushes.
- A job that runs package code gets no write access. The weekly audit passes one CSV row to a second job, which checks its format and commits it.

## Consequences

- Action updates arrive as pull requests.
- A new quality metric must also be added to the row pattern in `weekly-audit.yml`.
- A compromised package can still falsify the numbers in a row, but cannot write anything else.
