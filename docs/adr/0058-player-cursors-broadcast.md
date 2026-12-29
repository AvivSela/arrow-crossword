# 0058: Players' cursors are broadcast on the presence channel

> **Status:** accepted. Supersedes in part [0015](0015-shared-sessions-link-is-the-secret.md) (cursors are not built). Adds to [0050](0050-realtime-channels-stay-public.md) (a cursor message). Superseded in part by [0076](0076-ten-player-colours.md) (how many colours there are). Written 2026-12-23.

## Context

Players could not see where the others are. Presence allows about 5 updates per client in 30 s (`MAX_CLASH_RENAMES`), far fewer than a moving cursor needs.

## Decision

- Each browser sends a `cursor` broadcast `{ clientId, key }` on `presence:<id>`, at most one every 200 ms, and only while someone else is in the game. `key` is a cell, or null for none.
- Broadcasts are not replayed, so a player's cursor is sent again when someone joins. A player who reconnects drops the cursors held, and sends theirs again. Nothing is stored.
- The payload is checked on arrival (`cursorSignal.js`) and drawn only for a player on the roster.
- A player's colour is their rank among the `clientId`s in the game: no message is needed to agree on it, and four players have four colours.

## Consequences

- Each cursor move costs one Realtime message and one more per other player. Watch usage as 0050 says.
- Anyone in the channel can show another player's cursor on any cell. It changes nothing that is saved.
- After a short disconnect, a cursor may be missing until its owner moves.
- A colour can change when another player joins or leaves.
