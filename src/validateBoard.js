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

/** @param {any} p */
const label = (p) => `(${p?.r},${p?.c})`

/** @typedef {import('./types.js').Pos} Pos */
/** @typedef {import('./types.js').Issue} Issue */
/** @typedef {(rule: string, placementId: string | undefined, message: string, data?: Pick<Issue, 'crossing'>) => void} Report */
/**
 * What the checks of one board share: its grid, the two ways to report, and what earlier placements have taken.
 * @typedef {object} Context
 * @property {number} rows
 * @property {number} cols
 * @property {any[][]} cells
 * @property {boolean} requireClueId
 * @property {Report} err
 * @property {Report} warn
 * @property {(p: any) => boolean} inBounds
 * @property {Set<string>} ids
 * @property {Set<any>} seenClueIds
 * @property {Set<any>} warnedClueIds
 * @property {Map<string, number>} clueCellCount key -> number of placements
 * @property {Parameters<typeof claimLetters>[0]} claims for crossing agreement, see claimLetters
 * @property {Set<string>} pathCellKeys
 * @property {{ id: string, pos: Pos }[]} clueCells for the clue-inside-path check
 */

/**
 * @param {any} board
 * @param {{ requireClueId?: boolean }} [opts]
 * @returns {{ errors: Issue[], warnings: Issue[] }}
 */
export function validateBoard(board, { requireClueId = false } = {}) {
  /** @type {Issue[]} */
  const errors = []
  /** @type {Issue[]} */
  const warnings = []
  /** @type {Report} */
  const err = (rule, placementId, message, data) => errors.push({ rule, placementId, message, ...data })
  /** @type {Report} */
  const warn = (rule, placementId, message) => warnings.push({ rule, placementId, message })

  const { rows, cols, cells, placements, description } = board ?? {}

  checkDescription(description, err)
  if (checkShape({ rows, cols, cells, placements }, err)) return { errors, warnings }

  /** @type {Context} */
  const context = {
    rows,
    cols,
    cells,
    requireClueId,
    err,
    warn,
    inBounds: (p) => isCoord(p) && p.r >= 0 && p.r < rows && p.c >= 0 && p.c < cols,
    ids: new Set(),
    seenClueIds: new Set(),
    warnedClueIds: new Set(),
    clueCellCount: new Map(),
    claims: new Map(),
    pathCellKeys: new Set(),
    clueCells: [],
  }
  placements.forEach((/** @type {any} */ p, /** @type {number} */ i) => checkPlacement(p, i, context))
  checkPictures(placements, context)
  checkClueInPath(context)

  return { errors, warnings }
}

/** @param {any} description @param {Report} err */
function checkDescription(description, err) {
  if (description == null) return
  if (typeof description !== 'string' || description.length > MAX_DESCRIPTION_LENGTH) {
    err('description', undefined, `description must be a string of at most ${MAX_DESCRIPTION_LENGTH} characters`)
  } else if (BAD_CLUE_CHARS.test(description)) {
    err('description', undefined, 'description contains control or bidi-override characters')
  }
}

// The grid and the placements list. True means the board is too broken to check any further.
/** @param {{ rows: any, cols: any, cells: any, placements: any }} board @param {Report} err */
function checkShape({ rows, cols, cells, placements }, err) {
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) {
    err('structure', undefined, `rows/cols must be positive integers, got ${rows} x ${cols}`)
    return true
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
    return true
  }
  checkRoles(cells, err)
  if (!Array.isArray(placements)) {
    err('structure', undefined, 'placements must be an array')
    return true
  }
  if (placements.length > MAX_PLACEMENTS) {
    err('structure', undefined, `${placements.length} placements, the maximum is ${MAX_PLACEMENTS}`)
  }
  return false
}

