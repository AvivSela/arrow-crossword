# 0047: Player names expire in the browser

> **Status:** accepted. Written 2026-12-14.

## Context

Each browser keeps a `player:<session id>` entry with the player's name for every session it opens. Nothing removed these entries.

## Decision

- An entry is removed on a page load more than 30 days after it was last saved. Every visit to the session saves it.
- An entry is removed once its session is solved, and is not written again.
- An entry saved without a time starts its 30 days at the first page load that sees it.
- Signing out leaves the entries.

## Consequences

- A player who returns after 30 days, or reopens a solved game, gets a new random name.
- Removal happens only when the site is loaded. A browser that never returns keeps its entries.
