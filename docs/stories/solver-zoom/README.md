# Solver zoom: stories

> **Status:** completed (Z1–Z7 done). Intent and rules: [`docs/specs/solver-zoom.md`](../../specs/solver-zoom.md) (wins on conflict). Written 2026-12-02.

Each story is one commit-sized unit an agent can do alone. Do them in order; a story may start only when its dependencies are `done`. Z7 (pinch) is deliberately last.

## Status (single source of truth for resuming)

Update this table in the same commit as the story it describes. Values: `todo`, `done <commit>`, `blocked: <reason>`.

| Story | Title | Depends on | Status |
| --- | --- | --- | --- |
| Z1 | Zoom levels in CSS | none | done ab20609 |
| Z2 | Zoom buttons in the toolbar | Z1 | done 711bf4f |
| Z3 | Remember the level on this device | Z2 | done 011f141 |
| Z4 | Keep the active cell in view | Z1 | done ee33e35 |
| Z5 | Keyboard-aware viewport | Z4 | done db4eb80 |
| Z6 | Overview map | Z4 | done 41fdcfa |
| Z7 | Pinch to zoom (final) | Z2, Z4, Z5 | done 301cd3d |

## Rules for every story

- Read first: `docs/specs/solver-zoom.md`, `CLAUDE.md`, `docs/guides/testing.md`. Check `docs/decisions/` before changing a settled design (ADR 0005, logical coordinates and RTL, matters here).
- Do not touch: `supabase.*` calls, presence, `analyzeBoard`/`getCellInfo`/`layoutClues`, the hidden-input `SENTINEL`, SQL, `boardDrafts.js`. Do not add a dependency.
- Hebrew and English strings go in `src/copy/he.js` and `src/copy/en.js` under `solver`. Hebrew is the source; keep both in step.
- Add or extend Playwright tests in `e2e/` (stubs in `e2e/helpers/solver.js`; `stubSolver(page, { size: { rows, cols } })` builds a big board). Keep the existing solver specs passing, in particular "the first tap on a far ... does not move the view", the hidden-input position test, the axe test and the 320px no-horizontal-scroll test.
- Finish with `npm run format`, then `npm run quality`, then `npm run test:e2e`. Report any failure with its output; do not mark a story done on a failing check.
- Update the status table above and, if the story changes how the solver works, `docs/architecture/implementation-notes.md`. Do not commit unless asked.
- Anything the story says to "verify on a device" that you cannot do: say so in your report instead of claiming it works.

---

## Z1. Zoom levels in CSS

**Goal.** Three zoom levels (`fit`, `comfortable`, `large`) that only change the frame width rule. Default stays `comfortable`, which must render exactly as today.

**Depends on.** none.

**Do.**
1. Hold the level in the solver page state (default `comfortable`) and pass it to the frame as `data-zoom="fit|comfortable|large"` on `.sv-frame` in `SessionPage.jsx`. Export the level names and their order from one small module, for example `src/zoomLevels.js`, so later stories import them.
2. In `solver.css`, replace the single `.sv-frame` width rule by one rule per `data-zoom` value, with the widths from spec section 4.1. `comfortable` is the current expression verbatim.
3. Check `fitClues` still refits when the width changes (it observes the grid with `ResizeObserver`); fix only if it does not.

**Do not.** Use `transform`. Change any default behaviour or add UI (Z2).

**Accept.**
- With no interaction, screenshots at 360px and 1200px are unchanged from before the story.
- Setting `data-zoom` to each value in a test changes the cell width (`large` > `comfortable` ≥ `fit` on a 20-column board at 360px) and the page still has no horizontal scroll at 320px (only `.sv-scroll` scrolls).
- A pure unit test (Vitest) covers the level list and the next/previous helper if you add one.

---

## Z2. Zoom buttons in the toolbar

**Goal.** Players can change the level without a gesture.

**Depends on.** Z1.

**Do.**
1. In `SolverToolbar.jsx` add `−`, `+` and reset buttons (class `.sv-btn`, `onMouseDown={keepFocus}`), props in and callbacks out like the existing buttons. Disable `−` at `fit` and `+` at `large`. Show the current level in an accessible way (visible text such as the level name, plus an `aria-label` per button, for example "Zoom out").
2. Wire the callbacks in `SessionPage.jsx` to the Z1 state.
3. Add the Hebrew and English strings.
4. Check the toolbar still fits two rows at 320px and the existing axe test still passes.

**Do not.** Add keyboard shortcuts (they clash with browser zoom). Persist anything (Z3).

**Accept.**
- e2e: clicking `+` then `−` changes `data-zoom` and the end buttons disable; the hidden input keeps focus after a click (the keyboard does not close); axe has no violations in both languages; no horizontal page scroll at 320px.

---

## Z3. Remember the level on this device

**Goal.** The chosen level survives a reload and applies to every board.

**Depends on.** Z2.

**Do.**
1. A small hook or helper (for example `useZoomLevel` in `src/`) that reads the level from `localStorage` key `solver:zoom:v1` on first render, validates it against the Z1 list, and writes on change. Wrap storage access in try/catch.
2. Use it in place of the plain state from Z1.

**Do not.** Send the value to Supabase or put it in the session row or the URL.

**Accept.**
- e2e: set `large`, reload, still `large`. A corrupt stored value (`"banana"`) gives `comfortable`. With storage throwing (stub `localStorage` via `page.addInitScript`), the page still works.
- Unit test for the parse/validate function.

