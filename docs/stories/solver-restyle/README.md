# Solver restyle: story-by-story plan

Companion to the approved plan (`pasted-content-id-9282-plan-do-distributed-hare.md`). It covers only what that plan does not already settle. Visual changes only. Do not touch game logic, `supabase.*` calls, presence, `analyzeBoard`/`getCellInfo`/`layoutClues`, the hidden `SENTINEL` input, `boardSql.js`, `validateBoard.js` or `boardDrafts.js`.

Use the Hebrew strings already in the code: `פתרתם!`, `שחקו שוב`, `חזרה לחידות`, `הצג את הלוח`. The brief pasted them reversed.

## Contradictions between the plan and the code

1. **Derived tokens on `:root` won't follow `--section`.** `--clue-tint: color-mix(… var(--section) …)` declared on `:root` is resolved there, so descendants inherit the `:root` value and ignore a `--section` set on `.sv-page`. Declare `--clue-tint` and `--clue-active` under `:root, .sv-page { … }`. The other derived tokens don't depend on `--section` and stay on `:root`.
2. **A cursor `z-index` would hide the arrowhead.** The arrow is 12px tall and starts on the border, so its head sits inside `path[0]`, which is usually where the cursor starts. A cursor cell with `z-index` ≥ 2 paints its fill over the head. Give the cursor cell no `z-index`, and draw the ring as an inset `box-shadow: inset 0 0 0 3px var(--tomato), inset 0 0 0 4px var(--ink)`.
3. **Fonts won't appear in the Network tab at S1.** `unicode-range` faces download only once a rule uses the family. At S1, verify only the CSS request. Record the Frank Ruhl woff2 sizes at S2 and the Suez One sizes at S4.
4. **Heebo 600 isn't loaded.** `index.html` has 400/500/700. Use `Heebo:wght@400;500;600;700`.
5. **`Arrow.jsx` is shared with `BoardEditor.jsx`, and the new grid uses a 1px gap instead of cell borders.** `BORDER_POINT` (±1px) was tuned for per-cell borders; with a 1px gap the border midpoint is ±0.5px. Add an optional `inset` prop to `Arrow` with default 1 (the editor is unchanged); the solver passes `inset={0.5}`. Confirm with a screenshot at S3.
6. **The 1px gap makes real cells narrower than `100cqw / cols`.** Real width is `(W - (cols-1)) / cols`. Define it once as `--cell: calc((100cqw - (var(--cols) - 1) * 1px) / var(--cols))` on `.sv-grid` and have the letter and clue `fontSize` read `var(--cell)`, replacing the JS `cellSize` const (see contradiction 10). The hidden-input position math must use the same size (see S2 verify).
7. **The arrow `svg` has `zIndex: 1` inside the clue cell.** The head is only guaranteed visible if no cell creates a stacking context. `.sv-cell` must not have `z-index`, `transform`, `opacity` < 1, `filter` or `isolation`. `position: relative` without `z-index` is fine. `.is-wrong::after` is absolutely positioned with no `z-index`.
8. **A 9px clue floor clips more.** The clue `div` is `overflow: hidden` and there is no other place that shows the full clue. At 15×15 on a 360px screen a cell is about 21px. Do it as specified, and note the clipping in the S2 report.
9. **Frame `box-sizing`.** Without `box-sizing: border-box`, the new 4px border overflows by 8px at 360px.
10. **`--cell` can't be defined on the frame itself.** `cqw` on the container element resolves against its ancestor container. Define it on `.sv-grid` instead, which is a descendant of the `container-type` frame, so `cqw` resolves against the frame. Cells and clue halves then read `var(--cell)` and the per-cell inline `fontSize` calcs go away.
11. **Letter metrics.** Pencil letters are `fontWeight: 300` today, but Frank Ruhl 300 isn't loaded, so use 400. Set `line-height: 1` on `.sv-letter` and `.sv-pencil` only (not every cell), because Frank Ruhl's metrics sit high when centred.
12. **No 15×15 board exists.** Check the hidden-input position on the existing boards at a 360px and a 1200px viewport first. Only if the input drifts from the cursor cell at the last column or row, write a 15×15 SQL fixture, validate it with `validate-board.mjs`, and have the user run it (unpublish it afterwards).

