# 0056: The solver grid is an ARIA grid; the live line stays the typing announcement

> **Status:** accepted. Written 2026-12-23.

## Context

The solver grid had no roles, so a screen reader could not explore the board (WCAG 1.3.1, 4.1.2). Focus stays in one hidden input that is a sibling of the grid, and a live line announces the selected square.

## Decision

- `.sv-grid` is `role="grid"` with a label; each board row is a `role="row"` wrapper (`display: contents`, so the 1px grid gap is unchanged).
- Every row child is a `role="gridcell"` with `aria-colindex` (`c + 1`; DOM order is `c = 0` first, also in RTL). A picture clue is one cell with `aria-colspan=2` and `aria-rowspan=2`. No `aria-rowcount`/`aria-colcount`.
- An answer cell's `aria-label` (`solver.cellLabel`) gives row, column, letter/empty/pencil, "not saved yet" and the clue: the active word's clue for a crossing cell, otherwise all of them.
- No `aria-activedescendant`: the input is outside the grid and text inputs support it poorly. The live line stays the source of truth while typing.

## Consequences

- Clue buttons remain separate Tab stops and arrows skip clue cells, so only answer cells are explorable; the accessibility statement says so.
- Revisit `aria-activedescendant` only if a real screen-reader test shows it helps (`docs/backlog.md`).
