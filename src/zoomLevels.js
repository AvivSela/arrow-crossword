// Solver zoom levels, smallest to largest. CSS owns the widths (`.sv-frame[data-zoom]` in solver.css).
export const ZOOM_LEVELS = ['fit', 'comfortable', 'large']
export const DEFAULT_ZOOM = 'comfortable'

// The level `step` places away (-1 smaller, +1 larger), stopping at the ends. Unknown input gives the default.
export function stepZoom(level, step) {
  const i = ZOOM_LEVELS.indexOf(level)
  if (i < 0) return DEFAULT_ZOOM
  return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, Math.max(0, i + step))]
}
