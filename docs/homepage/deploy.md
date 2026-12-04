# Deployment readiness

> **Status:** target. Part of the [homepage kit](README.md). Host not chosen yet, so this is host-agnostic.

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

- `docker compose up --build` serves the app on `http://localhost:8080` (set `WEB_PORT` to change it). Files: `Dockerfile`, `compose.yaml`, `nginx.conf`, `.dockerignore`.
- Frontend only: the container talks to the hosted Supabase project.
- The two `VITE_` variables are read from the shell or `.env` and compiled in at build time, so changing them needs a rebuild, and each environment needs its own image.
- Every page shows the first 8 characters of `VITE_COMMIT_SHA` in the bottom-left corner (full value on hover), or `dev` when it is unset. The docker-host workflow passes it and also stores it in the image label `org.opencontainers.image.revision`. With Compose, run `VITE_COMMIT_SHA=$(git rev-parse HEAD) docker compose up --build`; don't save it in `.env`, where it would go stale. Other hosts show `dev` unless you set it.
- Without Compose: `docker build --build-arg VITE_SUPABASE_URL=... --build-arg VITE_SUPABASE_ANON_KEY=... -t crosswords .`
- `nginx.conf` sets the SPA fallback and cache headers. It listens on plain HTTP, so put TLS in front of it for a public deployment.
- Google sign-in returns to the page it started from (`/play`, `/me/boards`, an editor address and so on), so add the origin with `/**` (for example `https://example.com/**`) to the allowed redirect URLs in Supabase (Authentication, URL Configuration).

## Any other static host

Configure "serve `index.html` for paths that match no file". Nginx: `try_files $uri /index.html;`. Apache: `FallbackResource /index.html`. Serve `index.html` with `Cache-Control: no-cache` and hashed files under `assets/` with `public, max-age=31536000, immutable` (see [technical.md](technical.md)).

## Pre-launch checklist

| # | Task | Done when |
| --- | --- | --- |
| 1 | Fill every value in `src/siteConfig.js` (`GAME_NAME`, `GAME_NAME_EN`, `DOMAIN`, `CONTACT_EMAIL`, `OPERATOR_NAME`, `OPERATOR_ADDRESS`) | `npm run build` prints no "placeholder values" warning, and no `{{` appears in `dist/` |
| 2 | Replace the temporary assets (list in [README.md](README.md#replace-before-launch)) | files swapped, same names and sizes |
| 3 | Lawyer review of `src/copy/legal.he.js` and `legal.en.js` (privacy, terms, storage, accessibility, contact) | every `[REVIEW]`, `[VERIFY]` and `[ASSUMPTION]` marker resolved or removed, real dates set |
| 4 | Run the accessibility checks the statement refers to (manual keyboard pass, screen reader, reduced motion) | statement `[VERIFY]` items confirmed or reworded; name a coordinator |
| 5 | Set the real `lastmod` dates in `public/sitemap.xml` | dates match the last content change |
| 6 | Deploy, then `GET /robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/og-image.png`, `/favicon.ico` | all return 200 with the right content type, not `index.html` |
| 7 | Deep-link a few routes in a fresh tab: `/play`, `/privacy`, `/accessibility`, `/b/<board id>` | each loads the app, not a host 404 |
| 8 | Test share previews: paste the URL into WhatsApp (main channel), Telegram, Facebook Sharing Debugger, LinkedIn Post Inspector | title, description and image show |
| 9 | Lighthouse (mobile) on `/`, `/play`, `/privacy`, `/terms`, `/accessibility`, `/contact` | targets in [technical.md](technical.md#performance-targets) |
| 10 | Submit `sitemap.xml` in Google Search Console | accepted |
