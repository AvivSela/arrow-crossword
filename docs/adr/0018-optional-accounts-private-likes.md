# 0018: Accounts only add memory; likes are private; sessions carry no user

> **Status:** accepted (implemented; legal review pending). Superseded in part by [0036](0036-sign-up-closed.md) (any Google user can sign in). Added to by [0009](0009-auth-on-public-pages.md) (where sign-in appears). Written 2026-12-05 from the accounts plan of 2026-12-03.

## Context

Players can sign in with Google to keep a personal page. Playing must not start to depend on it.

## Decision

- Browsing, solving, sharing and joining never require an account and never show a blocking sign-in prompt.
- No user id is ever added to `solver_sessions`: knowing a session id is enough to read the row.
- Names in sessions stay random. No Google name, email or photo is shown to other players or written to a session.
- Likes are private bookmarks with no public counts, at most 500 per user. A press while signed out offers sign-in and is not applied afterwards.
- One Google sign-in serves players and authors.
- Account deletion is by request through `/contact`, with no self-service. Likes, clue bank and drafts are deleted. Published boards stay playable without an owner unless the requester asks to take them down.

## Consequences

- "Solved" or "in progress" lists would need a separate private table linking users to session ids.
- The operator runs deletions by hand ([guide](../guides/account-deletion.md)).
- Signed-in users can read their own unpublished boards, so every public board query must filter `status`.
