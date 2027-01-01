// @ts-check
// What stands in the way of putting a placement back on the board as it was. Pure.

import { cellKey, imageCells, MAX_CLUES_PER_CELL, MAX_IMAGES, pictures } from '../../boardRender'

/** @param {import('../../types.js').Pos[]} cells */
const keys = (cells) => new Set(cells.map((q) => cellKey(q.r, q.c)))

/**
 * One name per failed condition and cell, so that an undo offer can ignore what was already wrong when it was made.
 * @param {import('../../types.js').Draft} draft the board without the placement
 * @param {import('../../types.js').Placement} placement
 * @returns {string[]}
 */
export function restoreProblems(draft, placement) {
  const others = draft.placements
  const clueCells = keys(others.map((p) => p.clueCellPos))
  const pathCells = keys(others.flatMap((p) => p.path))
  const covered = keys(pictures(others).flatMap(imageCells))
  /** @type {string[]} */
  const problems = []
  const need = (
    /** @type {boolean} */ ok,
    /** @type {string} */ what,
    /** @type {import('../../types.js').Pos} */ { r, c }
  ) => {
    if (!ok) problems.push(`${what}:${cellKey(r, c)}`)
  }
  const open = (/** @type {import('../../types.js').Pos} */ q) =>
    need(draft.cells[q.r]?.[q.c]?.role === 'open', 'blocked', q)

  const { clueCellPos, path, pictureAt } = placement
  const inCell = others.filter(
    (p) => cellKey(p.clueCellPos.r, p.clueCellPos.c) === cellKey(clueCellPos.r, clueCellPos.c)
  )
  open(clueCellPos)
  need(!pathCells.has(cellKey(clueCellPos.r, clueCellPos.c)), 'onPath', clueCellPos)
  need(!covered.has(cellKey(clueCellPos.r, clueCellPos.c)), 'underPicture', clueCellPos)
  need(inCell.length < MAX_CLUES_PER_CELL, 'full', clueCellPos)
  for (const q of path) {
    open(q)
    need(!clueCells.has(cellKey(q.r, q.c)), 'clue', q)
    need(!covered.has(cellKey(q.r, q.c)), 'underPicture', q)
  }
  if (pictureAt) {
    for (const q of imageCells(pictureAt)) {
      const key = cellKey(q.r, q.c)
      open(q)
      need(!clueCells.has(key) && !pathCells.has(key) && !covered.has(key), 'pictureTaken', q)
    }
    need(pictures(others).length < MAX_IMAGES, 'tooManyPictures', pictureAt)
  }
  return problems
}
