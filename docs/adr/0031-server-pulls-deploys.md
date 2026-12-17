# 0031: The server pulls deploys; no self-hosted runner

## Status

Superseded by [0049](0049-cloudflare-workers-hosting.md).

## Context

Deploys ran on a self-hosted GitHub runner on the home server. In a public repository, a pull request from a fork can bring its own workflow that targets such a runner, so its code could run on the server.

## Decision

- The repository has no self-hosted runner.
- A systemd timer on docker-host fetches `main` over SSH with a read-only deploy key, and builds and starts it when it has moved.
- The server runs installed copies of the files in `deploy/`, so a merge cannot change the deploy script by itself.

## Consequences

- A deploy starts up to 5 minutes after a merge, and its log is on the server, not in GitHub.
- A failed deploy does not email anyone.
- Whatever is merged to `main` is still built and run on the server.
