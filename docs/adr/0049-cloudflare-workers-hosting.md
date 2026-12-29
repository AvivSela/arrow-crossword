# 0049: Production is Cloudflare Workers, deployed after CI

> **Status:** accepted. Supersedes in part [0029](0029-secret-scan-in-ci.md) (the scan does not hold back a deploy). Supersedes in part [0030](0030-ci-on-pull-requests-only.md) (CI does not run on `main`). Supersedes in part [0032](0032-main-takes-only-checked-pull-requests.md) (docker-host deploys what reaches `main`). Supersedes in part [0038](0038-content-security-policy.md) (where the headers and HSTS are set, and the Supabase origin). Supersedes in part [0042](0042-sql-only-changes-skip-e2e.md) (the image scan). Supersedes in part [0048](0048-session-id-in-url-fragment.md) (the nginx server redacts the id). Superseded in part by [0075](0075-assets-are-revalidated.md) (how long files under `/assets/` are cached). Written 2026-12-16. Supersedes 0031 and 0033 (retired).

## Context

A home server built and served whatever reached `main`, without waiting for CI, and a failed deploy told nobody. The merged commit was never tested. The repository is now public, so hosted minutes are free. The app is static, and Supabase is the backend.

## Decision

- Production is Cloudflare Workers static assets, with no Worker script, in single-page-app mode (`wrangler.jsonc`). Headers are in `public/_headers`. There is no `404.html` and no `_redirects`: Workers always follows `_redirects`, so a catch-all rule would replace real files with the app.
- GitHub Actions runs the full checks on the commit on `main` (`deploy.yml` calls `ci.yml`), then deploys with `wrangler`. Workers Builds is not used.
- Preview URLs, Workers Logs, Web Analytics and Network Error Logging are off. On `workers.dev` Cloudflare still adds `report-to` and `nel` headers and does not redirect `http` to `https` (seen at the first deploy); the deploy check warns instead of failing. A custom domain, where these are settings, is the fix.
- The session id is in the URL fragment ([0048](0048-session-id-in-url-fragment.md)), so the host does not receive it.
- Each deploy needs the owner's approval (the `production` environment, only `main`), is checked afterwards (`scripts/check-deploy.mjs`) and is rolled back if the check fails.
- The CSP in `public/_headers` names the production Supabase project only, over https and wss, not `*.supabase.co`. The check fails if it differs from `VITE_SUPABASE_URL`.
- Files under `/assets/` are cached for one day, not as `immutable`: a missing file there gets the app with status 200, and a year-long cache would pin it.
- Production uses a new Supabase project. The current one becomes development, the only one that allows `localhost` sign-in.
- The home server, the Docker image and the other hosts' config are removed (`vercel.json` and `public/_redirects` with this change; the rest in later steps).

## Consequences

- A commit that fails its checks is not deployed. A deploy takes a CI run and waits until someone approves it.
- GitHub holds a token that can change production.
- Migrations are run twice, and no free project is left for staging.
- A link in the old `/s/<session>` form no longer opens its game, and in-page links on the game page must not change the fragment.
- A missing asset returns the app with 200, not 404.
- Nothing serves the site without Cloudflare, and there is no container to run it elsewhere. `nginx.conf` keeps `*.supabase.co` until the home server is removed.
- A custom Supabase domain means editing `public/_headers`, the OAuth callback and `VITE_SUPABASE_URL` together.
