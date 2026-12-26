# 0064: Reveals are shared in the session, and lock the letter for everyone

> **Status:** accepted. Written 2026-12-26. Supersedes [0061](0061-reveals-kept-in-the-browser.md).

## Context

With reveal marks and the lock kept in one browser (0061), other players, and anyone joining later, saw a revealed letter as a typed one, could type over it, and were told they "solved" the board.

## Decision

- The session row records the revealed cells (`revealed_cells`), written with the letter by `reveal_cell`. No user id is stored.
- Every player sees the mark, and a game with a revealed cell finishes as "Board complete".
- A revealed letter is locked for every player: `set_cell` refuses to change it (`PT409`), so the writer reads the row even with no broadcast. The app also refuses the keystroke.
- The database does not check the letter against the answer, as for any other write. A later `reveal_cell` replaces it. Every recorded cell is marked and locked, whatever letter it holds.
- `solver:reveals:*` entries in browsers are deleted, not migrated.

## Consequences

- SQL `0036` runs before the app that calls it is deployed. Tabs still on the previous app keep working: their reveals are not marked, and their writes over a revealed letter are refused.
- Games revealed before the deploy lose their marks and finish as "Solved".
- A letter can be locked only by Reveal; anyone with the link can call `reveal_cell`, as they can already write any letter.
