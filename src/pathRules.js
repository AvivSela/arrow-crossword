// @ts-check
// Which cells an answer path may take next. A clue cell draws one arrow, straight or bent
// once, so the first leg is one cell long: a path is straight, or turns once, right after
// its first cell. Pure and total: malformed input gives an answer, never an exception.

/** @typedef {import('./types.js').Pos} Pos */

/** @param {Pos} a @param {Pos} b */
const same = (a, b) => a.r === b.r && a.c === b.c

/**
 * The cells that may come after `path` for a clue at `clueCellPos`.
 * @param {Pos} clueCellPos
 * @param {Pos[]} path
 * @returns {Pos[]}
 */
export function allowedNext(clueCellPos, path) {
  const last = path[path.length - 1] ?? clueCellPos
  const at = (/** @type {number} */ dr, /** @type {number} */ dc) => ({ r: last.r + dr, c: last.c + dc })
  if (path.length === 0) return [at(-1, 0), at(1, 0), at(0, -1), at(0, 1)]

  const entry = { dr: path[0].r - clueCellPos.r, dc: path[0].c - clueCellPos.c }
  if (path.length === 1) {
    // Straight on, or either side of the entry direction.
    return [at(entry.dr, entry.dc), at(entry.dc, entry.dr), at(-entry.dc, -entry.dr)]
  }
  const prev = path[path.length - 2]
  return [at(last.r - prev.r, last.c - prev.c)]
}

/**
 * Whether every cell of `path` was allowed at its turn.
 * @param {Pos} clueCellPos
 * @param {Pos[]} path
 */
export const pathShapeOk = (clueCellPos, path) =>
  path.every((cell, i) => allowedNext(clueCellPos, path.slice(0, i)).some((q) => same(q, cell)))
