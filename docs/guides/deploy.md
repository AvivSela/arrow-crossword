# Deployment

> **Status:** current how-to. Production is Cloudflare Workers ([ADR 0049](../adr/0049-cloudflare-workers-hosting.md)). Pre-launch tasks are in [launch](launch.md).

The app is a static Vite build (`npm run build` writes `dist/`), served by Workers static assets with no Worker script. Files: `wrangler.jsonc` (assets from `dist/`, single-page-app mode, preview URLs off), `public/_headers` (security headers and the cache rule), `.github/workflows/deploy.yml`, `scripts/check-deploy.mjs`.

## How a merge reaches production

1. A push to `main` (except docs, SQL and `.md` only) runs `deploy.yml`, which runs all of `ci.yml` on that commit.
2. The `deploy` job waits for the owner's approval. It uses the GitHub environment `production`: only `main`, with the Cloudflare token and account id as secrets and `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as variables. An empty variable stops the deploy.
3. It builds, runs `wrangler deploy`, then `scripts/check-deploy.mjs <url>` checks the live site: real files are not HTML, app paths return the app, every response has the five security headers once, every file is revalidated before reuse, `/` is revalidated, no cookie, and the served script contains the commit.
4. If the check fails, `wrangler rollback` runs and the run still fails. The first deploy has nothing to roll back to.

Every page shows the first 8 characters of the deployed commit in the bottom-left corner (full value on hover), or `dev` when `VITE_COMMIT_SHA` is unset.

SQL is not part of a deploy ([database changes](database-changes.md)).

## Rolling back

`npx wrangler rollback`, or the dashboard: Workers & Pages, `crosswords`, Deployments, Rollback. It restores that version's files and headers, within the last 100 versions.

- Then revert the commit on `main`, or the next merge ships it again.
- SQL is not rolled back.
- An older version has the values it was built with, so after a key rotation it may hold a deleted key.

## Pausing the site

In the dashboard: Workers & Pages, `crosswords`, Settings, Domains & Routes, disable `workers.dev`. The next deploy turns it on again, so to keep the site off, set `workers_dev` to `false` in `wrangler.jsonc` or approve no deploy.

## Hosting rules

- `robots.txt`, `sitemap.xml` and `manifest.webmanifest` are **real files** served with 200. The build renders them from the templates in `public/`, with tokens filled from `src/siteConfig.js`.
- Every path that is not a file (`/play`, `/b/...`, `/me/...`, `/privacy`, ...) gets `index.html`, so the client router handles it. Unknown URLs therefore return 200 too, and so does a missing file under `/assets/`; that is why assets are not `immutable`.
- Do not add a `404.html` or a `public/_redirects` file: Workers always follows `_redirects`, and a catch-all rule would replace real files with the app.
- The CSP in `public/_headers` names the production Supabase origin only. With a custom Supabase domain, edit it together with `VITE_SUPABASE_URL`.
- On `workers.dev`, Cloudflare adds `report-to` and `nel` headers and serves `http` without a redirect; the check only warns about them. A custom domain is the fix.
- Google sign-in returns to the page it started from, so the allowed redirect URLs in Supabase (Authentication, URL Configuration) hold the site's origin with `/**`.

## Checking locally

- `npm run build`, then `npx wrangler dev` serves `dist/` with the same headers.
- `npx wrangler deploy --dry-run` needs no token.

## Supabase keep-alive

`.github/workflows/supabase-keepalive.yml` queries the production database every Monday and Thursday, because free-tier projects pause after about a week of inactivity. It reads the repository secrets `SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. A failed run emails the repo owner.
