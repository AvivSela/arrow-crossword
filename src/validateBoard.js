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
import { hasVisibleText, MAX_ALT_LENGTH } from './clueBankRules.js'
import { pathShapeOk } from './pathRules.js'

// Every rule an error or a warning can carry. The editor words each one in the interface language
// (`issues` in src/copy/author.*.js); validateBoard.test.js fails when a rule is missing from either list.
export const RULES = [
  'description',
  'structure',
  'in-bounds',
  'blocked-cell',
  'clue-cell-capacity',
  'adjacency',
  'path-shape',
  'snapshot',
  'image-src',
  'image-missing',
  'image-alt',
  'image-no-description',
  'clue-text',
  'clue-long',
  'answer-charset',
  'length-match',
  'crossing-agreement',
  'clue-in-path',
  'clue-uncommitted',
  'clue-duplicate',
  'no-clues',
  'image-bounds',
  'image-block',
  'image-overlap',
  'image-path',
  'image-clue-cell',
  'image-clue',
]

export const MAX_TITLE_LENGTH = 80
export const MAX_DESCRIPTION_LENGTH = 300
export const MAX_PLACEMENTS = 150
const MAX_CLUE_LENGTH = 200
// Longer than this, a clue is shrunk past reading or cut off in its cell. A rough limit: it depends on the screen.
export const FITTING_CLUE_LENGTH = 40
const MAX_ANSWER_LENGTH = 30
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
  /**
   * @param {string} rule @param {string | undefined} placementId @param {string} message
   * @param {Pick<import('./types.js').Issue, 'crossing'>} [data]
   */
  const err = (rule, placementId, message, data) => errors.push({ rule, placementId, message, ...data })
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
    let connected = posOk && pathOk.every(Boolean)
    if (posOk && pathOk[0] && !isAdjacent(pos, path[0])) {
      connected = false
      err('adjacency', id, `clueCellPos ${label(pos)} is not adjacent to path[0] ${label(path[0])}`)
    }
    for (let j = 1; j < path.length; j++) {
      if (pathOk[j - 1] && pathOk[j] && !isAdjacent(path[j - 1], path[j])) {
        connected = false
        err('adjacency', id, `path[${j - 1}] ${label(path[j - 1])} is not adjacent to path[${j}] ${label(path[j])}`)
      }
    }
    // The clue cell draws one arrow, straight or bent once, so a path turns only after its first cell.
    // Editor only: a late turn mis-draws the arrow but does not break rendering (ADR 0052).
    if (connected && !pathShapeOk(pos, path)) {
      err('path-shape', id, 'the path may turn only after its first cell, and only once')
    }

    // snapshot: required, length match, crossing agreement.
    const answer = p.snapshot?.answer
    if (typeof answer !== 'string') {
      err('snapshot', id, 'missing snapshot.answer (only snapshot-based placements are supported)')
      return
    }

    checkDefinition(
      p,
      (rule, message) => err(rule, id, message),
      (rule, message) => warnings.push({ rule, placementId: id, message })
    )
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
      const crossing = { cell, letter, otherId: String(prior.owner), otherLetter: prior.letter }
      const message = `cell ${label(cell)}: "${letter}" here but "${prior.letter}" in ${prior.owner}`
      err('crossing-agreement', id, message, { crossing })
    }
  })

  checkPictures(placements, { inBounds, cells, pathCellKeys, err })

  // A clue cell that is also an answer cell: the renderer shows the clue and
  // the answer tile is lost.
  for (const { id, pos } of clueCells) {
    if (pathCellKeys.has(cellKey(pos.r, pos.c))) {
      err('clue-in-path', id, `clueCellPos ${label(pos)} is also part of an answer path`)
    }
  }

  return { errors, warnings }
}

// The definition: a clue text, or a picture with an optional description.
/** @param {any} p @param {(rule: string, message: string) => void} err @param {(rule: string, message: string) => void} warn */
function checkDefinition(p, err, warn) {
  const { clue, image } = p.snapshot
  const picture = isPicture(p)
  if (picture && (typeof image !== 'string' || !IMAGE_SRC_RE.test(image))) {
    err('image-src', 'snapshot.image must be a file name in the board-images bucket')
  }
  const text = typeof clue === 'string' ? clue.trim() : null
  if (picture && (text === null || text.length > MAX_ALT_LENGTH || BAD_CLUE_CHARS.test(text))) {
    err('image-alt', `a picture's description must be a plain string of at most ${MAX_ALT_LENGTH} characters`)
  } else if (picture && !hasVisibleText(/** @type {string} */ (text))) {
    // Screen readers have only this text (WCAG 1.1.1). A warning, not an error: ADR 0055.
    warn('image-no-description', 'a picture clue has no description for screen readers')
  } else if (!picture && (!text || text.length > MAX_CLUE_LENGTH)) {
    err('clue-text', `snapshot.clue must be a string of 1-${MAX_CLUE_LENGTH} characters`)
  } else if (!picture && BAD_CLUE_CHARS.test(clue)) {
    err('clue-text', 'snapshot.clue contains control or bidi-override characters')
  } else if (!picture && text && text.length > FITTING_CLUE_LENGTH) {
    warn('clue-long', `a clue over ${FITTING_CLUE_LENGTH} characters may not fit in its cell`)
  }
}

/** @param {any} p */
const isPicture = (p) => p?.pictureAt != null || p?.snapshot?.image != null

// A picture sits on open cells, apart from other pictures, answers and clues. Its own clue cell is under it.
/**
 * @param {any[]} placements
 * @param {{
 *   inBounds: (p: any) => boolean,
 *   cells: any[][],
 *   pathCellKeys: Set<string>,
 *   err: (rule: string, placementId: string | undefined, message: string) => void,
 * }} board
 */
function checkPictures(placements, { inBounds, cells, pathCellKeys, err }) {
  const withPicture = placements.filter(isPicture)
  if (withPicture.length > MAX_IMAGES) {
    err('structure', undefined, `${withPicture.length} pictures, the maximum is ${MAX_IMAGES}`)
  }
  const covered = new Set()
  for (const p of withPicture) {
    const id = p.id ?? `#${placements.indexOf(p)}`
    const area = isCoord(p.pictureAt) ? imageCells(p.pictureAt) : []
    if (area.length === 0 || !area.every(inBounds)) {
      err('image-bounds', id, 'the picture does not fit inside the grid')
      continue
    }
    const keys = area.map(({ r, c }) => cellKey(r, c))
    /** @param {any} q */
    const under = (q) => keys.includes(cellKey(q?.clueCellPos?.r, q?.clueCellPos?.c))
    if (area.some(({ r, c }) => cells[r][c]?.role === 'block'))
      err('image-block', id, 'the picture covers a block cell')
    if (keys.some((key) => covered.has(key))) err('image-overlap', id, 'the picture overlaps another one')
    if (keys.some((key) => pathCellKeys.has(key))) err('image-path', id, 'the picture covers an answer path')
    if (!under(p)) err('image-clue-cell', id, 'clueCellPos is not under the picture')
    if (placements.some((q) => q !== p && under(q))) {
      err('image-clue', id, 'another clue starts from under the picture')
    }
    keys.forEach((key) => covered.add(key))
  }
}
