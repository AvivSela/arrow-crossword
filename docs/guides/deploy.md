# Deployment readiness

> **Status:** current how-to. The site is deployed to docker-host (below); the other host sections are alternatives. Pre-launch tasks are in [launch](launch.md).

The app is a static Vite build (`npm run build` writes `dist/`). Two things must hold on any host:

1. `robots.txt`, `sitemap.xml` and `manifest.webmanifest` are served as **real files** with HTTP 200. The build renders them from the templates in `public/` (tokens filled from `src/siteConfig.js`), so the files in `dist/` are the final ones.
2. Every other path that is not a file (`/play`, `/b/...`, `/me/...`, `/author/...`, `/privacy`, ...) falls back to `index.html`, so the client router can handle it.

Real files always win over the fallback on all three hosts below, so no per-file rule is needed.

Known trade-off **[ASSUMPTION]**: unknown URLs also return `index.html` with status 200 (a "soft 404", the app shows its own not-found page). Fixing that needs prerendering or a host-side route list; not worth it at launch.

## Files added

| File | Host | Affects other hosts? |
| --- | --- | --- |
| `public/_redirects` | Netlify, Cloudflare Pages | No: copied into `dist/` and ignored by Vercel and plain static hosts |
| `vercel.json` (repo root) | Vercel | No: only Vercel reads it, and it is not part of `dist/` |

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

## Netlify

- Build command `npm run build`, publish directory `dist`.
- Uses `public/_redirects` (`/*  /index.html  200`). Without the `!` force flag, existing files such as `robots.txt` are served first.
- Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the site's environment variables.

## Vercel

- Framework preset Vite, output directory `dist`.
- Uses `vercel.json` (one rewrite to `/index.html`). Vercel checks the filesystem before applying rewrites, so real files are served as they are.
- Set the same two `VITE_` environment variables in the project settings.

## Cloudflare Pages

- Build command `npm run build`, output directory `dist`.
- Needs no config for the fallback: with no top-level `404.html`, Pages serves `index.html` for unknown paths (single-page-app mode). `public/_redirects` is also read by Pages and says the same thing; keep one of them, not conflicting rules.
- Do not add a `404.html`; it would switch the fallback off.
- Set the two `VITE_` variables under Settings, Environment variables.

## Docker

- `docker compose up --build` serves the app on `http://localhost:8080` (set `WEB_PORT` to change the host port; the container listens on 8080). Files: `Dockerfile`, `compose.yaml`, `nginx.conf`, `.dockerignore`.
- Both base images are pinned by digest (Dependabot moves them). The web server is `nginx-unprivileged`: it runs as uid 101, listens on 8080, hides its version, and the image has a healthcheck, so `up -d --wait` waits for it. CI builds the image and scans it with Trivy ([ADR 0033](../adr/0033-pinned-unprivileged-image.md)).
- Frontend only: the container talks to the hosted Supabase project.
- The two `VITE_` variables are read from the shell or `.env` and compiled in at build time, so changing them needs a rebuild, and each environment needs its own image.
- Every page shows the first 8 characters of `VITE_COMMIT_SHA` in the bottom-left corner (full value on hover), or `dev` when it is unset. The docker-host workflow passes it and also stores it in the image label `org.opencontainers.image.revision`. With Compose, run `VITE_COMMIT_SHA=$(git rev-parse HEAD) docker compose up --build`; don't save it in `.env`, where it would go stale. Other hosts show `dev` unless you set it.
- Without Compose: `docker build --build-arg VITE_SUPABASE_URL=... --build-arg VITE_SUPABASE_ANON_KEY=... -t crosswords .`
- `nginx.conf` sets the SPA fallback, cache headers and security headers (a strict CSP, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, [ADR 0037](../adr/0037-content-security-policy.md); `vercel.json` sets the same plus HSTS, Netlify and Cloudflare Pages have no config for them). Its access log writes a session id as `-`, in the path and the Referer (the error log still quotes the request that failed); a proxy in front of the container, and Vercel, keep their own logs with the full path. It listens on plain HTTP, so put TLS in front of it for a public deployment, and have that proxy redirect HTTP to HTTPS and send `Strict-Transport-Security: max-age=31536000` (nginx does not). The CSP allows `*.supabase.co`; with a custom Supabase domain, edit `connect-src` and `img-src` in `nginx.conf` and `vercel.json`.
- Google sign-in returns to the page it started from (`/play`, `/me/boards`, an editor address and so on), so add the origin with `/**` (for example `https://example.com/**`) to the allowed redirect URLs in Supabase (Authentication, URL Configuration).

## Any other static host

Configure "serve `index.html` for paths that match no file". Nginx: `try_files $uri /index.html;`. Apache: `FallbackResource /index.html`. Serve `index.html` with `Cache-Control: no-cache` and hashed files under `assets/` with `public, max-age=31536000, immutable`.
