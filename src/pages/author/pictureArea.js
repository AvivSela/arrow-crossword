// @ts-check
// Where a picture can go. Pure.

import { cellKey, imageCells, MAX_IMAGES, pictures } from '../../boardRender'

// The cells a picture must not cover: the other clues with their paths and pictures.
/** @param {import('../../types.js').Placement[]} placements */
const takenCells = (placements) =>
  new Set(
    [...placements.flatMap((p) => [p.clueCellPos, ...p.path]), ...pictures(placements).flatMap(imageCells)].map((q) =>
      cellKey(q.r, q.c)
    )
  )

/**
 * Whether the picture of placement `index` can have its top-left cell at `anchor`. Its own clue cell and path
 * do not count: they move with it.
 * @param {import('../../types.js').Draft} draft
 * @param {import('../../types.js').Pos} anchor
 * @param {number} index
 */
export function pictureFits(draft, anchor, index) {
  const taken = takenCells(draft.placements.filter((_, i) => i !== index))
  return imageCells(anchor).every((q) => draft.cells[q.r]?.[q.c]?.role === 'open' && !taken.has(cellKey(q.r, q.c)))
}

/**
 * The top-left cell of a free area to give placement `index` a picture: one covering its clue cell and not its
 * path, or null. The clue cell itself is tried as the top-left one first.
 * @param {import('../../types.js').Draft} draft
 * @param {number} index
 */
export function pictureArea(draft, index) {
  const { clueCellPos, path } = draft.placements[index]
  if (pictures(draft.placements.filter((_, i) => i !== index)).length >= MAX_IMAGES) return null
  const { r, c } = clueCellPos
  const own = new Set(path.map((q) => cellKey(q.r, q.c)))
  const anchors = [
    { r, c },
    { r, c: c - 1 },
    { r: r - 1, c },
    { r: r - 1, c: c - 1 },
  ]
  return (
    anchors.find(
      (anchor) => pictureFits(draft, anchor, index) && !imageCells(anchor).some((q) => own.has(cellKey(q.r, q.c)))
    ) ?? null
  )
}