/** @param {any[][]} cells a rows x cols array @param {Report} err */
function checkRoles(cells, err) {
  for (let r = 0; r < cells.length; r++) {
    for (let c = 0; c < cells[r].length; c++) {
      const role = cells[r][c]?.role
      if (role !== 'open' && role !== 'block') {
        err('structure', undefined, `cell (${r},${c}) has role ${JSON.stringify(role)}, expected "open" or "block"`)
      }
    }
  }
}

/** @param {any} p @param {number} i @param {Context} context */
function checkPlacement(p, i, context) {
  const { ids, err } = context
  const id = p?.id ?? `#${i}`

  if (ids.has(id)) err('structure', id, `duplicate placement id "${id}"`)
  ids.add(id)

  checkClueId(p, id, context)

  const path = Array.isArray(p?.path) ? p.path : null
  if (!path || path.length === 0) {
    err('structure', id, 'path must be a non-empty array')
    return
  }

  const pos = p.clueCellPos
  const posOk = checkClueCell(pos, id, context)
  const pathOk = checkPath({ pos, posOk, path }, id, context)
  checkPlacementAnswer(p, { path, pathOk }, id, context)
}

/** @param {any} p @param {string} id @param {Context} context */
function checkClueId(p, id, { requireClueId, seenClueIds, warnedClueIds, err, warn }) {
  if (p?.clueId == null) {
    if (requireClueId) err('clue-uncommitted', id, 'clue is not saved to the clue bank yet')
  } else if (!seenClueIds.has(p.clueId)) {
    seenClueIds.add(p.clueId)
  } else if (!warnedClueIds.has(p.clueId)) {
    // One warning per repeated clue, on its second use.
    warnedClueIds.add(p.clueId)
    warn('clue-duplicate', id, `clue ${p.clueId} is used by more than one placement`)
  }
}

// clueCellPos: bounds, open, capacity. True when it is inside the grid.
/** @param {any} pos @param {string} id @param {Context} context */
function checkClueCell(pos, id, { rows, cols, cells, inBounds, clueCellCount, clueCells, err }) {
  if (!inBounds(pos)) {
    err('in-bounds', id, `clueCellPos ${label(pos)} is outside the ${rows} x ${cols} grid (or malformed)`)
    return false
  }
  if (cells[pos.r][pos.c]?.role === 'block') err('blocked-cell', id, `clueCellPos ${label(pos)} is a block cell`)
  const key = cellKey(pos.r, pos.c)
  const n = (clueCellCount.get(key) || 0) + 1
  clueCellCount.set(key, n)
  if (n === MAX_CLUES_PER_CELL + 1) {
    err('clue-cell-capacity', id, `more than ${MAX_CLUES_PER_CELL} clues in cell ${label(pos)}`)
  }
  clueCells.push({ id, pos })
  return true
}

// path: bounds, blocks, adjacency, shape. Returns which of its cells are inside the grid.
/** @param {{ pos: any, posOk: boolean, path: any[] }} placement @param {string} id @param {Context} context */
function checkPath({ pos, posOk, path }, id, context) {
  const pathOk = checkPathCells(path, id, context)
  const connected = checkAdjacency({ pos, posOk, path, pathOk }, id, context.err)
  // The clue cell draws one arrow, straight or bent once, so a path turns only after its first cell.
  // Editor only: a late turn mis-draws the arrow but does not break rendering (ADR 0052).
  if (connected && !pathShapeOk(pos, path)) {
    context.err('path-shape', id, 'the path may turn only after its first cell, and only once')
  }
  return pathOk
}

/** @param {any[]} path @param {string} id @param {Context} context */
function checkPathCells(path, id, { rows, cols, cells, inBounds, pathCellKeys, err }) {
  const pathOk = path.map(inBounds)
  path.forEach((/** @type {Pos} */ cell, j) => {
    if (!pathOk[j]) {
      err('in-bounds', id, `path[${j}] ${label(cell)} is outside the ${rows} x ${cols} grid (or malformed)`)
      return
    }
    if (cells[cell.r][cell.c]?.role === 'block') err('blocked-cell', id, `path[${j}] ${label(cell)} is a block cell`)
    pathCellKeys.add(cellKey(cell.r, cell.c))
  })
  return pathOk
}

