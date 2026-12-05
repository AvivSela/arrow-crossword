# 0017: Solver zoom is three discrete levels, laid out by CSS

> **Status:** accepted (implemented). Written 2026-12-05 from the solver zoom spec of 2026-12-02.

## Context

A board of 15 or more cells a side does not fit a 360-430px phone at a readable size, and clue cells suffer first.

## Decision

- Levels `fit`, `comfortable` (default) and `large`. They change only the frame width, and so the cell size. Comfortable keeps cells at 44px or more, large at 64px.
- No `transform: scale` on the grid, so text stays crisp. The one exception is temporary feedback during a pinch, which snaps to a level on release.
- Every action works with buttons. Pinch is an extra.
- A player who never touches zoom sees the default. The level is per device, never shared and never stored in the session.
- Only the player's own moves scroll the view. Another player's edit never does.
- Scrolling uses rect differences and `scrollBy`, never the sign of `scrollLeft`, which differs between browsers in RTL.
- No new dependency and no canvas.

## Consequences

- At `fit`, clue text on a big board is tiny; the clue bar shows it in full.
- Rejected: continuous zoom; double-tap (tapping the selected cell again already flips the word direction); fisheye or lens views.
- The 44px and 64px values and the scroll margin are judgement calls, to be checked on devices.
