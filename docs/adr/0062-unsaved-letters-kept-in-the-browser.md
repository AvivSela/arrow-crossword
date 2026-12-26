# 0062: Unsaved letters are kept in the browser

> **Status:** accepted. Supersedes in part [0019](0019-solver-writes-queued-in-the-tab.md) (nothing is persisted). Written 2026-12-26.

## Context

The write queue lived only in the tab, so a confirmed reload, a killed tab or iOS Safari (often no close prompt) lost the letters typed offline.

## Decision

- Each browser keeps `solver:unsaved:<session id>` in `localStorage`: per cell the unconfirmed letter, the cell value it started from and the values already sent. A cell is removed once it is saved, rejected or dropped.
- A new writer restores them as failed writes, so ADR 0019's read before a retry judges them: a cell someone else changed keeps their value and the player is told.
- Tabs share the entry; each writes only the cells it changed and removes only a value it wrote.
- Check marks and the completion stamp are not kept (the stamp is worked out again).
- A revealed cell is now recorded (ADR 0061) when it is revealed, not once its letter is saved: otherwise a reload would save the letter as a solved one.
- An entry is removed on a page load more than 90 days after its last change (ADR 0041).

## Consequences

- Letters are sent when the game is next opened in this browser, even days later, if their cells are untouched. A cell a friend changed and changed back looks untouched.
- A revealed letter still unsaved at a reload reaches the other players without the reveal signal. A revealed letter that is never saved still counts as revealed here.
- A restored letter that had already been sent, found in its cell, counts as saved, so a friend's later mark stays.
- Two tabs on one session can both restore a letter. One erased in a tab can be written again by the other's retry, the change-and-revert limit of ADR 0019.
- With storage blocked or full, a reload forgets as before.
