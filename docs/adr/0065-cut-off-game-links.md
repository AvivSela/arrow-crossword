# 0065: A cut-off game link still leads to its board

> **Status:** accepted. Supersedes in part [0048](0048-session-id-in-url-fragment.md) (what a missing or malformed id shows). Superseded in part by [0067](0067-game-not-found-starts-a-game.md) (what the button does). Written 2026-12-26.

## Context

Game links lose their fragment, or gain characters after it (punctuation, direction marks, tracking), when copied or forwarded. [0048](0048-session-id-in-url-fragment.md) showed the not-found page for both, although the address names a real board.

## Decision

- A fragment that starts with a whole session id opens that game. The rest is removed from the address (`replace`).
- Any other fragment on `/b/:boardId/s`, or none, is treated like an unknown id: "game not found" with a button to the board, or "puzzle not found" when the board is not published.

## Consequences

- A link with its id cut short cannot be repaired; the visitor is offered a new game, not the friend's.
- Such an address costs one board read.
- Old-form links (`/b/:boardId/s/<id>`) still show the not-found page.
