# 0061: What was revealed is kept in the browser

> **Status:** accepted. Written 2026-12-25. Superseded by [0064](0064-reveals-shared-in-the-session.md).

## Context

Reveal marks, the lock on revealed letters and the "Board complete" message came from memory, so a reload showed revealed letters as solved ones. Storing them in the session row needs SQL, and a new signal or RPC.

## Decision

- Each browser keeps `solver:reveals:<session id>` in `localStorage`: the cells it revealed, and by its existence that a reveal happened (its own or one it heard).
- An entry is removed on a page load more than 90 days after the last visit to the session, the age at which idle sessions are deleted (ADR 0041). A solved session keeps it.

## Consequences

- Another browser or device, and a player who joins after a reveal, still sees no marks and "Solved".
- With storage blocked or cleared, a reload forgets as before.
