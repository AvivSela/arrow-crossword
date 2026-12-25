# 0015: Shared sessions: the link is the secret, and nobody signs up to play

> **Status:** accepted (implemented). Superseded in part by [0041](0041-rate-limits-and-session-expiry.md) (sessions do not expire). Superseded in part by [0048](0048-session-id-in-url-fragment.md) (where the id sits in the address). Superseded in part by [0058](0058-player-cursors-broadcast.md) (cursors are not built). Added to by [0014](0014-sessions-read-by-id.md) (how session rows are accessed). Added to by [0019](0019-solver-writes-queued-in-the-tab.md) (queued and retried writes). Written 2026-12-05 from the shared-session design of 2026-10-07.

## Context

The main use is two or three friends solving one board together, mostly on phones, from a link dropped in a chat. The target is that a friend taps the link and is typing within seconds.

## Decision

- A session is one row with its own URL (`/b/:boardId/s/:sessionId`, since 0048 `/b/:boardId/s#:sessionId`). Anyone with the link can read and write it.
- No account and no nickname prompt. Each browser gets a random 1-99 name per session, which the player can rename. Names are unique only among people online, best-effort, with no server arbiter.
- Only an explicit "start" creates a session. Opening a URL never does.
- Letters are written per cell by atomic merge. In the same cell the last write wins: no locks, no conflict dialog.
- Completion is derived on every client; the first to notice stamps it. A solved session is read-only.
- No reset: a fresh start is a new session. Sessions do not expire.
- Taking a board down never deletes or alters its sessions.
- The board id is in the URL, so a mismatched or unavailable board gets a clear message.

## Consequences

- A lost link cannot be recovered, and anyone it is forwarded to can edit.
- Rows accumulate. Expiry, "my sessions" and short links are in the [backlog](../backlog.md).
- Offline players keep no claim on their name.
- Cursors, shared clue focus and per-letter attribution are not built.
- A materially changed board needs a new board id, because filled letters are keyed by coordinate.
