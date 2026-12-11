// Where a picture can go. Pure.

import { cellKey, imageCells, MAX_IMAGES } from '../../boardRender'

// The cells a new picture must not cover: answer paths, clue cells and other pictures.
function takenCells({ placements, images = [] }) {
  return new Set(
    [...placements.flatMap((p) => [p.clueCellPos, ...p.path]), ...images.flatMap(imageCells)].map((q) =>
      cellKey(q.r, q.c)
    )
  )
}

/**
 * The top-left cell of a free area for a new picture that covers (r, c), or null. The cell itself is tried
 * as the top-left one first.
 * @param {import('../../types.js').Draft} draft
 * @param {number} r
 * @param {number} c
 */
export function pictureArea(draft, r, c) {
  if ((draft.images?.length ?? 0) >= MAX_IMAGES) return null
  const taken = takenCells(draft)
  const free = (q) => draft.cells[q.r]?.[q.c]?.role === 'open' && !taken.has(cellKey(q.r, q.c))
  const anchors = [
    { r, c },
    { r, c: c - 1 },
    { r: r - 1, c },
    { r: r - 1, c: c - 1 },
  ]
  return anchors.find((anchor) => imageCells(anchor).every(free)) ?? null
}
