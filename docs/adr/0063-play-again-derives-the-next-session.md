# 0063: "Play again" derives the next session's id

> **Status:** accepted. Written 2026-12-26.

## Context

Players who finished a shared game and pressed "Play again" each got a game of their own and needed a new invite link ([#337](https://github.com/AvivSela/arrow-crossword/issues/337)). They share one thing: the finished session's id. A column pointing to the next game needs new SQL and a function that any link holder could call; announcing it over the public channel can be forged, and misses whoever presses later or at the same moment.

## Decision

The next game's id is a SHA-256 of the finished one's, shaped as a UUID (`src/sessions.js`). Whoever presses first inserts the row; the others are refused by the primary key, find it with `get_session` and join. A game in that line that is already finished is passed over for the one after it. Nobody is moved without pressing. On a finished game the menu's "new game on this board" does the same, since the solved dialog does not come back; on an unfinished one it stays random.

## Consequences

- No SQL, and pressing at the same moment is safe.
- Whoever holds a game's link can also reach the games played again from it. The link was already the secret ([0015](0015-shared-sessions-link-is-the-secret.md)); for a fresh private game, start from the board page.
- The next id cannot be turned back into the earlier one.
- Without `crypto.subtle` (plain http, as on a LAN dev server) the id is random, as before.
