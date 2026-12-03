# Solver zoom and section view

> **Status:** current (built, Z1–Z7). **Authority:** wins over `docs/stories/solver-zoom/`. Written 2026-12-02.

Research behind it: the 2026-12-02 UI/UX survey of large dense grids (zoom/pan, focus + context, touch-target and reflow guidance). Sources are listed at the end.

## 1. Problem

A 15×15 to 30×30 board does not fit a 360-430px phone at a readable size. Clue cells carry the most text, so they suffer first. The solver already makes one choice (`src/solver.css`, `.sv-frame`): **cells never shrink below 44px**, and wide boards scroll sideways inside `.sv-scroll`. This spec keeps that as the default and adds what is missing: choosing a zoom level, keeping the active cell in view, and knowing where you are on a big board.

## 2. What exists today (do not rebuild)

| Already there | Where |
| --- | --- |
| 44px cell floor, horizontal scroll in `.sv-scroll` (`dir="rtl"`) | `solver.css` `.sv-frame` width rule |
| `--cell` = real cell width, clue/letter font sizes derive from it | `solver.css` `.sv-grid` |
| Clues shrink to fit their cell, floor 6px | `src/fitClues.js` |
| Sticky clue bar with the full clue text and prev/next buttons | `SessionPage.jsx`, `.sv-cluebar` |
| Hidden input that sits on the cursor cell and holds the keyboard | `useSolverCursor.js` (`inputProps`, `keepFocus`) |
| Test that a first tap on a far cell does not move the view | `e2e/solver.spec.js` |

## 3. Principles

1. **Default behaviour does not change.** A player who never touches zoom sees today's board.
2. **Text stays crisp.** Zoom changes `--cell` through CSS. No `transform: scale` on the grid, except inside the final pinch story (Z7).
3. **Every action works without a gesture.** Buttons and keys first; pinch is last and optional (WCAG 2.5.1; the two-dimensional-content exception in 1.4.10 allows 2D panning of a game grid, but the rest of the page must not scroll in 2D).
4. **Your view is yours.** Another player's edit never moves your view, and zoom is never shared between players or stored in the session row.
5. **RTL stays logical.** Stored coordinates are unchanged (ADR 0005). Scroll in deltas (`scrollBy`, rect differences), never by reading the sign of `scrollLeft`, which differs between engines.
6. **No new dependency, no canvas.** Plain React and CSS.

## 4. Features

### 4.1 Zoom levels (Z1)

Three levels. All change only the frame width rule and so `--cell`.

| Level | Frame width | Intent |
| --- | --- | --- |
| `fit` | `min(100%, 960px)`, no floor | Overview of the whole board. Clue text is tiny by design; the clue bar shows the full text. |
| `comfortable` (**default**) | today's rule: `max(min(100%, 960px), cols × 44px)` | Unchanged. |
| `large` | `max(min(100%, 960px), cols × 64px)` | Bigger clue text for readers who need it. |

Expressed as a `data-zoom` attribute on `.sv-frame` (or a class), not inline widths, so CSS owns the numbers. The 44px and 64px values are starting points to tune on a device.

### 4.2 Zoom controls (Z2)

`−` and `+` buttons step between levels; a third button resets to the default. They live in the solver toolbar (`SolverToolbar.jsx`), use `.sv-btn`, mouse-down `keepFocus` like the other toolbar buttons (so the phone keyboard stays open), have Hebrew and English labels in `src/copy/he.js` / `en.js`, and set `aria-pressed` or `disabled` at the ends. Touch targets are at least 44px. Optional desktop shortcuts are out of scope (they would clash with browser zoom).

### 4.3 Remember the level (Z3)

Stored per device in `localStorage` under a versioned key (for example `solver:zoom:v1`), read on load, one value for all boards. Unknown or missing values fall back to `comfortable`. Private-mode storage failures are swallowed. Never written to Supabase.

### 4.4 Keep the active cell in view (Z4)

When the cursor moves because of the player's own action (typing, arrow keys, prev/next clue, tapping a clue), scroll the active cell into a comfortable area of the viewport:

- Horizontally inside `.sv-scroll`, vertically in the page, leaving room for the sticky clue bar at the top and (see 4.5) the keyboard at the bottom.
- Keep a margin (about one cell) so the view does not jump on every letter; do nothing if the cell is already inside the margin.
- Smooth scroll, except under `prefers-reduced-motion: reduce`, where it jumps.
- **Does not run** for a tap on a visible cell (the existing "first tap does not move the view" e2e must keep passing), on remote updates, or when the board is solved.
- Compute from rect differences and call `scrollBy`, so it is RTL-safe.

### 4.5 Keyboard-aware viewport (Z5)

