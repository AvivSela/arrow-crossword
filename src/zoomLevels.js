// @ts-check
// Zoom levels of the solver and the editor, smallest to largest. CSS owns the widths (`.sv-frame[data-zoom]` in
// solver.css, `.au-gridframe[data-zoom]` in author.css).
export const ZOOM_LEVELS = ['fit', 'comfortable', 'large']
export const DEFAULT_ZOOM = 'comfortable'

// The level `step` places away (-1 smaller, +1 larger), stopping at the ends. Unknown input gives the default.
/** @param {string} level @param {number} step */
export function stepZoom(level, step) {
  const i = ZOOM_LEVELS.indexOf(level)
  if (i < 0) return DEFAULT_ZOOM
  return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, Math.max(0, i + step))]
}

// localStorage key for the per-device level (one value for all boards, never sent to the server).
export const ZOOM_STORAGE_KEY = 'solver:zoom:v1'

// The editor's level is kept apart from the solver's.
export const EDITOR_ZOOM_STORAGE_KEY = 'author:zoom:v1'

// A stored value is used only if it is one of the known levels; anything else gives the default.
/** @param {string | null | undefined} raw */
export function parseZoom(raw) {
  return ZOOM_LEVELS.includes(/** @type {string} */ (raw)) ? /** @type {string} */ (raw) : DEFAULT_ZOOM
}

// How many levels a pinch moves: `ratio` is the finger distance now over the distance at the start.
// Each level is roughly 1.45x the one before, so a small pinch snaps back and a long one skips a level.
/** @param {number} ratio */
export function pinchSteps(ratio) {
  if (!(ratio > 0)) return 0
  return Math.round(Math.log(ratio) / Math.log(1.45)) || 0 // || 0 turns -0 into 0
}
