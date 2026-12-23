# 0056: The solver grid has grid roles, and focus stays in the hidden input

> **Status:** accepted. Written 2026-12-23.

## Context

The solver grid was plain `div`s, so a screen reader could not explore it by row and column. Typing goes through one hidden `<input>` that is a sibling of the grid, not inside it, and a live line announces the current square.

## Decision

- `.sv-grid` is `role="grid"` with a label; each row is a `role="row"` wrapper with `display: contents` (no box, so layout and the 1px gap are unchanged); every row child is a `role="gridcell"` with `aria-colindex` (block, empty, clue, answer and picture cells alike, so the structure stays valid). The DOM is in logical column order, so RTL needs no mirroring.
- A picture is one cell with `aria-colspan=2` and `aria-rowspan=2`; the three cells under it render nothing.
- An answer cell's `aria-label` is its row, column, letter (empty or pencil), "not saved yet" while it is waiting, and the clue: the active word's when the cell is in it, else every word through the cell. The label replaces the old hidden "not saved" text.
- No `aria-activedescendant`: the input is outside the grid and plain inputs support it badly. The live line stays the source of truth while typing. Revisit only if a real screen-reader test shows it helps.

## Consequences

- Clue buttons stay separate tab stops and arrow keys skip clue cells, so the grid is explorable for answer cells only.
- Tests that count cells select `.sv-grid .sv-cell`, not `.sv-grid > div`.
- Behaviour with NVDA and VoiceOver in Hebrew is unchecked (see `docs/backlog.md`).
