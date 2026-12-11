// @ts-check
// Board validation per "docs/data-model.md" (Validation
// rules). Pure: no Node/browser APIs, never throws, collects every failure so
// an author sees them all at once.
//
// Placements must carry a snapshot (the editor fills it from the clue bank before
// validating, so this module never sees the bank). An orphaned clueId therefore
// shows up as a blank snapshot and the clue-text / answer-charset errors.
// `clueId` rules: a repeated clueId is the clue-duplicate warning; with
// { requireClueId: true } a placement without one is the clue-uncommitted error.

import {
  answerLetters,
  cellKey,
  claimLetters,
  imageCells,
  isAdjacent,
  MAX_CLUES_PER_CELL,
  MAX_IMAGES,
  MAX_SIZE,
} from './boardRender.js'

export const MAX_TITLE_LENGTH = 80
export const MAX_DESCRIPTION_LENGTH = 300
const MAX_PLACEMENTS = 150
const MAX_CLUE_LENGTH = 200
const MAX_ANSWER_LENGTH = 30
export const MAX_ALT_LENGTH = 100
// A storage object name: no scheme, no leading slash, no "..".
const IMAGE_SRC_RE = /^[\w-]+(\/[\w-]+)*\.(webp|jpg|png)$/

/** @param {any} p */
const isCoord = (p) => p != null && Number.isInteger(p.r) && Number.isInteger(p.c)

// Control characters and bidi overrides/isolates (U+202A-202E, U+2066-2069); for clues and descriptions.
// eslint-disable-next-line no-control-regex -- rejecting control characters is the point
const BAD_CLUE_CHARS = /[\u0001-\u001F‪-‮⁦-⁩]/
const ANSWER_RE = /^[א-ת]+( [א-ת]+)*$/ // words separated by single spaces

/**
 * @param {any} board
 * @param {{ requireClueId?: boolean }} [opts]
 * @returns {{ errors: import('./types.js').Issue[], warnings: import('./types.js').Issue[] }}
 */
