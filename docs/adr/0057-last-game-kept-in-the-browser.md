# 0057: The last game is kept in the browser

> **Status:** accepted. Adds to [0048](0048-session-id-in-url-fragment.md) (the last game's id is also kept in the browser). Written 2026-12-23.

## Context

A session link is the only way back to a game. A player who left without saving it had only the browser history.

## Decision

- The last game started in this browser is kept in `localStorage` as `solver:last-game:v1`: board id, session id and board title.
- Only `src/sessions.js` writes it, when it creates a session. The solver page removes it once that game is solved or not found.
- One entry, not a list. The board page and the home page link to it.

## Consequences

- The session id, a game's only secret, now stays in storage that any script on the origin can read, after the game page is closed. This weakens [0048](0048-session-id-in-url-fragment.md) a little. The host still never receives it.
- Anyone using the same browser can reopen the game. Signing out leaves the entry.
- A game joined from another player's link is not offered.
- A game solved or expired while away is offered until it is opened once.
