// @ts-check
// Where the cursor goes. Pure: everything it needs comes in as an argument.
import { cellKey } from './boardRender'

/** @typedef {import('./types.js').Placement} Placement */
/** @typedef {import('./types.js').Analysis} Analysis */
/** @typedef {{ placement: Placement, index: number }} Entry */
/** @typedef {{ pid: string, i: number }} Cursor */

/** The key of the word's ith square. @param {Placement} p @param {number} i */
export const keyAt = (p, i) => cellKey(p.path[i].r, p.path[i].c)

/**
 * The first square still to be typed: empty, or marked wrong by a Check. The first one when there is none.
 * @param {Placement} p @param {Record<string, string>} filled @param {Record<string, unknown>} checked
 */
export const firstToType = (p, filled, checked) =>
  Math.max(
    p.path.findIndex((_, i) => !filled[keyAt(p, i)] || checked[keyAt(p, i)]),
    0
  )

/**
 * The entry for a cell, in the word `pid` if it runs through it.
 * @param {Entry[]} entries @param {string | undefined} pid
 */
export const entryAt = (entries, pid) => entries.find((e) => e.placement.id === pid) || entries[0]

/**
 * The entry a tap picks: re-tapping the selected cell flips to the other word through it (crossings).
 * @param {Entry[]} entries @param {Cursor | null} active @param {boolean} onCursor
 */
export function entryForTap(entries, active, onCursor) {
  if (!onCursor || entries.length <= 1) return entryAt(entries, active?.pid)
  const at = entries.findIndex((e) => e.placement.id === active?.pid)
  return entries[(at + 1) % entries.length]
}

/**
 * The entries of the next answer cell from `from` in the direction [dr, dc]; nothing past the board's edge.
 * @param {{ rows: number, cols: number }} board @param {Analysis['pathCells']} pathCells
 * @param {import('./types.js').Pos} from @param {number[]} step
 */
export function nextCellEntries(board, pathCells, from, [dr, dc]) {
  let { r, c } = from
  for (;;) {
    r += dr
    c += dc
    if (r < 0 || c < 0 || r >= board.rows || c >= board.cols) return
    const entries = pathCells.get(cellKey(r, c))
    if (entries) return entries
  }
}

/**
 * The word `delta` clues on, wrapping around.
 * @param {Placement[]} list @param {Cursor | null} active @param {number} delta
 */
export function wordBy(list, active, delta) {
  const found = active ? list.findIndex((p) => p.id === active.pid) : -1
  const at = found >= 0 ? found : delta > 0 ? -1 : 0 // nothing selected: next is the first clue, previous the last
  return list[(at + delta + list.length) % list.length]
}

/**
 * Keys the Check/Reveal menus act on: the cursor cell, the whole active word or every answer cell.
 * @param {string} scope 'cell', 'word' or 'board'
 * @param {Analysis} analysis @param {Placement | null | undefined} p the active word @param {number | undefined} i
 */
export function keysInScope(scope, analysis, p, i) {
  if (scope === 'board') return [...analysis.pathCells.keys()]
  if (!p) return []
  return scope === 'cell' ? [keyAt(p, /** @type {number} */ (i))] : p.path.map((_, n) => keyAt(p, n))
}
