// Where a picture can go. Pure.

import { cellKey, imageCells, MAX_IMAGES } from '../../boardRender'

// The cells a picture must not cover: answer paths, clue cells and other pictures. A picture being moved
// does not count, and nor does its own answer, which moves with it.
/** @param {import('../../types.js').Draft} draft @param {string} [moving] */
function takenCells({ placements, images = [] }, moving) {
  const isMoving = (i) => moving !== undefined && i.src === moving
  const own = new Set(
    images
      .filter(isMoving)
      .flatMap(imageCells)
      .map((q) => cellKey(q.r, q.c))
  )
  const others = placements.filter((p) => !own.has(cellKey(p.clueCellPos.r, p.clueCellPos.c)))
  return new Set(
    [
      ...others.flatMap((p) => [p.clueCellPos, ...p.path]),
      ...images.filter((i) => !isMoving(i)).flatMap(imageCells),
    ].map((q) => cellKey(q.r, q.c))
  )
}

/**
 * Whether a picture can have its top-left cell at `anchor`. `moving` is the src of the picture being moved.
 * @param {import('../../types.js').Draft} draft
 * @param {import('../../types.js').Pos} anchor
 * @param {string} [moving]
 */
export function pictureFits(draft, anchor, moving) {
  const taken = takenCells(draft, moving)
  return imageCells(anchor).every((q) => draft.cells[q.r]?.[q.c]?.role === 'open' && !taken.has(cellKey(q.r, q.c)))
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
  const anchors = [
    { r, c },
    { r, c: c - 1 },
    { r: r - 1, c },
    { r: r - 1, c: c - 1 },
  ]
  return anchors.find((anchor) => pictureFits(draft, anchor)) ?? null
}
