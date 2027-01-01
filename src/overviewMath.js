// @ts-check
// Maths for the overview map. Everything is in physical (screen) rects, so a mirrored (RTL) grid needs
// no special case: the map is drawn mirrored the same way and its fractions are physical too.

/** @param {number} n */
const clamp01 = (n) => Math.min(1, Math.max(0, n))

// The part of `grid` that lies inside `vis`, as fractions of the grid: { x, y, w, h } (x, y from its left/top).
/**
 * @typedef {{ left: number, right: number, top: number, bottom: number }} Edges
 * @param {Edges & { width: number, height: number }} grid
 * @param {Edges} vis
 */
export function visibleFraction(grid, vis) {
  if (!grid.width || !grid.height) return null
  const left = Math.max(grid.left, vis.left)
  const right = Math.min(grid.right, vis.right)
  const top = Math.max(grid.top, vis.top)
  const bottom = Math.min(grid.bottom, vis.bottom)
  const x = clamp01((left - grid.left) / grid.width)
  const y = clamp01((top - grid.top) / grid.height)
  return {
    x,
    y,
    w: clamp01((Math.max(right, left) - grid.left) / grid.width - x),
    h: clamp01((Math.max(bottom, top) - grid.top) / grid.height - y),
  }
}

// True when part of the board is out of view (a little slack for rounding).
/** @param {{ w: number, h: number } | null | undefined} f */
export function overflows(f) {
  return !!f && (f.w < 0.99 || f.h < 0.99)
}

// How far to scroll (px, a delta) to put the board point at `fraction` in the middle of [visStart, visEnd].
/**
 * @param {number} fraction @param {number} gridStart @param {number} gridSize
 * @param {number} visStart @param {number} visEnd
 */
export function jumpDelta(fraction, gridStart, gridSize, visStart, visEnd) {
  return gridStart + clamp01(fraction) * gridSize - (visStart + visEnd) / 2
}
