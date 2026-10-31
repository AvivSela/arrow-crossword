// Derived rendering logic per "Arrow Crossword — Board Design Spec.md":
// a cell's role (block / clue / answer) is never stored — it's computed
// from board.cells + board.placements on every render.

export function cellKey(r, c) {
  return `${r},${c}`
}

export function isAdjacent(from, to) {
  return Math.abs(to.r - from.r) + Math.abs(to.c - from.c) === 1
}

/** @public Exported for the boardRender tests (Q8); knip would otherwise flag it. */
export function direction(from, to) {
  const dr = to.r - from.r
  const dc = to.c - from.c

  // Adjacency isn't validated on write yet (see CLAUDE.md), so a bad
  // clueCellPos/path entry must fail loudly here rather than silently
  // picking a row-based direction that ignores a simultaneous column shift.
  if (!isAdjacent(from, to)) {
    throw new Error(
      `direction(): expected orthogonally adjacent cells, got ${JSON.stringify(from)} -> ${JSON.stringify(to)}`
    )
  }

  if (dr < 0) return 'up'
  if (dr > 0) return 'down'
  if (dc < 0) return 'left'
  return 'right'
}

// A clue cell splits into stacked halves when it holds two clues.
export const MAX_CLUES_PER_CELL = 2

// Largest supported grid, per side.
export const MAX_SIZE = 21

// direction() is pure path geometry (independent of how the board is drawn).
// The board itself renders RTL (CSS `direction: rtl` mirrors the grid), so
// the arrow shown to the solver needs its left/right flipped to match.
/** @public Exported for the boardRender tests (Q8); knip would otherwise flag it. */
export function displayArrow(dir, rtl) {
  if (rtl && dir === 'left') return 'right'
  if (rtl && dir === 'right') return 'left'
  return dir
}

// One pass over all placements, building lookup maps keyed by "r,c" so
// getCellInfo doesn't rescan every placement for every cell.
export function analyzeBoard(board) {
  const clueCells = new Map() // key -> [placement] (2 entries = split clue cell)
  const pathCells = new Map() // key -> [{ placement, index }] (>1 entry = crossing)

  for (const placement of board.placements) {
    const { r, c } = placement.clueCellPos
    const key = cellKey(r, c)
    const clues = clueCells.get(key) || []
    // Not validated on write yet (see CLAUDE.md), so fail loudly here.
    if (clues.length >= MAX_CLUES_PER_CELL) {
      throw new Error(`analyzeBoard(): more than ${MAX_CLUES_PER_CELL} clues in cell ${key}`)
    }
    clues.push(placement)
    clueCells.set(key, clues)

    placement.path.forEach((cell, index) => {
      const key = cellKey(cell.r, cell.c)
      const entries = pathCells.get(key) || []
      entries.push({ placement, index })
      pathCells.set(key, entries)
    })
  }

  return { clueCells, pathCells }
}

// How a two-clue cell is divided, chosen so each clue's half sits next to its
// own arrow (otherwise a solver can't tell which clue points where):
// - both arrows leave the same top/bottom edge -> halves side by side, arrows
//   under/over their own half. The arrow bending left goes on the right, so
//   bends never cross the neighbouring arrow.
// - otherwise -> stacked; up-pointing clue on top, down-pointing at the
//   bottom, side-pointing ones keep array order in between.
// Returned clues are in physical order (top-to-bottom / left-to-right).
export function layoutClues(clues) {
  if (clues.length < 2) return { orientation: 'single', clues }

  const [a, b] = clues
  const vertical = (d) => d === 'up' || d === 'down'
  if (vertical(a.arrowDirection) && a.arrowDirection === b.arrowDirection) {
    const score = (x) => (x.turnDirection === 'left' ? 1 : x.turnDirection === 'right' ? -1 : 0)
    return { orientation: 'side', clues: [...clues].sort((x, y) => score(x) - score(y)) }
  }

  const rank = { up: 0, left: 1, right: 1, down: 2 }
  return { orientation: 'stacked', clues: [...clues].sort((x, y) => rank[x.arrowDirection] - rank[y.arrowDirection]) }
}

export function getCellInfo(board, analysis, r, c, { rtl = false } = {}) {
  if (board.cells[r][c].role === 'block') return { type: 'block' }

  const key = cellKey(r, c)

  const placements = analysis.clueCells.get(key)
  if (placements) {
    const clues = placements.map((placement) => {
      const entry = direction(placement.clueCellPos, placement.path[0])
      const arrowDirection = displayArrow(entry, rtl)

      // A path that changes direction right after its first cell gets a bent
      // arrow (e.g. down-then-left). Like the entry direction, the turn is
      // derived from path geometry rather than stored.
      const next = placement.path.length > 1 ? direction(placement.path[0], placement.path[1]) : entry
      const turnDirection = next !== entry ? displayArrow(next, rtl) : null

      return { placement, arrowDirection, turnDirection }
    })

    return { type: 'clue', clues }
  }

  const entries = analysis.pathCells.get(key)
  if (entries) return { type: 'answer', entries }

  return { type: 'empty' }
}

// Hebrew final forms are stored as their regular letters so a cell's value
// doesn't depend on where in the word it falls (or which word crosses it).
const FINALS = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' }

// Returns the regular Hebrew letter for a typed character, or null if it isn't one.
export function normalizeLetter(ch) {
  const l = FINALS[ch] || ch
  return l >= 'א' && l <= 'ת' ? l : null
}

// The letter a cell should hold, or null for a cell on no path. Crossing words
// agree (see validateBoard), so the first one is enough.
export function expectedLetter(analysis, key) {
  const entry = analysis.pathCells.get(key)?.[0]
  return entry ? normalizeLetter([...entry.placement.snapshot.answer][entry.index]) : null
}

// Every answer cell matches its placement's expected letter. Compared after
// normalizing both sides so answers containing final letters still match.
// Crossings need no special case: a shared cell has one stored value that is
// checked against each word through it.
export function isSolved(board, filled) {
  return board.placements.every(({ path, snapshot }) => {
    const answer = [...snapshot.answer]
    if (answer.length !== path.length) {
      console.error(`isSolved(): answer/path length mismatch for "${snapshot.answer}"`)
      return false
    }
    return path.every((cell, i) => filled[cellKey(cell.r, cell.c)] === normalizeLetter(answer[i]))
  })
}
