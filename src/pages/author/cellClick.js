// @ts-check
// What a click and F2 on a grid cell mean in the board editor. Pure: useEditorActions.js applies the decision.

import { cellKey, imageCells, isAdjacent, pictureAt } from '../../boardRender'
import { allowedNext } from '../../pathRules'
import { cluesAt, samePos } from './boardEdits'

/** @typedef {import('../../types.js').Draft} Draft */
/** @typedef {import('../../types.js').Placement} Placement */
/** @typedef {import('../../types.js').Pos} Pos */
/**
 * `closed` is true when the selected clue's path takes no more cells (useExtendPath.js).
 * @typedef {{ mode: 'cells' | 'clues', sel: number | null, closed: boolean }} EditorState
 */
/**
 * `patch` is the selected clue with its new path; `refuse` carries the key of the message to show.
 * @typedef {{ type: 'none' } | { type: 'toggle' } | { type: 'select', index: number }
 *   | { type: 'patch', placement: Placement } | { type: 'refuse', key: 'pathTurn' } | { type: 'add' }} Decision
 */

/**
 * The keys of the cells the selected clue's path may go to next.
 * @param {Placement | null} selected
 * @param {boolean} closed
 * @returns {Set<string>}
 */
export function nextCells(selected, closed) {
  if (!selected || closed) return new Set()
  // A picture's path may start beside any of its cells.
  const starts =
    selected.pictureAt && selected.path.length === 0 ? imageCells(selected.pictureAt) : [selected.clueCellPos]
  return new Set(starts.flatMap((from) => allowedNext(from, selected.path)).map((q) => cellKey(q.r, q.c)))
}

/** @param {Draft} draft @param {Pos} cell @returns {Decision} */
function cellsClick(draft, { r, c }) {
  // A picture needs its four cells open; blocking one would only break it.
  if (pictureAt(draft.placements, r, c) && draft.cells[r][c].role !== 'block') return { type: 'none' }
  return { type: 'toggle' }
}

/**
 * What the click does to the selected clue's path, or null where it is not about the path. `free` is a cell that
 * holds no clue and no picture.
 * @param {Placement} selected
 * @param {boolean} closed
 * @param {Pos} cell
 * @param {boolean} free
 * @returns {Decision | null}
 */
function pathClick(selected, closed, cell, free) {
  const { path, pictureAt: picture } = selected
  // A picture's path may start beside any of its cells.
  if (picture && path.length === 0 && free) {
    const start = imageCells(picture).find((q) => isAdjacent(q, cell))
    if (start) return { type: 'patch', placement: { ...selected, clueCellPos: start, path: [cell] } }
  }
  const last = path[path.length - 1]
  if (last && samePos(last, cell)) return { type: 'patch', placement: { ...selected, path: path.slice(0, -1) } }
  const from = last ?? selected.clueCellPos
  if (closed || !free || !isAdjacent(from, cell) || path.some((q) => samePos(q, cell))) return null
  if (!nextCells(selected, closed).has(cellKey(cell.r, cell.c))) return { type: 'refuse', key: 'pathTurn' }
  return { type: 'patch', placement: { ...selected, path: [...path, cell] } }
}

/** @param {Draft} draft @param {EditorState} state @param {Pos} cell @returns {Decision} */
function cluesClick(draft, { sel, closed }, cell) {
  const { r, c } = cell
  if (draft.cells[r][c].role === 'block') return { type: 'none' }

  const image = pictureAt(draft.placements, r, c)
  if (image) return { type: 'select', index: draft.placements.indexOf(image.placement) }

  const here = cluesAt(draft, r, c)
  const selected = sel != null ? draft.placements[sel] : null
  const onPath = selected && pathClick(selected, closed, cell, here.length === 0)
  if (onPath) return onPath

  if (here.length > 0) return { type: 'select', index: here.length > 1 && here[0] === sel ? here[1] : here[0] }
  const taken = draft.placements.some((p) => p.path.some((q) => samePos(q, cell)))
  return taken ? { type: 'none' } : { type: 'add' }
}

/** @param {Draft} draft @param {EditorState} state @param {Pos} cell @returns {Decision} */
export const clickDecision = (draft, state, cell) =>
  state.mode === 'cells' ? cellsClick(draft, cell) : cluesClick(draft, state, cell)

/**
 * Whose fields F2 goes to: a clue in this cell (the selected one if it is there), or else the selected one.
 * @param {Draft} draft
 * @param {number | null} sel
 * @param {Pos} cell
 * @returns {number | null}
 */
export function editTarget(draft, sel, { r, c }) {
  const image = pictureAt(draft.placements, r, c)
  const here = image ? [draft.placements.indexOf(image.placement)] : cluesAt(draft, r, c)
  return here.length === 0 || (sel != null && here.includes(sel)) ? sel : here[0]
}
