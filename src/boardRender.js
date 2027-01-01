// @ts-check
// Derived rendering logic per "docs/data-model.md":
// a cell's role (block / clue / answer) is never stored — it's computed
// from board.cells + board.placements on every render.

/** @param {number} r @param {number} c */
export function cellKey(r, c) {
  return `${r},${c}`
}

/** @param {import('./types.js').Pos} from @param {import('./types.js').Pos} to */
export function isAdjacent(from, to) {
  return Math.abs(to.r - from.r) + Math.abs(to.c - from.c) === 1
}

/**
 * @param {import('./types.js').Pos} from
 * @param {import('./types.js').Pos} to
 * @returns {import('./types.js').Direction}
 */
export function direction(from, to) {
  const dr = to.r - from.r
  const dc = to.c - from.c

  // Drafts aren't validated, so fail loudly: picking by row alone would hide a simultaneous column shift.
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

export const MAX_SIZE = 21

const IMAGE_SIZE = 2
export const MAX_IMAGES = 6

/** @param {import('./types.js').Pos} pos @returns {import('./types.js').Pos[]} */
export function imageCells({ r, c }) {
  return Array.from({ length: IMAGE_SIZE * IMAGE_SIZE }, (_, i) => ({
    r: r + Math.floor(i / IMAGE_SIZE),
    c: c + (i % IMAGE_SIZE),
  }))
}

/**
 * @param {import('./types.js').Placement[]} placements
 * @returns {import('./types.js').BoardImage[]}
 */
export function pictures(placements) {
  return placements.flatMap((placement) => {
    if (!placement.pictureAt) return []
    const { image, clue } = placement.snapshot
    const { r, c } = placement.pictureAt // nothing else from the stored object reaches the page
    return [{ r, c, src: image ?? '', ...(clue && { alt: clue }), placement }]
  })
}

/** @type {(placements: import('./types.js').Placement[], r: number, c: number) => import('./types.js').BoardImage | undefined} */
export const pictureAt = (placements, r, c) =>
  pictures(placements).find((image) => imageCells(image).some((q) => q.r === r && q.c === c))

// The grid is mirrored by CSS `direction: rtl`, so the shown arrow flips left/right; direction() stays logical.
/**
 * @param {import('./types.js').Direction} dir
 * @param {boolean} [rtl]
 * @returns {import('./types.js').Direction}
 */
export function displayArrow(dir, rtl) {
  if (rtl && dir === 'left') return 'right'
  if (rtl && dir === 'right') return 'left'
  return dir
}

// Built in one pass so getCellInfo doesn't rescan every placement for every cell.
/**
 * @param {{ placements: import('./types.js').Placement[] }} board
 * @returns {import('./types.js').Analysis}
 */
export function analyzeBoard(board) {
  /** @type {Map<string, import('./types.js').Placement[]>} */
  const clueCells = new Map()
  /** @type {Map<string, { placement: import('./types.js').Placement, index: number }[]>} */
  const pathCells = new Map()

  for (const placement of board.placements) {
    const { r, c } = placement.clueCellPos
    const key = cellKey(r, c)
    const clues = clueCells.get(key) || []
    // Drafts aren't validated, so fail loudly here.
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

  /** @type {Map<string, import('./types.js').BoardImage>} */
  const images = new Map()
  for (const image of pictures(board.placements)) {
    for (const cell of imageCells(image)) {
      const key = cellKey(cell.r, cell.c)
      if (images.has(key)) throw new Error(`analyzeBoard(): two images cover cell ${key}`)
      images.set(key, image)
    }
  }

  return { clueCells, pathCells, imageCells: images }
}

// Keeps each half by its own arrow: two off the same top/bottom edge go side by side (left-bending on the right, so
// bends don't cross), else stacked, up on top and down at the bottom. Returns top-to-bottom / left-to-right order.
/**
 * @param {import('./types.js').ClueInfo[]} clues
 * @returns {{ orientation: 'single' | 'side' | 'stacked', clues: import('./types.js').ClueInfo[] }}
 */
export function layoutClues(clues) {
  if (clues.length < 2) return { orientation: 'single', clues }

  const [a, b] = clues
  /** @param {string} d */
  const vertical = (d) => d === 'up' || d === 'down'
  if (vertical(a.arrowDirection) && a.arrowDirection === b.arrowDirection) {
    /** @param {import('./types.js').ClueInfo} x */
    const score = (x) => (x.turnDirection === 'left' ? 1 : x.turnDirection === 'right' ? -1 : 0)
    return { orientation: 'side', clues: [...clues].sort((x, y) => score(x) - score(y)) }
  }

  /** @type {Record<import('./types.js').Direction, number>} */
  const rank = { up: 0, left: 1, right: 1, down: 2 }
  return { orientation: 'stacked', clues: [...clues].sort((x, y) => rank[x.arrowDirection] - rank[y.arrowDirection]) }
}

/**
 * @param {import('./types.js').Placement} placement
 * @param {boolean} rtl
 * @returns {import('./types.js').ClueInfo}
 */
function clueInfo(placement, rtl) {
  const entry = direction(placement.clueCellPos, placement.path[0])
  const arrowDirection = displayArrow(entry, rtl)

  // Only a turn right after the first cell is drawn, as a bent arrow (ADR 0052).
  const next = placement.path.length > 1 ? direction(placement.path[0], placement.path[1]) : entry
  const turnDirection = next !== entry ? displayArrow(next, rtl) : null

  return { placement, arrowDirection, turnDirection }
}

/**
 * @param {{ cells: import('./types.js').Cell[][] }} board
 * @param {import('./types.js').Analysis} analysis
 * @param {number} r
 * @param {number} c
 * @param {{ rtl?: boolean }} [opts]
 * @returns {import('./types.js').CellInfo}
 */
export function getCellInfo(board, analysis, r, c, { rtl = false } = {}) {
  const key = cellKey(r, c)
  const image = analysis.imageCells.get(key)
  // A picture comes first: a block under it (the editor refuses one) must not tear it apart.
  if (!image && board.cells[r][c].role === 'block') return { type: 'block' }

  const clues = (analysis.clueCells.get(key) ?? []).map((placement) => clueInfo(placement, rtl))

  if (image) return { type: 'image', image, anchor: image.r === r && image.c === c, clues }

  if (clues.length > 0) return { type: 'clue', clues }

  const entries = analysis.pathCells.get(key)
  if (entries) return { type: 'answer', entries }

  return { type: 'empty' }
}

// Final letters are stored as regular ones, so a cell's value doesn't depend on which word crosses it.
/** @type {Record<string, string>} */
export const FINALS = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' }

// Answers may keep single spaces between words; only letters fill cells, so read them through answerLetters.
/** @param {string} answer */
export function normalizeAnswer(answer) {
  return answer.trim().replace(/\s+/g, ' ')
}

/** @param {string} answer @returns {string[]} */
export function answerLetters(answer) {
  return [...answer.replace(/\s/g, '')]
}

/** @param {string} answer @returns {number[]} */
export function wordLengths(answer) {
  return normalizeAnswer(answer)
    .split(' ')
    .map((word) => answerLetters(word).length)
}

/** @param {string} ch @returns {string | null} */
export function normalizeLetter(ch) {
  const l = FINALS[ch] || ch
  return l >= 'א' && l <= 'ת' ? l : null
}

// Records in `claims` the first letter put on each cell and returns the cells where this answer disagrees.
// Skips null cells and cells the answer has no Hebrew letter for.
/**
 * @param {Map<string, { letter: string, owner?: string }>} claims
 * @param {(import('./types.js').Pos | null)[]} cells
 * @param {string[]} letters
 * @param {string} [owner]
 */
export function claimLetters(claims, cells, letters, owner) {
  /** @type {{ cell: import('./types.js').Pos, letter: string, prior: { letter: string, owner?: string } }[]} */
  const clashes = []
  cells.forEach((cell, i) => {
    const letter = normalizeLetter(letters[i] ?? '')
    if (!cell || !letter) return
    const key = cellKey(cell.r, cell.c)
    const prior = claims.get(key)
    if (!prior) claims.set(key, { letter, owner })
    else if (prior.letter !== letter) clashes.push({ cell, letter, prior })
  })
  return clashes
}

// Per cell of placements[index]'s path: the letter another answer puts there, else null.
// Walks the placements directly, so it also works on a board analyzeBoard rejects.
/** @param {import('./types.js').Placement[]} placements @param {number} index @returns {(string | null)[]} */
export function gridPattern(placements, index) {
  /** @type {Map<string, { letter: string, owner?: string }>} */
  const claims = new Map()
  placements.forEach((p, i) => {
    if (i !== index) claimLetters(claims, p.path, answerLetters(p.snapshot.answer), p.id)
  })
  return placements[index].path.map((cell) => claims.get(cellKey(cell.r, cell.c))?.letter ?? null)
}

/** @param {string[]} letters @param {(string | null)[]} pattern */
export function fitsPattern(letters, pattern) {
  return pattern.every((slot, i) => slot == null || normalizeLetter(letters[i] ?? '') === slot)
}

// Crossing words agree (see validateBoard), so the first one is enough.
/** @param {import('./types.js').Analysis} analysis @param {string} key @returns {string | null} */
export function expectedLetter(analysis, key) {
  const entry = analysis.pathCells.get(key)?.[0]
  return entry ? normalizeLetter(answerLetters(entry.placement.snapshot.answer)[entry.index]) : null
}

// Every answer cell matches its placement's expected letter. Compared after
// normalizing both sides so answers containing final letters still match.
// Crossings need no special case: a shared cell has one stored value that is
// checked against each word through it.
/**
 * @param {{ placements: import('./types.js').Placement[] }} board
 * @param {Record<string, string>} filled
 */
export function isSolved(board, filled) {
  return board.placements.every(({ path, snapshot }) => {
    const answer = answerLetters(snapshot.answer)
    if (answer.length !== path.length) {
      console.error(`isSolved(): answer/path length mismatch for "${snapshot.answer}"`)
      return false
    }
    return path.every((cell, i) => filled[cellKey(cell.r, cell.c)] === normalizeLetter(answer[i]))
  })
}

/**
 * 'partial' while a cell is empty, then 'pencil' while one holds only pencil, then 'full'; isSolved judges correctness.
 * @param {import('./types.js').Analysis} analysis
 * @param {Record<string, string>} filled
 * @param {Record<string, string>} pencil
 * @returns {'partial' | 'pencil' | 'full'}
 */
export function boardFill(analysis, filled, pencil) {
  const keys = [...analysis.pathCells.keys()]
  if (!keys.every((k) => filled[k] || pencil[k])) return 'partial'
  return keys.every((k) => filled[k]) ? 'full' : 'pencil'
}