// True when the clue cell and the whole path are inside the grid and each step goes to a neighbour.
/** @param {{ pos: any, posOk: boolean, path: any[], pathOk: boolean[] }} placement @param {string} id @param {Report} err */
function checkAdjacency({ pos, posOk, path, pathOk }, id, err) {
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
  return connected
}

// snapshot: required, definition, answer, length match, crossing agreement. Each failure that leaves nothing
// to compare ends the checks of this placement.
/** @param {any} p @param {{ path: any[], pathOk: boolean[] }} placement @param {string} id @param {Context} context */
function checkPlacementAnswer(p, { path, pathOk }, id, { claims, err, warn }) {
  const answer = p.snapshot?.answer
  if (typeof answer !== 'string') {
    err('snapshot', id, 'missing snapshot.answer (only snapshot-based placements are supported)')
    return
  }

  checkDefinition(
    p,
    (rule, message) => err(rule, id, message),
    (rule, message) => warn(rule, id, message)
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
  const inGrid = path.map((/** @type {Pos} */ cell, j) => (pathOk[j] ? cell : null))
  for (const { cell, letter, prior } of claimLetters(claims, inGrid, letters, id)) {
    const crossing = { cell, letter, otherId: String(prior.owner), otherLetter: prior.letter }
    const message = `cell ${label(cell)}: "${letter}" here but "${prior.letter}" in ${prior.owner}`
    err('crossing-agreement', id, message, { crossing })
  }
}

// A clue cell that is also an answer cell: the renderer shows the clue and the answer tile is lost.
/** @param {Context} context */
function checkClueInPath({ clueCells, pathCellKeys, err }) {
  for (const { id, pos } of clueCells) {
    if (pathCellKeys.has(cellKey(pos.r, pos.c))) {
      err('clue-in-path', id, `clueCellPos ${label(pos)} is also part of an answer path`)
    }
  }
}

// The definition: a clue text, or a picture with an optional description.
/** @typedef {(rule: string, message: string) => void} PlacementReport */
/** @param {any} p @param {PlacementReport} err @param {PlacementReport} warn */
function checkDefinition(p, err, warn) {
  const { clue, image } = p.snapshot
  const text = typeof clue === 'string' ? clue.trim() : null
  if (isPicture(p)) checkPictureDefinition(image, text, err, warn)
  else checkTextDefinition(clue, text, err, warn)
}

/** @param {any} image @param {string | null} text @param {PlacementReport} err @param {PlacementReport} warn */
function checkPictureDefinition(image, text, err, warn) {
  if (typeof image !== 'string' || !IMAGE_SRC_RE.test(image)) {
    err('image-src', 'snapshot.image must be a file name in the board-images bucket')
  }
  if (text === null || text.length > MAX_ALT_LENGTH || BAD_CLUE_CHARS.test(text)) {
    err('image-alt', `a picture's description must be a plain string of at most ${MAX_ALT_LENGTH} characters`)
  } else if (!hasVisibleText(text)) {
    // Screen readers have only this text (WCAG 1.1.1). A warning, not an error: ADR 0055.
    warn('image-no-description', 'a picture clue has no description for screen readers')
  }
}

/** @param {any} clue @param {string | null} text @param {PlacementReport} err @param {PlacementReport} warn */
function checkTextDefinition(clue, text, err, warn) {
  if (!text || text.length > MAX_CLUE_LENGTH) {
    err('clue-text', `snapshot.clue must be a string of 1-${MAX_CLUE_LENGTH} characters`)
  } else if (BAD_CLUE_CHARS.test(clue)) {
    err('clue-text', 'snapshot.clue contains control or bidi-override characters')
  } else if (text.length > FITTING_CLUE_LENGTH) {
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
