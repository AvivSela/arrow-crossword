# 0043: Unlist and take down do not depend on the version the moderator saw

> **Status:** accepted. Supersedes in part [0010](0010-admin-moderation-page.md) (the version check on `unlist` and `remove`). Written 2026-12-13.

## Context

0010 refuses every decision when the board has changed since the moderator loaded it. That protects listing, which approves content. Unlisting and taking down only reduce what is public, and should always be possible.

## Decision

- `admin_moderate` (migration `0030`) compares `p_seen_updated_at` only for `list`.
- `unlist` sets `reviewed_at` only when the version matches, so a board the moderator has not seen keeps its place in the review queue. `remove` always sets it.

## Consequences

- A moderator on an old page can unlist or take down a board without reloading it.
- After such an unlist, a board that was waiting for review is still waiting.
