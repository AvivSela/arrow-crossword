# 0067: "Game not found" starts a new game itself

> **Status:** accepted. Supersedes in part [0065](0065-cut-off-game-links.md) (what the button on "game not found" does).

## Context

The button on "game not found" says "start a new game on this board" but only opened the board page, where the same button had to be pressed again.

## Decision

The button creates the session and opens it, as the board page's button does, with the same message when the insert is refused.

## Consequences

- One press fewer for a player whose link no longer works.
- A third place that starts games through `useStartSession`; session rows are still created only in `src/sessions.js`.
- The visitor no longer passes the board page (description, like button) on the way.
