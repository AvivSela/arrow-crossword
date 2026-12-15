# Deployment readiness

> **Status:** current how-to. Production moves to Cloudflare Workers ([ADR 0049](../adr/0049-cloudflare-workers-hosting.md), proposed); until that is live, docker-host serves the site. Pre-launch tasks are in [launch](launch.md).

The app is a static Vite build (`npm run build` writes `dist/`). Two things must hold on any host:

1. `robots.txt`, `sitemap.xml` and `manifest.webmanifest` are served as **real files** with HTTP 200. The build renders them from the templates in `public/` (tokens filled from `src/siteConfig.js`), so the files in `dist/` are the final ones.
2. Every other path that is not a file (`/play`, `/b/...`, `/me/...`, `/author/...`, `/privacy`, ...) falls back to `index.html`, so the client router can handle it.

Real files must win over the fallback, so no per-file rule is needed.

Known trade-off **[ASSUMPTION]**: unknown URLs also return `index.html` with status 200 (a "soft 404", the app shows its own not-found page). Fixing that needs prerendering or a host-side route list; not worth it at launch.

## Cloudflare Workers

Workers static assets with no Worker script, in single-page-app mode. Files: `wrangler.jsonc` (assets from `dist/`, preview URLs off), `public/_headers` (security headers and the cache rule), `.github/workflows/deploy.yml`, `scripts/check-deploy.mjs`.

- A push to `main` (except docs, SQL and `.md` only) runs `ci.yml` in full on that commit, then the `deploy` job. It uses the GitHub environment `production`: only `main`, the owner approves each run, and the Cloudflare token and account id are secrets there. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are variables there; an empty one stops the deploy.
- After `wrangler deploy`, `scripts/check-deploy.mjs <url>` checks the live site: real files are not HTML, app paths return the app, every response has the five security headers once, assets are cached for a day, `/` is revalidated, no cookie, and the served script contains the commit. On `workers.dev` Cloudflare adds `report-to` and `nel` headers and serves `http` without a redirect; the check only warns about them. A custom domain is the fix. If it fails, `wrangler rollback` runs and the run still fails. The first deploy has nothing to roll back to.
- Do not add a `404.html` or a `public/_redirects` file: Workers always follows `_redirects`, and a catch-all rule would replace real files with the app. A missing file under `/assets/` returns the app with status 200, so assets are not `immutable`.
- The CSP in `public/_headers` names the production Supabase origin only. With a custom Supabase domain, edit it together with `VITE_SUPABASE_URL`.
- `npx wrangler deploy --dry-run` needs no token. `npx wrangler dev` serves `dist/` locally with the same headers (`npm run build` first).
- Add the site's origin with `/**` to the allowed redirect URLs in Supabase (Authentication, URL Configuration) for Google sign-in.

## docker-host (in use)

The server pulls: a systemd timer on docker-host checks `main` every 5 minutes and deploys a new commit ([ADR 0031](../adr/0031-server-pulls-deploys.md)). It does not wait for CI. GitHub runs nothing on the server.

1. Reads the `VITE_` values from `/srv/apps/crossword/build.env` on the server.
2. Builds the [Docker](#docker) image, tagged with the first 8 characters of the commit and `latest`.
3. Runs `docker compose -f /srv/apps/crossword/compose.yaml up -d --wait` (that file lives on the server, not in this repo; its port mapping must target container port 8080, for example `80:8080`).
4. After a successful deploy, records the commit and removes older images, keeping the last 5 commit tags. A failed deploy is retried at the next check.

**Install or update:** copy the `deploy/` folder to the server, run `sudo ./install.sh` there and follow what it prints. The server runs installed copies, so a change in `deploy/` takes effect only after this.

| Task | Command on docker-host |
| --- | --- |
| Log | `journalctl -u crossword-deploy` |
| Deploy now | `sudo systemctl start crossword-deploy` |
| Redeploy the same commit | `sudo rm /var/lib/crossword-deploy/deployed`, then deploy now |
| Pause | `sudo systemctl disable --now crossword-deploy.timer` |

## Supabase keep-alive

`.github/workflows/supabase-keepalive.yml` queries the database every Monday and Thursday, because free-tier projects pause after about a week of inactivity. A failed run emails the repo owner.

## Docker

- `docker compose up --build` serves the app on `http://localhost:8080` (set `WEB_PORT` to change the host port; the container listens on 8080). Files: `Dockerfile`, `compose.yaml`, `nginx.conf`, `.dockerignore`.
- Both base images are pinned by digest (Dependabot moves them). The web server is `nginx-unprivileged`: it runs as uid 101, listens on 8080, hides its version, and the image has a healthcheck, so `up -d --wait` waits for it. CI builds the image and scans it with Trivy ([ADR 0033](../adr/0033-pinned-unprivileged-image.md)).
- Frontend only: the container talks to the hosted Supabase project.
- The two `VITE_` variables are read from the shell or `.env` and compiled in at build time, so changing them needs a rebuild, and each environment needs its own image.
- Every page shows the first 8 characters of `VITE_COMMIT_SHA` in the bottom-left corner (full value on hover), or `dev` when it is unset. The docker-host workflow passes it and also stores it in the image label `org.opencontainers.image.revision`. With Compose, run `VITE_COMMIT_SHA=$(git rev-parse HEAD) docker compose up --build`; don't save it in `.env`, where it would go stale. Other hosts show `dev` unless you set it.
- Without Compose: `docker build --build-arg VITE_SUPABASE_URL=... --build-arg VITE_SUPABASE_ANON_KEY=... -t crosswords .`
- `nginx.conf` sets the SPA fallback, cache headers and security headers (a strict CSP, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, [ADR 0038](../adr/0038-content-security-policy.md)). Its access log writes a session id as `-`, in the path and the Referer (the error log still quotes the request that failed); a proxy in front of the container keeps its own logs with the full path. It listens on plain HTTP, so put TLS in front of it for a public deployment, and have that proxy redirect HTTP to HTTPS and send `Strict-Transport-Security: max-age=31536000` (nginx does not). The CSP allows `*.supabase.co`; with a custom Supabase domain, edit `connect-src` and `img-src` in `nginx.conf`.
- Google sign-in returns to the page it started from (`/play`, `/me/boards`, an editor address and so on), so add the origin with `/**` (for example `https://example.com/**`) to the allowed redirect URLs in Supabase (Authentication, URL Configuration).

## Any other static host

Configure "serve `index.html` for paths that match no file". Nginx: `try_files $uri /index.html;`. Apache: `FallbackResource /index.html`. Serve `index.html` with `Cache-Control: no-cache` and hashed files under `assets/` with `public, max-age=31536000, immutable`.
