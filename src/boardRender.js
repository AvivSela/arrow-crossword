// Derived rendering logic per "Arrow Crossword — Board Design Spec.md":
// a cell's role (block / clue / answer) is never stored — it's computed
// from board.cells + board.placements on every render.

export function cellKey(r, c) {
  return `${r},${c}`
}

export function direction(from, to) {
  if (to.r < from.r) return 'up'
  if (to.r > from.r) return 'down'
  if (to.c < from.c) return 'left'
  return 'right'
}

export const ARROWS = { up: '↑', down: '↓', left: '←', right: '→' }

// direction() is pure path geometry (independent of how the board is drawn).
// The board itself renders RTL (CSS `direction: rtl` mirrors the grid), so
// the arrow glyph shown to the solver needs its left/right flipped to match.
export function displayArrow(dir, rtl) {
  if (rtl && dir === 'left') return ARROWS.right
  if (rtl && dir === 'right') return ARROWS.left
  return ARROWS[dir]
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
    const arrow = displayArrow(direction(clue.clueCellPos, clue.path[0]), rtl)
    return { type: 'clue', placement: clue, arrow }
  }

  const entries = analysis.pathCells.get(key)
  if (entries) return { type: 'answer', entries }

  return { type: 'empty' }
}