## Decisions the plan left open

- **Empty cells** (on no path) get `--paper` fill. Transparent would show the ink frame, which is hard to tell from navy blocks.
- **Fill priority** is `.sv-cell--answer` < `.is-word` < `.is-cursor` < `.is-right` < `.is-wrong`, resolved by CSS source order at equal specificity. Right and wrong never coexist.
- **Class joining** uses one shared helper, new `src/cx.js`: `export const cx = (...a) => a.filter(Boolean).join(' ')`. Every restyled component imports it; none redefine it.
- **Shared component rules.** `.sv-btn` is written once in S4 and already link-safe (`display: flex; align-items: center; justify-content: center; box-sizing: border-box; text-decoration: none; color: inherit`, same on `:visited`), so S5 and S6 only apply the class. `.sv-menu` also styles the check/reveal popover, not just `SessionMenu`. `.sv-menu` and `.sv-card` share one rule (paper-light, 2px ink border, hard shadow) with the shadow size taken from a token.
- **Constraints stated once.** The "don't touch" list at the top and the stacking rule in contradiction 7 apply to every story; stories don't restate them.
- **Toolbar** is two row divs inside the outer `position: relative` toolbar. Row 1: my chip, the other players' chips (`PlayerChips`, flex-wrap, so `+N` stays inline) and Invite. Row 2: pencil, בדיקה, חשיפה, ⋯. This reorders JSX so tab order equals visual order. It is always two rows. The clash `notice` stays a separate `role="status"` line directly below the toolbar, outside both rows.
- **Header** (S4) is the one piece of new content in an otherwise visual-only plan. The title is `board.title`; if it is empty or whitespace, render no `.sv-header` at all (and the rows×cols rule alone). Long titles wrap (`overflow-wrap: anywhere`).

## Rules for every story

- One commit on main per story, after `npm run build` passes (project conventions in `CLAUDE.md` apply).
- Keep existing Hebrew and English strings.
- Stop after each story and report the verification results.
- Run `npm run test:e2e` at S3 and again after S6.
- Check 360px (no horizontal scroll, rects inside the viewport) at S4; the multi-browser sync check (a fill and a Check reach another browser within about 2s) once, at S5. No story changes sync code.

## S1: Tokens and fonts

- **Files:** new `src/styles/tokens.css`; `src/main.jsx` (add `import './styles/tokens.css'` above `App`); `index.html`.
- **Tokens** (custom properties only, no element selectors):
  - Palette: `--paper --paper-light --ink --ink-soft --navy --tomato --sunshine --teal --sky --pink --pencil`.
  - Default section: `--section: var(--teal)`, `--section-ink: var(--paper-light)`.
  - Derived: `--wrong-tint` (tomato 28%), `--right-tint` (teal 35%), `--shadow: 4px 4px 0 var(--ink)`, `--pencil-text: #5A6866`, `--tomato-deep: #B8321C`.
  - Under `:root, .sv-page`: `--clue-tint` (section 25% over paper-light) and `--clue-active` (section 45%).
  - Shadows: also `--shadow-sm: 2px 2px 0 var(--ink)` (chips) and `--shadow-lg: 8px 8px 0 var(--ink)` (overlay card) so no story hard-codes a shadow.
