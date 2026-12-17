# 0033: The web image is pinned, unprivileged and scanned

## Status

Superseded by [0049](0049-cloudflare-workers-hosting.md).

## Context

The `Dockerfile` used moving tags (`node:22-alpine`, `nginx:stable-alpine`), so builds were not reproducible, and nginx ran as root on port 80.

## Decision

- Both base images are pinned by digest; Dependabot's `docker` ecosystem proposes updates.
- The runtime image is `nginxinc/nginx-unprivileged`: uid 101, port 8080, `server_tokens off`, plus a `HEALTHCHECK`.
- CI builds the image and runs a pinned Trivy (checksum-verified, no third-party action, [0027](0027-least-privilege-ci.md)) that fails on fixable high or critical findings.

## Consequences

- The compose file on docker-host must map to container port 8080 when this deploys, or the site is down until it does. Rollout order: (1) pause the timer (`sudo systemctl disable --now crossword-deploy.timer`) and re-run `deploy/install.sh`, which installs a deploy script that fails, and is retried, when container port 8080 is not published; (2) change the server compose file to `<host port>:8080`; (3) merge; (4) `sudo systemctl enable --now crossword-deploy.timer`, then check `docker ps` for `healthy`. Rollback: revert the commit and map the server file back to `:80`.
- The scan is advisory: it is not a required check ([0032](0032-main-takes-only-checked-pull-requests.md)), and a red scan is read before merging. It skips docs-only changes and checks vulnerabilities only.
- The runtime stage runs `apk upgrade` as root and then drops back to uid 101, because the pinned upstream image can lag behind fixed Alpine packages. Package versions in the image therefore depend on the build date; the base digest does not.
- Findings the Dockerfile cannot fix (nginx itself, ahead of the upstream image) are accepted in `.trivyignore`, one line each with its reason, and removed when the digest moves.
- A new base-image CVE can fail an unrelated pull request; accept it with a reasoned `.trivyignore` entry or update the digest.
- Dependabot does not update the Trivy version; bump it by hand with its checksum.
