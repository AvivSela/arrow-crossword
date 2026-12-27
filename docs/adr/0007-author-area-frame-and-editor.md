# 0007: Author area in the site frame; editor grid sizing and keyboard use

> **Status:** accepted (implemented). Superseded in part by [0011](0011-one-personal-area.md) (no "Play now" button on the board list and clue bank, now under `/me`). Superseded in part by [0073](0073-editor-zoom-levels.md) (the 32px minimum does not apply to the `fit` zoom level).

**Context.** `/author` had plain inline styles and English only, while every other page uses the homepage frame in Hebrew or English. The editor is a work tool: on a phone a 21-column board had 16px cells, and the grid could only be used with a mouse.

**Decision.**
- Every author page uses the site frame with header and footer and no "Play now" button. In the editor the header is not sticky and the footer starts below the first screen.
- Editor cells are never smaller than 32px; wider boards scroll sideways in their own box (the page never does).
- The grid is an ARIA grid with one tab stop: arrow keys move, Enter or Space is a click. Moving a clue by drag has no keyboard equivalent.
- Validation messages stay in English (`validateBoard.js` is shared with the command-line validator).

**Consequences.** 32px is below the 44px used by the solver, to keep more of a large board in view. Clue text in such cells is not readable; select the clue to read it in the form.