On phones the on-screen keyboard must not cover the active cell or the clue bar. Opt in with `interactive-widget=resizes-content` in the viewport meta and, where the browser still overlays the keyboard (iOS Safari), use `window.visualViewport` to compute the visible bottom for 4.4. Do not depend on the experimental VirtualKeyboard API.

### 4.6 Overview map (Z6)

A small thumbnail of the whole board with a rectangle marking the visible part.

- Shown only when the board overflows the viewport (at `fit` on desktop it is hidden).
- Tap or drag on it to jump the view there (rect maths, RTL-safe: the thumbnail is itself `dir="rtl"`).
- Draws each cell as filled, empty or block in neutral tones. It does not show other players' cursors (that feature is in `docs/backlog.md`).
- Decorative to screen readers (`aria-hidden`) with the same actions available through 4.2 and 4.4. Updates are throttled so a realtime letter does not repaint all cells on every change.

### 4.7 Pinch to zoom (Z7, last)

Optional gesture on touch screens, built on pointer events, with `touch-action: none` on the grid frame only (page scroll outside the grid is untouched). During the pinch the wrapper may use a transform for smoothness; on release it **snaps to the nearest level** from 4.1, removes the transform and lets CSS re-lay-out so text is crisp. Single-finger drag keeps using native scroll. The buttons from 4.2 remain the non-gesture alternative.

Risks to check on real devices: tap versus drag threshold, iOS Safari gesture events, browser page-zoom interference, blur during the transform on Safari and Firefox.

## 5. Out of scope

| Idea | Why not |
| --- | --- |
| Double-tap to toggle zoom | Re-tapping the selected cell already flips the word direction (`selectCell`); the two would collide. |
| Free continuous zoom | Discrete levels are predictable and keep text crisp. |
| Clue list or side panel on desktop, landscape phone layout, "zoom to the active word" level | Possible later; recorded in `docs/backlog.md`. |
| Fisheye or lens | No evidence it helps crosswords. |
| Canvas or SVG rendering | Text and accessibility cost; 900 DOM cells are fine if cells are memoised. |
| Shared zoom, other players' cursors on the map | Separate features. |

## 6. Cross-cutting requirements

- **RTL:** the first view of a wide board starts at its right edge (column 0), as today.
- **Accessibility:** one roving focus stop is not changed by this spec; all new controls are real buttons with names; axe has no violations at 320px in both languages.
- **Reflow:** at 320px the page itself still has no horizontal scroll (the existing "no horizontal scroll at 320px" e2e); only `.sv-scroll` scrolls.
- **Performance:** a letter written by another player re-renders the changed cell, not the grid; zoom changes do not re-fetch or re-create the session.
- **Do not touch:** `supabase.*` calls, presence, `analyzeBoard`/`getCellInfo`/`layoutClues`, the hidden-input sentinel, SQL.

## 7. Acceptance checks (whole feature)

1. 360px phone, 20×20 board, `comfortable`: clue text legible, active cell always visible while typing through a word and across prev/next clue.
2. A partner typing elsewhere never moves your view.
3. Reload keeps the chosen level; a corrupt stored value falls back to `comfortable`.
4. All zoom actions work by button and keyboard only.
5. Keyboard open on iOS Safari and Android Chrome: active cell and clue bar both visible.
6. Overview map matches the visible part, and a tap on it moves the view there.
7. Pinch snaps to a level and the text is crisp afterwards.
8. `npm run quality` and `npm run test:e2e` pass.

## 8. Sources

- WCAG 2.2: [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow), [Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum), [Target Size (Enhanced)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced)
- Touch targets: [Google](https://support.google.com/accessibility/android/answer/7101858) (48dp), [W3C wiki on Apple's 44pt](https://www.w3.org/WAI/GL/mobile-a11y-tf/wiki/Proposed_SC_Target_Size)
- [Chrome: touch-action](https://developer.chrome.com/blog/touch-action), [Chrome: re-rastering and `will-change`](https://developer.chrome.com/blog/re-rastering-composite)
- [MDN: VirtualKeyboard API](https://developer.mozilla.org/en-US/docs/Web/API/VirtualKeyboard_API)
- RTL `scrollLeft` differences: [WebKit 172028](https://bugs.webkit.org/show_bug.cgi?id=172028), [Mozilla 383026](https://bugzilla.mozilla.org/show_bug.cgi?id=383026)
- [Exolve phone display](https://groups.google.com/g/exolve-exet-etc/c/s66pf_mxdcg) (own compact keyboard on phones)
- [APG grid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid)

Opinion rather than evidence: the 44px / 64px level values, the "about one cell" margin, and the snap-on-release approach for pinch. Verify them on devices.
