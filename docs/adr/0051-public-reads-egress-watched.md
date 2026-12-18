# 0051: Public reads have no request limit; egress is watched

> **Status:** accepted. Written 2026-12-18.

## Context

Published boards are read through the API and their pictures sit in the public `board-images` bucket. The app limits creating and writing ([0041](0041-rate-limits-and-session-expiry.md)) but not these reads. The Free plan of the database provider gives 5 GB of uncached and 5 GB of cached egress for the whole organization. Going over starts a notice and a grace period; after that the organization's projects can be restricted. The provider's page is the source for the current terms.

Pictures are re-drawn in the browser to at most 600 px, and the bucket refuses files over 300 KB (`src/boardImages.js`), so one view of a board stays small. Since [0040](0040-broadcast-is-a-signal.md) each open tab also reads its session after a `state` signal, at most about four times a second.

## Decision

- No request limit is added to public reads. A limit in front of the API needs a proxy this site does not have, and it would cost more than the risk it covers.
- Egress is watched on the provider's usage page. The operator acts at 70% of either quota: look for the source, then shrink pictures, lengthen their cache time, or move to a paid plan.
- The site's own files come from Cloudflare and do not count against this quota.

## Consequences

- If the quota runs out, the pages still load, but sign-in, boards, pictures and live play fail until the restriction lifts.
- Anyone can cause egress by repeating downloads. The watch finds it, it does not stop it.
- Revisit when traffic grows, or if a request limit becomes available without a proxy of our own.
