// Derived rendering logic per "Arrow Crossword — Board Design Spec.md":
// a cell's role (block / clue / answer) is never stored — it's computed
// from board.cells + board.placements on every render.

export function cellKey(r, c) {
  return `${r},${c}`
}

export function direction(from, to) {
  const dr = to.r - from.r
  const dc = to.c - from.c

  // Adjacency isn't validated on write yet (see CLAUDE.md), so a bad
  // clueCellPos/path entry must fail loudly here rather than silently
  // picking a row-based direction that ignores a simultaneous column shift.
  if (Math.abs(dr) + Math.abs(dc) !== 1) {
    throw new Error(`direction(): expected orthogonally adjacent cells, got ${JSON.stringify(from)} -> ${JSON.stringify(to)}`)
  }

  if (dr < 0) return 'up'
  if (dr > 0) return 'down'
  if (dc < 0) return 'left'
  return 'right'
}

export const ARROWS = { up: '↑', down: '↓', left: '←', right: '→' }

// direction() is pure path geometry (independent of how the board is drawn).
// The board itself renders RTL (CSS `direction: rtl` mirrors the grid), so
// the arrow shown to the solver needs its left/right flipped to match.
export function displayArrow(dir, rtl) {
  if (rtl && dir === 'left') return 'right'
  if (rtl && dir === 'right') return 'left'
  return dir
}

// One pass over all placements, building lookup maps keyed by "r,c" so
// getCellInfo doesn't rescan every placement for every cell.
export function analyzeBoard(board) {
  const clueCells = new Map() // key -> placement
  const pathCells = new Map() // key -> [{ placement, index }] (>1 entry = crossing)

  for (const placement of board.placements) {
    const { r, c } = placement.clueCellPos
    clueCells.set(cellKey(r, c), placement)

    placement.path.forEach((cell, index) => {
      const key = cellKey(cell.r, cell.c)
      const entries = pathCells.get(key) || []
      entries.push({ placement, index })
      pathCells.set(key, entries)
    })
  }

  return { clueCells, pathCells }
}

export function getCellInfo(board, analysis, r, c, { rtl = false } = {}) {
  if (board.cells[r][c].role === 'block') return { type: 'block' }

  const key = cellKey(r, c)

  const clue = analysis.clueCells.get(key)
  if (clue) {
    const entry = direction(clue.clueCellPos, clue.path[0])
    const arrowDirection = displayArrow(entry, rtl)

    // A path that changes direction right after its first cell gets a bent
    // arrow (e.g. down-then-left). Like the entry direction, the turn is
    // derived from path geometry rather than stored.
    const next = clue.path.length > 1 ? direction(clue.path[0], clue.path[1]) : entry
    const turnDirection = next !== entry ? displayArrow(next, rtl) : null

    return { type: 'clue', placement: clue, arrowDirection, turnDirection }
  }

  const entries = analysis.pathCells.get(key)
  if (entries) return { type: 'answer', entries }

  return { type: 'empty' }
}
