// @ts-check
/**
 * @param {number} rows @param {number} cols @param {import('../../types.js').Cell[][]} [old]
 * @returns {import('../../types.js').Cell[][]}
 */
export const blankCells = (rows, cols, old = []) =>
  Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => old[r]?.[c] ?? { role: 'open' }))

// The cells a straight drag crosses after leaving `from`, ending on `to`: a fast pointer skips some.
/** @param {import('../../types.js').Pos} from @param {import('../../types.js').Pos} to */
export function cellsBetween(from, to) {
  const n = Math.max(Math.abs(to.r - from.r), Math.abs(to.c - from.c))
  return Array.from({ length: n }, (_, i) => ({
    r: from.r + Math.round(((to.r - from.r) * (i + 1)) / n),
    c: from.c + Math.round(((to.c - from.c) * (i + 1)) / n),
  }))
}