- **Font link:** edit the existing Heebo `<link>` in `index.html` in place (it already loads 400/500/700; don't add a second Heebo request) to `family=Frank+Ruhl+Libre:wght@400;700&family=Heebo:wght@400;500;600;700&family=Suez+One&display=swap`. Ensure `preconnect` hints for `fonts.googleapis.com` and `fonts.gstatic.com` exist. Grep for Heebo 500 and Frank Ruhl 700 usage in the new CSS at the end of S4 and drop any unused weight. Keep the existing `body{margin:0;font-family:'Heebo'}` rule where it is.
- **Risk:** a global rule leaking into Home or `/author`.
- **Verify:**
  - `npm run build`.
  - Home, Landing and `/author` look identical.
  - The CSS request returns 200 with all three families. Note its size.

## S2: Page, frame and grid cells

- **Files:** new `src/sectionColor.js`; new `src/solver.css`; `src/SessionPage.jsx`.
- **`sectionFor(board)`:**
  - Returns `{ name, color, ink, shadow }`.
  - Reads `board.section` if it is a known key, otherwise hashes `board.id` into [teal, sky, pink].
  - Teal: ink `var(--paper-light)`, shadow `3px 3px 0 var(--navy)`. Sky and pink: ink `var(--ink)`, shadow `none`.
  - Call it after the early returns. Set `--section`, `--section-ink` and `--title-shadow` inline on `.sv-page`.
- **Body paper:** a `useLayoutEffect` that adds `sv-body` to `document.body` and removes it in the cleanup (idempotent, so StrictMode's double invoke is safe). Place it above the early returns at line 157 so the hook order stays fixed and it also covers the loading, error and not-found screens, which are not wrapped in `.sv-page`. `body.sv-body { background: var(--paper) }`.
- **Classes:** `.sv-page`, `.sv-page--solved`, `.sv-frame`, `.sv-grid`, `.sv-cell`, `--block|clue|answer|empty`, `.is-word`, `.is-cursor`, `.is-right`, `.is-wrong`, `.sv-clue`, `.sv-clue--active`, `.sv-letter`, `.sv-pencil`.
- **Styles:**
  - `.sv-page`: `min-height: 100dvh; padding: 12px; overflow-x: clip`. Use `clip`, not `hidden`, so `scrollIntoView` still works.
  - `.sv-frame`: `box-sizing: border-box`, 4px ink border, `outline: 2px solid var(--ink); outline-offset: 3px`, `box-shadow: var(--shadow)`. Keep `containerType`, `touchAction`, `userSelect` and `position: relative`.
  - `.sv-grid`: `display: grid; gap: 1px; direction: rtl; background: var(--ink)`. The ink background showing through the gap is what draws the grid lines. Keep the column template inline.
  - `.sv-cell`: `aspect-ratio: 1; min-width: 0; line-height: 1; position: relative`. No `z-index`, `transform`, `opacity`, `filter` or `isolation` (contradiction 7).
  - Split halves: 1px ink divider (`border-top` or `border-left`) for `i > 0`.
  - `.is-wrong::after` stripe: `inset: auto 12% 10%`, height `max(2px, 12%)`, 135deg repeating gradient in `--tomato-deep`. Scale it with the cell, since the fixed 6/7/5px values overflow a 21px cell.
- **JSX:**
  - Remove `BORDER`, `COLORS` and the cells' inline borders and backgrounds.
  - Keep inline only `--cols` and `gridTemplateColumns`. Letter and clue font sizes move to `solver.css` as `calc(var(--cell) * k)` (clue floor `max(9px, …)`), using `--cell` from contradiction 6.
  - `.sv-page` absorbs the current wrapper's inline flex, gap, `minHeight` and `boxSizing`; delete those inline styles instead of layering on top.
  - `inset={0.5}` on `Arrow` is passed in S3, with the prop.
  - Derive classes from `isCursor`, `checked[cellId]`, `flash[cellId]`, `activePathKeys.has(cellId)`, `active?.pid === clue.placement.id`.
  - Don't touch the hidden `<input>`.
- **Risks:**
  - Input drift is gone once `cellSize` accounts for the gap; the verify step below confirms it.
  - Never put `overflow: hidden` or `transform` on `.sv-frame`.
- **Verify:**
  - `npm run build`.
  - Walk every state: pen, pencil (Alt+P), Check wrong, Check right, cursor on a wrong cell, cursor on a crossing, solved (inert).
  - Grid lines are visible, 1px, in ink colour, between every pair of cells, including empty cells.
  - With the cursor on `path[0]` of a clue, the (still old) arrowhead is fully visible over the cursor ring. If not, fix the stacking before committing.
  - Navigate solver → Home: `document.body.classList` has no `sv-body` and Home's background is unchanged. The loading and not-found screens (e.g. an unknown session id) show the paper background with no white flash.
  - Compare `input.getBoundingClientRect()` with the cursor cell's rect at the first and last column and row (tolerance 1px), per contradiction 12.
  - Typing, Alt+P, Check and Reveal behave as before.
  - Record the Frank Ruhl woff2 sizes (contradiction 3).

## S3: Arrows

- **File:** `src/Arrow.jsx`. Replace both `#1a1a1a` with `currentColor`, and add `color: 'var(--ink)'` to the `<svg>` style. No change to `matrix`, `ox`/`oy` or slot logic.
- **`BORDER_POINT`:** add the optional `inset` prop (default 1) per contradiction 5, and pass `inset={0.5}` from `SessionPage.jsx`. `BoardEditor.jsx` is untouched.
- **`z-index`:** per contradictions 2 and 7; the arrowhead-under-cursor check was done at S2, so S3 only repeats it once after the recolour.
- **Verify:**
  - `board-3` (two-clue cell, bent arrows): all four directions, both slots, side and stacked.
  - The arrow tail sits on the border midpoint with the 0.5px inset (zoom screenshot at 15 columns and at 5).
  - `/author/local` still renders arrows.
  - `npm run test:e2e` passes.
  - Before-and-after screenshots, including the arrowhead on a cursor cell after the recolour.

## S4: Chrome

- **Files:** `SessionPage.jsx` (toolbar JSX, popover), `InviteButton.jsx`, `SessionMenu.jsx`, `solver.css`.
- **Classes:**
  - `.sv-header` and `.sv-title` (`h1`, text from `board.title`, omitted when empty): Suez One, `clamp(24px, 6vw, 40px)`, `background: var(--section)`, `color: var(--section-ink)`, `rotate(-1.5deg)`, `text-shadow: var(--title-shadow)`, `box-shadow: 6px 6px 0 var(--ink)`, `text-wrap: balance`, `overflow-wrap: anywhere`, `max-width: calc(100% - 12px)` (leaves room for the rotated corners and the shadow).
  - `.sv-rule`: `border-block: 3px double var(--ink)`, containing `<bdi dir="ltr">{rows}×{cols}</bdi>` only.
  - `.sv-toolbar`, `.sv-toolbar-row`.
  - `.sv-btn` (link-safe, see "Shared component rules"): 2px ink border, `var(--shadow)`, `min-height: 44px`, Heebo 600. Variants: `--primary` (sunshine, Invite only), `--danger` (`--tomato-deep`, paper-light text, for `חשוף`), `.sv-btn--copied` (`--right-tint`). States: `[aria-pressed="true"]` (navy fill, paper-light text, flat shadow), `:active` (`translate(4px, 4px)`, no shadow), `:disabled`, `:focus-visible` (3px navy outline, 2px offset).
  - `.sv-menu` and `.sv-menuitem`: paper-light, 2px ink border, hard shadow, no radius, no blur. Hover and focus-visible in sunshine.
- **Remove:** `TOOL_BUTTON`, the popover's inline styles (the popover takes `.sv-menu`), `SessionMenu`'s `item` const and its blur `boxShadow`. The `<Link role="menuitem">` takes `.sv-menuitem`.
- **Risks:**
  - Keep the row divs non-positioned so the check/reveal popover stays anchored to the outer toolbar.
  - `SessionMenu`'s dropdown anchors to its own wrapper (`top: 100%`), so with ⋯ in row 2 it opens under row 2. Align it to the wrapper's inline-end edge instead of `left: 50%` / `translateX(-50%)`, and give `.sv-menu` `max-width: calc(100vw - 24px)` so it can't overflow at 360px (the page's `overflow-x: clip` would crop it silently).
  - Keep `onMouseDown={keepFocus}` on every toolbar button.
- **Short viewport:** `@media (max-height: 560px)` shrinks the title and hides `.sv-rule`.
- **Verify:**
  - Tab reaches every control, each with a visible focus ring.
  - Pressing a button flattens its shadow.
  - 360px: no horizontal scroll, and the rotated tag doesn't overflow. `overflow-x: clip` hides overflow, so check numerically: the `.sv-title` bounding rect lies within `[0, innerWidth]`. Test an empty title, a short one and a 100-character one.
  - Both menus open and close, and at 360px the open ⋯ menu's rect lies fully inside the viewport.
  - Roster chips and the clash notice show in the toolbar's row 1 and below it respectively, with tab order equal to visual order.
  - The Reveal confirm works as before.
  - Copy-link shows the ✓ label and the teal tint.
  - On a phone via the LAN-IP URL with the soft keyboard open, the cursor cell stays visible.

## S5: Player chips

- **File:** `PlayerBadge.jsx`, plus chip rules in `solver.css`.
- **Changes:**
  - `slotFor(clientId)`, pure and exported. Turn `colorFor` into it: keep its FNV mixing, hash the `clientId` instead of `norm(name)`, and change the final `% 360` to a lookup into `['sky','pink','sunshine','teal']`. A player's colour then depends on nobody else, so it never changes when others join, leave or reconnect, and every browser computes the same colour. Keep `norm` (still used for name clashes).
  - Delete `chipBase` and the inline `colorFor` backgrounds; chips are styled by `.sv-chip` only.
  - `usePlayers` returns `clientId` as one more field, so `PlayerBadge` and `PlayerChips` can call `slotFor`.
  - The rename form's input and buttons use `.sv-btn`. The error colour `#b00020` becomes `var(--tomato-deep)`.
- **Classes:** `.sv-chip` (pill, 2px ink border, `2px 2px 0 var(--ink)`, ink text, weight 600), `--sky|pink|sunshine|teal`, `.sv-chip--me` (44px-high button).
- **Risks:** don't change the `track` payload, the channel, `readOthers`, `resolve` or `rename`. Two players can share a colour (4 slots, hash-based); the name still distinguishes them. That is accepted in exchange for stable colours.
- **Verify:** three or more separate browser profiles on one session.
  - Each player's chip shows the same colour in every browser, and it does not change when another player joins, leaves or reloads.
  - Rename, the clash notice, the roster and `+N` behave as before.
  - A cell fill and a Check from one browser reach the others within about 2s.

## S6: Solved overlay and stamp

- **File:** `SolvedOverlay.jsx`, plus rules in `solver.css`.
- **Classes:**
  - `.sv-overlay`: `background: color-mix(in srgb, var(--ink) 60%, transparent)`.
  - `.sv-card`: shares the `.sv-menu` rule, with a 4px border and `var(--shadow-lg)`.
  - `.sv-stamp` on the existing `<h2 id="solved-title">`: Suez One 34px, tomato text and 4px border, `rotate(-6deg)`, 200ms scale-in. Disable the animation under `prefers-reduced-motion: reduce`.
  - `.sv-confetti`: three or four static pink, sunshine and teal squares, `aria-hidden`.
- **Buttons:** `.sv-btn` on all three (it is already link-safe). `שחקו שוב` is `--primary`, the other two are secondary. Inside the overlay's flex column give the buttons and the `<Link>` `width: 100%` so all three match.
- **Risks:**
  - Keep the `ref={firstRef}` button (`הצג את הלוח`) first in the DOM, so focus lands there as today.
  - Keep the Esc listener.
  - Keep the English "Couldn't start a session…" string.
- **Verify:**
  - Solve a board: focus is on the first button, Esc dismisses, `שחקו שוב` creates a new session.
  - With reduced motion requested, the stamp doesn't animate.
  - After dismissing, the grid is inert and the `פתרתם! ✓` line shows.
