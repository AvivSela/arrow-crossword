// @ts-check
// Where a clue goes when it is moved, and what happens to its answer path. Pure.

import { cellKey, imageCells, isAdjacent } from '../../boardRender'
import { pathShapeOk } from '../../pathRules'
import { pictureFits } from './pictureArea'
import { restoreProblems } from './restoreFit'

/**
 * Placement `index` with its clue cell at `to`; a picture moves by the same offset. Its path stays where it is if it
 * can still start there (only the arrow changes), or else moves with the clue. Where it fits neither way it is
 * cleared and `clearsPath` is set. `refused` says why the clue cannot go there at all: a name from restoreProblems,
 * or `noRoom` for a picture.
 * @param {import('../../types.js').Draft} draft
 * @param {number} index
 * @param {import('../../types.js').Pos} to
 * @returns {{ placement: import('../../types.js').Placement, clearsPath?: boolean } | { refused: string }}
 */
export function planMove(draft, index, to) {
  const placement = draft.placements[index]
  const { clueCellPos: from, path, pictureAt } = placement
  const rest = { ...draft, placements: draft.placements.filter((_, i) => i !== index) }
  const shift = (/** @type {import('../../types.js').Pos} */ q) => ({ r: q.r + to.r - from.r, c: q.c + to.c - from.c })
  const area = pictureAt && shift(pictureAt)

  if (area) {
    if (!pictureFits(draft, area, index)) return { refused: 'noRoom' }
  } else {
    const [problem] = restoreProblems(rest, { ...placement, clueCellPos: to, path: [] })
    if (problem) return { refused: problem.split(':')[0] }
  }

  const moved = { ...placement, clueCellPos: to, ...(area && { pictureAt: area }) }
  if (path.length === 0) return { placement: moved }
  const own = new Set((area ? imageCells(area) : [to]).map((q) => cellKey(q.r, q.c)))
  if (isAdjacent(to, path[0]) && pathShapeOk(to, path) && !path.some((q) => own.has(cellKey(q.r, q.c))))
    return { placement: moved }

  const shifted = { ...placement, clueCellPos: to, path: path.map(shift), pictureAt: undefined }
  return restoreProblems(rest, shifted).length === 0
    ? { placement: { ...moved, path: shifted.path } }
    : { placement: { ...moved, path: [] }, clearsPath: true }
}