export function validateBoard(board, { requireClueId = false } = {}) {
  /** @type {import('./types.js').Issue[]} */
  const errors = []
  /** @type {import('./types.js').Issue[]} */
  const warnings = []
  /** @param {string} rule @param {string | undefined} placementId @param {string} message */
  const err = (rule, placementId, message) => errors.push({ rule, placementId, message })
  const seenClueIds = new Set()
  const warnedClueIds = new Set()

  const { rows, cols, cells, placements, description } = board ?? {}

  if (description != null) {
    if (typeof description !== 'string' || description.length > MAX_DESCRIPTION_LENGTH) {
      err('description', undefined, `description must be a string of at most ${MAX_DESCRIPTION_LENGTH} characters`)
    } else if (BAD_CLUE_CHARS.test(description)) {
      err('description', undefined, 'description contains control or bidi-override characters')
    }
  }

  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) {
    err('structure', undefined, `rows/cols must be positive integers, got ${rows} x ${cols}`)
    return { errors, warnings }
  }
  if (rows > MAX_SIZE || cols > MAX_SIZE) {
    err('structure', undefined, `grid is ${rows} x ${cols}, the maximum is ${MAX_SIZE} x ${MAX_SIZE}`)
  }
  if (
    !Array.isArray(cells) ||
    cells.length !== rows ||
    cells.some((row) => !Array.isArray(row) || row.length !== cols)
  ) {
    err('structure', undefined, `cells must be a ${rows} x ${cols} array`)
    return { errors, warnings }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const role = cells[r][c]?.role
      if (role !== 'open' && role !== 'block') {
        err('structure', undefined, `cell (${r},${c}) has role ${JSON.stringify(role)}, expected "open" or "block"`)
      }
    }
  }
  if (!Array.isArray(placements)) {
    err('structure', undefined, 'placements must be an array')
    return { errors, warnings }
  }
  if (placements.length > MAX_PLACEMENTS) {
    err('structure', undefined, `${placements.length} placements, the maximum is ${MAX_PLACEMENTS}`)
  }

  /** @param {any} p */
  const inBounds = (p) => isCoord(p) && p.r >= 0 && p.r < rows && p.c >= 0 && p.c < cols
  /** @param {any} p */
  const label = (p) => `(${p?.r},${p?.c})`

  const ids = new Set()
  const clueCellCount = new Map() // key -> number of placements
  const claims = new Map() // for crossing agreement, see claimLetters
  const pathCellKeys = new Set()
  /** @type {{ id: string, pos: import('./types.js').Pos }[]} */
  const clueCells = [] // { id, pos } for the clue-inside-path check

  placements.forEach((p, i) => {
    const id = p?.id ?? `#${i}`

    if (ids.has(id)) err('structure', id, `duplicate placement id "${id}"`)
    ids.add(id)

    if (p?.clueId == null) {
      if (requireClueId) err('clue-uncommitted', id, 'clue is not saved to the clue bank yet')
    } else if (!seenClueIds.has(p.clueId)) {
      seenClueIds.add(p.clueId)
    } else if (!warnedClueIds.has(p.clueId)) {
      // One warning per repeated clue, on its second use.
      warnedClueIds.add(p.clueId)
      warnings.push({
        rule: 'clue-duplicate',
        placementId: id,
        message: `clue ${p.clueId} is used by more than one placement`,
      })
    }

    const path = Array.isArray(p?.path) ? p.path : null
    if (!path || path.length === 0) {
      err('structure', id, 'path must be a non-empty array')
      return
    }

    // clueCellPos: bounds, open, capacity.
    const pos = p.clueCellPos
    const posOk = inBounds(pos)
    if (!posOk) {
      err('in-bounds', id, `clueCellPos ${label(pos)} is outside the ${rows} x ${cols} grid (or malformed)`)
    } else {
      if (cells[pos.r][pos.c]?.role === 'block') err('blocked-cell', id, `clueCellPos ${label(pos)} is a block cell`)
      const key = cellKey(pos.r, pos.c)
      const n = (clueCellCount.get(key) || 0) + 1
      clueCellCount.set(key, n)
      if (n === MAX_CLUES_PER_CELL + 1) {
        err('clue-cell-capacity', id, `more than ${MAX_CLUES_PER_CELL} clues in cell ${label(pos)}`)
      }
      clueCells.push({ id, pos })
    }

    // path: bounds, blocks, adjacency.
    const pathOk = path.map(inBounds)
    path.forEach((/** @type {import('./types.js').Pos} */ cell, /** @type {number} */ j) => {
      if (!pathOk[j]) {
        err('in-bounds', id, `path[${j}] ${label(cell)} is outside the ${rows} x ${cols} grid (or malformed)`)
        return
      }
      if (cells[cell.r][cell.c]?.role === 'block') err('blocked-cell', id, `path[${j}] ${label(cell)} is a block cell`)
      pathCellKeys.add(cellKey(cell.r, cell.c))
    })
    if (posOk && pathOk[0] && !isAdjacent(pos, path[0])) {
      err('adjacency', id, `clueCellPos ${label(pos)} is not adjacent to path[0] ${label(path[0])}`)
    }
    for (let j = 1; j < path.length; j++) {
      if (pathOk[j - 1] && pathOk[j] && !isAdjacent(path[j - 1], path[j])) {
        err('adjacency', id, `path[${j - 1}] ${label(path[j - 1])} is not adjacent to path[${j}] ${label(path[j])}`)
      }
    }

    // snapshot: required, length match, crossing agreement.
    const answer = p.snapshot?.answer
    if (typeof answer !== 'string') {
      err('snapshot', id, 'missing snapshot.answer (only snapshot-based placements are supported)')
      return
    }

    const clue = p.snapshot.clue
    if (typeof clue !== 'string' || clue.trim().length < 1 || clue.trim().length > MAX_CLUE_LENGTH) {
      err('clue-text', id, `snapshot.clue must be a string of 1-${MAX_CLUE_LENGTH} characters`)
    } else if (BAD_CLUE_CHARS.test(clue)) {
      err('clue-text', id, 'snapshot.clue contains control or bidi-override characters')
    }
    const letters = answerLetters(answer)
    if (!ANSWER_RE.test(answer) || letters.length > MAX_ANSWER_LENGTH) {
      err(
        'answer-charset',
        id,
        `answer "${answer}" must be 1-${MAX_ANSWER_LENGTH} Hebrew letters (א-ת), with single spaces between words`
      )
      return
    }

    if (letters.length !== path.length) {
      err('length-match', id, `answer "${answer}" has ${letters.length} letters but path has ${path.length} cells`)
      return
    }
    const inGrid = path.map((/** @type {import('./types.js').Pos} */ cell, /** @type {number} */ j) =>
      pathOk[j] ? cell : null
    )
    for (const { cell, letter, prior } of claimLetters(claims, inGrid, letters, id)) {
      err('crossing-agreement', id, `cell ${label(cell)}: "${letter}" here but "${prior.letter}" in ${prior.owner}`)
    }
  })

  checkImages(board.images, { inBounds, cells, placements, pathCellKeys, err })

  // A clue cell that is also an answer cell: the renderer shows the clue and
  // the answer tile is lost.
  for (const { id, pos } of clueCells) {
    if (pathCellKeys.has(cellKey(pos.r, pos.c))) {
      err('clue-in-path', id, `clueCellPos ${label(pos)} is also part of an answer path`)
    }
  }

  return { errors, warnings }
}