---

## Z4. Keep the active cell in view

**Goal.** Typing, arrow keys and prev/next clue keep the cursor cell comfortably visible.

**Depends on.** Z1.

**Do.**
1. Add one function (a hook such as `useKeepCursorInView`, in its own file) that runs after the cursor changes because of a player action and scrolls using **rect differences and `scrollBy`**: compare the cursor cell's rect with the visible rect of `.sv-scroll` (horizontal) and the window minus the sticky `.sv-cluebar` height (vertical), with about one cell of margin. If the cell is already inside, do nothing.
2. The anchor can be the hidden input, which already sits on the cursor cell (see the hidden-input e2e), or the cell element; read `useSolverCursor.js` and choose the one that is simpler and exact.
3. Use `behavior: 'smooth'`, or `'auto'` under `prefers-reduced-motion: reduce`.
4. Skip it: for a tap on a cell that is already visible, on remote updates (those do not change the cursor, so only trigger on cursor changes), when `solved`, and on first render with no cursor.

**Do not.** Read or compare `scrollLeft` values by sign. Add `scrollIntoView` calls to the cell components (that would also fire on taps).

**Accept.**
- e2e on a 20×15 board at 360×640: tab-less typing through a word, `jumpWord` to a far clue (prev/next) and arrow keys each leave the cursor cell inside the viewport and not under the clue bar. A tap on a visible cell moves the view by at most 1px (the existing test). With `emulateMedia({ reducedMotion: 'reduce' })` the move is immediate.
- A simulated remote update (the existing realtime stub) does not change scroll positions.
- Works with `dir="rtl"`: check a cell in column 0 and in the last column.

---

## Z5. Keyboard-aware viewport

**Goal.** The on-screen keyboard never covers the active cell or the clue bar.

**Depends on.** Z4.

**Do.**
1. Add `interactive-widget=resizes-content` to the viewport meta in `index.html`.
2. In the Z4 function, take the bottom edge from `window.visualViewport` (height minus `offsetTop`) when it exists, otherwise the window height. Re-run the check on `visualViewport` `resize` while the hidden input is focused.
3. Make sure the sticky clue bar stays reachable when the keyboard is open (it is sticky at the top; confirm it is not pushed off screen).

**Do not.** Use the VirtualKeyboard API (not Baseline). Add a custom keyboard (separate decision).

**Accept.**
- e2e can only simulate this: emulate a small viewport height (for example 360×320) and check the cursor cell is visible and above the bottom edge after typing. State clearly in the report that real iOS Safari and Android Chrome were **not** tested, and list what the owner should check by hand (keyboard open, portrait and landscape).

---

## Z6. Overview map

**Goal.** A small map of the whole board with the visible part marked, so players on big boards know where they are and can jump.

**Depends on.** Z4.

**Do.**
1. New component `src/components/OverviewMap.jsx`, props in only: `board`, `analysis`, `filled`, `viewport` (visible rect as fractions of the board) and `onJump(fx, fy)`. Pure rendering; no Supabase calls.
2. Draw it with CSS grid or a single inline SVG, `dir="rtl"`, with cells coloured block / empty / answer / filled using existing tokens. Memoise so a remote letter repaints cheaply; throttle viewport updates with `requestAnimationFrame`.
3. In `SessionPage.jsx` compute the visible rect from the scroll container and window (scroll and resize listeners, passive) and show the map only when the board overflows. A tap or drag calls `onJump`, which scrolls with `scrollBy` using rect differences (RTL-safe).
4. `aria-hidden="true"`; everything it does is also possible with the Z2 buttons and Z4 follow-the-cursor.

**Do not.** Show other players' cursors. Make it the only way to reach any area.

**Accept.**
- e2e: hidden on a small board at 1200px, visible on 20×15 at 360px; tapping its far corner brings the far corner cell into view; the marked rectangle moves when the grid scrolls; axe clean; no horizontal page scroll at 320px.
- Unit test for the fraction/jump maths, including a mirrored (RTL) case.

---

## Z7. Pinch to zoom (final)

**Goal.** Two-finger pinch on the grid changes the zoom level on touch screens.

**Depends on.** Z2, Z4, Z5. Do this last: it is the riskiest piece and the buttons already cover the need.

**Do.**
1. A hook (for example `usePinchZoom`) using pointer events with two active pointers on `.sv-frame`; set `touch-action: none` there only (a one-finger drag must still scroll `.sv-scroll`, so use `pan-x pan-y` on the frame and handle just the two-pointer case, and verify one-finger scroll still works).
2. While pinching, apply a temporary `transform: scale()` on the grid wrapper for feedback; on release, remove it and set the nearest level from Z1, then keep the pinch centre in view with the Z4 logic.
3. Ignore pinches when the board is solved, and never start one from the hidden input or the toolbar.
4. Respect a movement threshold so a tap is not mistaken for a drag.

**Do not.** Keep the transform after release (text must be laid out crisply by CSS). Remove or hide the Z2 buttons. Swallow the page's own browser pinch outside the grid.

**Accept.**
- e2e with synthetic pointer events (two touches in Playwright, `page.touchscreen` is single-touch so dispatch `PointerEvent`s) shows: pinch out raises the level, pinch in lowers it, release leaves no transform, and a one-finger drag still scrolls.
- Report plainly what was not tested: real iOS Safari and Android Chrome behaviour, browser page-zoom interference, blur on Safari and Firefox. List them as manual checks for the owner.
