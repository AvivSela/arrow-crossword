# 0019: Solver writes are queued and retried in the tab

> **Status:** accepted (implemented). Adds to [0015](0015-shared-sessions-link-is-the-secret.md) (queued and retried writes). Superseded in part by [0062](0062-unsaved-letters-kept-in-the-browser.md) (unsaved letters are persisted). Written 2026-12-06.

## Context

A failed solver write used to be shown once and forgotten: the letter stayed on screen but never reached friends, and the next broadcast could erase it. supabase-js never retries an RPC and sets no timeout. The solver RPCs return `void`, so a write the server ignores (completed session, pencil over pen) looks like success. There is no compare-and-set on the server, and SQL is run by hand ([0004](0004-sql-applied-by-hand.md)).

## Decision

- Writes go through a per-session writer in the tab (`src/sessionWriter.js`, pure transitions in `src/writeQueue.js`). The screen shows the confirmed server state with pending writes applied on top. Per cell only the latest value is kept, and at most one request per cell is in flight.
- Failures retry on a 1, 2, 4, 8, 16 then 30 s backoff, and at once on `online`, a realtime rejoin or the tab becoming visible. Every request has a 10 s limit. Only a clear rejection (status 400, 403, 409, 413 or 422 with an error code) is permanent and rolled back with a notice; anything else is retried, because rolling back destroys the player's input.
- Before a retry the writer reads the session. A cell someone else changed in the meantime keeps their value; ours is dropped and the player is told (D1). A first attempt is never judged: it stays last-write-wins.
- No solved state or dialog until every letter is confirmed (D2). `mark_completed` is sent only when no letter is pending.
- Leaving the page keeps the writer alive in a module registry (`src/useSessionWriter.js`) until nothing is pending and no notice is unread (D3). `beforeunload` warns while a letter or the stamp is unsaved.
- Unsaved cells carry a corner mark and hidden text; one alert region holds the warning and notices.

## Consequences

- Without server compare-and-set, a friend writing between our read and our write can still be overwritten, and a change-and-revert by a friend is undetectable. The list is in the [backlog](../backlog.md#solver).
- Nothing is persisted: a confirmed reload, a killed tab or iOS Safari (often no prompt) loses unsaved letters.
- Extra `get_session` reads happen when a friend's broadcast arrives while our write is out; reads are chained, so the solved dialog can wait for them.
- Any further client or database change to solver writes must keep the writer as the only path to the solver RPCs.