// Pictures sit on open cells, apart from each other and from every answer. Their cells may hold clue cells.
/**
 * @param {unknown} images
 * @param {{
 *   inBounds: (p: any) => boolean,
 *   cells: any[][],
 *   placements: any[],
 *   pathCellKeys: Set<string>,
 *   err: (rule: string, placementId: string | undefined, message: string) => void,
 * }} board
 */
function checkImages(images, { inBounds, cells, placements, pathCellKeys, err }) {
  if (images == null) return
  if (!Array.isArray(images)) {
    err('structure', undefined, 'images must be an array')
    return
  }
  if (images.length > MAX_IMAGES) {
    err('structure', undefined, `${images.length} images, the maximum is ${MAX_IMAGES}`)
  }
  const covered = new Set()
  images.forEach((image, i) => {
    const name = `image ${i + 1}`
    if (typeof image?.src !== 'string' || !IMAGE_SRC_RE.test(image.src)) {
      err('image-src', undefined, `${name}: src must be a file name in the board-images bucket`)
    }
    const alt = image?.alt
    if (alt != null && (typeof alt !== 'string' || alt.length > MAX_ALT_LENGTH || BAD_CLUE_CHARS.test(alt))) {
      err('image-alt', undefined, `${name}: alt must be a plain string of at most ${MAX_ALT_LENGTH} characters`)
    }
    const area = isCoord(image) ? imageCells(image) : []
    if (area.length === 0 || !area.every(inBounds)) {
      err('image-bounds', undefined, `${name} does not fit inside the grid`)
      return
    }
    const keys = area.map(({ r, c }) => cellKey(r, c))
    if (area.some(({ r, c }) => cells[r][c]?.role === 'block')) {
      err('image-block', undefined, `${name} covers a block cell`)
    }
    if (keys.some((key) => covered.has(key))) err('image-overlap', undefined, `${name} overlaps another image`)
    if (keys.some((key) => pathCellKeys.has(key))) err('image-path', undefined, `${name} covers an answer path`)
    keys.forEach((key) => covered.add(key))
    // Counted from the placements, so that one still without a path counts too.
    const answers = placements.filter((p) => keys.includes(cellKey(p?.clueCellPos?.r, p?.clueCellPos?.c))).length
    if (answers > 1) err('image-answers', undefined, `${name} has ${answers} answers, the maximum is 1`)
    if (answers === 0) err('image-unused', undefined, `${name} has no answer`)
  })
}
