# 0038: A strict Content-Security-Policy, HSTS at the proxy

> **Status:** accepted. Superseded in part by [0049](0049-cloudflare-workers-hosting.md) (where the headers and HSTS are set, and the Supabase origin). Written 2026-12-12 for security checklist item F8.

## Context

The hosts sent only `frame-ancestors`, `nosniff` and `Referrer-Policy`, so an injection flaw could load scripts from anywhere and send data to any host. The app has one third party, Supabase (REST, realtime over `wss`, Storage pictures, Google sign-in through Supabase). Fonts are self-hosted ([0013](0013-fonts-woff2-hebrew-latin.md)).

## Decision

- `nginx.conf` and `vercel.json` send one CSP: `default-src 'none'`, scripts, styles, fonts and manifest from `'self'`, images from `'self'`, `data:` and Supabase, `connect-src` to `'self'` and Supabase over https and wss, no `base-uri`, `object-src` or framing, `form-action 'self'`. Also a `Permissions-Policy` that turns off camera, microphone, geolocation, payment and USB.
- The Supabase origin is `*.supabase.co` because `VITE_SUPABASE_URL` is a build-time value and these files are static. When a custom Supabase domain exists, pin its exact origin instead.
- The one inline `<style>` moved into `src/styles/tokens.css`. Inline `style=` attributes in React stay allowed (`style-src-attr 'unsafe-inline'`); scripts and style elements get no `'unsafe-inline'`. The JSON-LD block is data, not script.
- HSTS and the HTTP-to-HTTPS redirect are set at the TLS proxy in front of the container, which serves plain HTTP. `vercel.json` sets HSTS itself, without `includeSubDomains` or `preload`.
- No report-only phase: the site was not live.

## Consequences

- A new third-party host (analytics, a CDN, a font service) is blocked until it is added to the policy in both files; `src/hostingHeaders.test.js` checks they match.
- Moving to a custom Supabase domain means editing the policy, the OAuth callback and `VITE_SUPABASE_URL` together.
