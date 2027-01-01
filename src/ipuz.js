// @ts-check
// A board as an ipuz v2 ArrowWord (http://ipuz.org/v2), written and read. Pure (no Supabase import), so it runs under
// plain Node. A file to read is untrusted: every value is type-checked.
// ipuz positions are [column, row] from 0, and its first column is the left edge as seen on screen, so columns are
// flipped here. Stored coordinates are never changed.

import { answerLetters, cellKey, imageCells, MAX_SIZE, normalizeLetter } from './boardRender.js'
import { checkClueInput, hasVisibleText, MAX_ANSWER_LENGTH, pairKey } from './clueBankRules.js'
import { MAX_DESCRIPTION_LENGTH, MAX_PLACEMENTS, MAX_TITLE_LENGTH } from './validateBoard.js'

const CHARSET = 'אבגדהוזחטיכלמנסעפצקרשת'

/** @param {string} text */
const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The letter each path cell holds, or 0 while no answer through it has one.
/** @param {import('./types.js').Placement[]} placements */
function pathLetters(placements) {
  /** @type {Map<string, string | 0>} */
  const letters = new Map()
  for (const { path, snapshot } of placements) {
    const answer = answerLetters(snapshot.answer)
    path.forEach(({ r, c }, i) => {
      const key = cellKey(r, c)
      if (!letters.get(key)) letters.set(key, normalizeLetter(answer[i] ?? '') ?? 0)
    })
  }
  return letters
}

// `puzzle` and `solution`. A block wins over an answer, and an answer over a clue or a picture.
/** @param {import('./types.js').Draft} draft */
function grids({ cells, placements }) {
  const letters = pathLetters(placements)
  const taken = new Set(
    placements
      .flatMap((p) => [p.clueCellPos, ...(p.pictureAt ? imageCells(p.pictureAt) : [])])
      .map(({ r, c }) => cellKey(r, c))
  )
  const pairs = cells.map((row, r) =>
    row
      .map((cell, c) => {
        const key = cellKey(r, c)
        const letter = letters.get(key)
        if (cell.role === 'block') return ['#', '#']
        if (letter !== undefined) return [0, letter]
        return taken.has(key) ? ['#', '#'] : [0, 0]
      })
      .reverse()
  )
  return {
    puzzle: pairs.map((row) => row.map(([given]) => given)),
    solution: pairs.map((row) => row.map(([, value]) => value)),
  }
}

/**
 * Takes a finished or unfinished draft. No ids or author details are written.
 * @param {import('./types.js').Draft} draft
 * @param {{ imageUrl: (src: string) => string }} io
 * @returns {object} the ipuz object
 */
export function toIpuz(draft, { imageUrl }) {
  const { rows, cols, placements } = draft
  /** @param {import('./types.js').Pos} pos */
  const at = ({ r, c }) => [cols - 1 - c, r]

  const clues = placements.map(({ clueCellPos, path, snapshot }) => ({
    location: at(clueCellPos),
    cells: path.map(at),
    clue: escapeHtml(snapshot.clue),
    answer: snapshot.answer,
    ...(snapshot.image && { image: imageUrl(snapshot.image) }),
  }))
  // A picture's stored top-left cell is its top-right one after the flip.
  const zones = placements.flatMap(({ pictureAt, snapshot }) => {
    if (!pictureAt || !snapshot.image) return []
    const { r, c } = pictureAt
    return [{ rect: [cols - 2 - c, r, cols - 1 - c, r + 1], style: { image: imageUrl(snapshot.image) } }]
  })

  return {
    version: 'http://ipuz.org/v2',
    kind: ['http://ipuz.org/crossword/arrowword#1'],
    origin: 'arrow-crossword',
    title: escapeHtml(draft.title),
    intro: escapeHtml(draft.description ?? ''),
    charset: CHARSET,
    dimensions: { width: cols, height: rows },
    clueplacement: 'blocks',
    ...grids(draft),
    ...(zones.length && { zones }),
    clues: { Clues: clues },
  }
}

// ---- Reading ----

const VERSION_RE = /^http:\/\/ipuz\.org\/v2(#\d+)?$/
const KIND_RE = /^http:\/\/ipuz\.org\/crossword\/arrowword(#\d+)?$/
// The top-level fields that are read, and those ignored without a message. Any other one is listed as left out.
const KNOWN_FIELDS = new Set(
  'version kind title intro dimensions puzzle solution clues zones block empty origin charset clueplacement volatile'.split(
    ' '
  )
)
const CLUE_FIELDS = new Set(['location', 'cells', 'clue', 'answer', 'image'])
const ZONE_FIELDS = new Set(['rect', 'cells', 'style'])
const ZONE_STYLE_FIELDS = new Set(['image'])
// The text a refusal quotes, and a field name, are cut to this.
const MAX_SHOWN_LENGTH = 60

// The HTML tags the standard allows.
const TAG_RE = /<\/?(br|b|i|s|u|em|strong|big|small|sup|sub)(?=[\s/>])[^<>]*>/gi
const ENTITY_RE = /&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g
const ENTITIES = new Map(
  Object.entries({
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0',
    ndash: '–',
    mdash: '—',
    hellip: '…',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”',
    laquo: '«',
    raquo: '»',
    middot: '·',
    bull: '•',
    times: '×',
    divide: '÷',
    deg: '°',
    frac12: '½',
    copy: '©',
    reg: '®',
    trade: '™',
    euro: '€',
    shy: '\u00ad',
    lrm: '\u200e',
    rlm: '\u200f',
    zwj: '\u200d',
    zwnj: '\u200c',
  })
)
// U+0000 and unpaired surrogates: the database cannot store them.
// eslint-disable-next-line no-control-regex -- removing U+0000 is the point
const UNSTORABLE_RE = /[\u0000\p{Surrogate}]/gu
// Control characters and bidi overrides/isolates, which titles and descriptions may not hold.
// eslint-disable-next-line no-control-regex -- removing control characters is the point
const BAD_CHARS_RE = /[\u0000-\u001F\u202A-\u202E\u2066-\u2069]/g

/** @param {unknown} v @returns {v is Record<string, any>} */
const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v)
/** @param {unknown} v */
const isOptionalString = (v) => v === undefined || typeof v === 'string'

class Refusal extends Error {
  /** @param {string} key @param {{ n: number, text: string }} [clue] */
  constructor(key, clue) {
    super(key)
    this.error = { key, ...(clue && { clue }) }
  }
}

/** @param {unknown} ok @param {string} key */
function need(ok, key) {
  if (!ok) throw new Refusal(key)
}

// A JSON integer, or a string of digits, as the standard allows.
/** @param {unknown} v @returns {number | null} */
function toInt(v) {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v
  return Number.isInteger(n) ? /** @type {number} */ (n) : null
}

// An ipuz position as written: [column, row], or null when it is not two whole numbers.
/** @param {unknown} v @returns {[number, number] | null} */
function toPair(v) {
  if (!Array.isArray(v) || v.length !== 2) return null
  const x = toInt(v[0])
  const y = toInt(v[1])
  return x === null || y === null ? null : [x, y]
}

// An entity that is not known, or not a valid character, stays as written.
/** @param {string} whole @param {string} body */
function decodeEntity(whole, body) {
  if (body[0] !== '#') return ENTITIES.get(body) ?? whole
  const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : Number(body.slice(1))
  const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
  return valid ? String.fromCodePoint(code) : whole
}

// Tags are removed before entities are decoded, and each only once, so that a literal "<b>" or "&lt;" survives.
/** @param {string} html @param {{ formatting: boolean }} found */
function fromHtml(html, found) {
  return html
    .replace(TAG_RE, (_, tag) => {
      if (tag.toLowerCase() === 'br') return ' '
      found.formatting = true
      return ''
    })
    .replace(ENTITY_RE, decodeEntity)
    .replace(UNSTORABLE_RE, '')
    .replace(/\r\n|[\r\n\t]/g, ' ')
}

// Cuts to `max` UTF-16 units without splitting a surrogate pair. `text` holds no unpaired surrogate.
/** @param {string} text @param {number} max */
const cut = (text, max) => text.slice(0, max).replace(/\p{Surrogate}$/u, '')

// Text to show or to store in a title or description: nothing unstorable, no control or bidi characters.
/** @param {string} text */
const plain = (text) => text.replace(BAD_CHARS_RE, '').replace(UNSTORABLE_RE, '')

// '' when nothing visible is left.
/** @param {string} text @param {number} max @returns {{ value: string, cut: boolean }} */
function limited(text, max) {
  const clean = plain(text)
  if (!hasVisibleText(clean)) return { value: '', cut: false }
  const value = cut(clean, max)
  return { value, cut: value.length < clean.length }
}

/** Cleans and cuts a title from the file or the file name; '' if nothing visible is left. @param {string} text */
export function cleanTitle(text) {
  return typeof text === 'string' ? limited(text, MAX_TITLE_LENGTH).value : ''
}

/** @param {string} text */
function parseJson(text) {
  try {
    return JSON.parse(String(text).replace(/^\uFEFF/, ''))
  } catch {
    throw new Refusal('ipuzNotJson')
  }
}

/** @param {unknown} data */
function checkKind(data) {
  need(isObject(data) && typeof data.version === 'string' && VERSION_RE.test(data.version), 'ipuzVersion')
  const { kind } = /** @type {Record<string, any>} */ (data)
  need(Array.isArray(kind) && kind.some((k) => typeof k === 'string' && KIND_RE.test(k)), 'ipuzKind')
}

/** @param {Record<string, any>} data */
function readSize({ dimensions, puzzle }) {
  const rows = toInt(dimensions?.height)
  const cols = toInt(dimensions?.width)
  const fits = (/** @type {number | null} */ n) => n !== null && n >= 1 && n <= MAX_SIZE
  need(fits(rows) && fits(cols), 'ipuzSize')
  const size = { rows: /** @type {number} */ (rows), cols: /** @type {number} */ (cols) }
  if (Array.isArray(puzzle)) {
    need(puzzle.length <= size.rows, 'ipuzSize')
    need(!puzzle.some((row) => Array.isArray(row) && row.length > size.cols), 'ipuzSize')
  }
  return size
}

/** @param {unknown} v */
const isGrid = (v) => Array.isArray(v) && v.every(Array.isArray)

// A clue written as plain text or as a [number, text] pair is let through here: it has no positions.
/** @param {unknown} clue */
function isClueShaped(clue) {
  if (typeof clue === 'string' || Array.isArray(clue)) return true
  if (!isObject(clue)) return false
  return (
    isOptionalString(clue.clue) && isOptionalString(clue.answer) && (clue.cells == null || Array.isArray(clue.cells))
  )
}

// The types of everything that is read, checked before the clues are judged. Returns the clues in the file's order.
/** @param {Record<string, any>} data @returns {any[]} */
function readClues({ puzzle, solution, clues = {}, title, intro }) {
  need(isGrid(puzzle) && (solution === undefined || isGrid(solution)), 'ipuzInvalid')
  need(isOptionalString(title) && isOptionalString(intro), 'ipuzInvalid')
  need(isObject(clues) && Object.values(clues).every(Array.isArray), 'ipuzInvalid')
  const list = Object.values(clues).flat(1)
  need(list.every(isClueShaped), 'ipuzInvalid')
  return list
}

// The clue a refusal names: its number from 1, and its text made safe to show.
/** @param {any} clue @param {number} i */
function named(clue, i) {
  const raw = Array.isArray(clue) ? clue[1] : isObject(clue) ? clue.clue : clue
  const text = typeof raw === 'string' ? plain(fromHtml(raw, { formatting: false })) : ''
  return { n: i + 1, text: cut(text, MAX_SHOWN_LENGTH) }
}

/** @param {any[]} list */
function checkClues(list) {
  need(list.length <= MAX_PLACEMENTS, 'ipuzTooMany')
  list.forEach((clue, i) => {
    if (!isObject(clue) || clue.location == null || clue.cells == null) {
      throw new Refusal('ipuzNoPositions', named(clue, i))
    }
  })
  list.forEach((clue, i) => {
    if (clue.cells.length > MAX_ANSWER_LENGTH) throw new Refusal('ipuzTooLong', named(clue, i))
  })
}

// A zone's cells as written, when they are a 2x2 square: its two opposite corners, or null.
/** @param {any} zone */
function zoneSquare(zone) {
  const { rect, cells } = zone ?? {}
  let corners
  if (Array.isArray(rect) && rect.length === 4) corners = [toPair(rect.slice(0, 2)), toPair(rect.slice(2))]
  else if (Array.isArray(cells) && cells.length === 4) {
    const pairs = cells.map(toPair)
    if (pairs.some((p) => p === null)) return null
    const sorted = /** @type {[number, number][]} */ (pairs).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    const [x, y] = sorted[0]
    const square = [[x, y], [x, y + 1], [x + 1, y], [x + 1, y + 1]] // prettier-ignore
    if (String(sorted) !== String(square)) return null
    corners = [sorted[0], sorted[3]]
  } else return null
  const [from, to] = corners
  if (!from || !to || to[0] - from[0] !== 1 || to[1] - from[1] !== 1) return null
  return { from, to }
}

// Whether a file counts from 0 or from 1: from 0 if any position is 0, or if it is one of ours, which may use
// nothing in the first row or column.
/** @param {Record<string, any>} data @param {any[]} list @param {any[]} zones */
function positionBase({ origin }, list, zones) {
  if (origin === 'arrow-crossword') return 0
  const positions = [
    ...list.flatMap((clue) => [clue.location, ...clue.cells]),
    ...zones.flatMap((zone) => {
      const { rect, cells } = zone ?? {}
      if (Array.isArray(rect)) return [rect.slice(0, 2), rect.slice(2)]
      return Array.isArray(cells) ? cells : []
    }),
  ]
  return positions.some((p) => Array.isArray(p) && p.some((v) => toInt(v) === 0)) ? 0 : 1
}

// Takes the zone of a clue's picture: the one with the same address that holds the clue. Each is used once.
/** @param {any[]} zones @param {Set<number>} used @param {any} clue @param {[number, number]} location */
function takeZone(zones, used, clue, location) {
  for (const [i, zone] of zones.entries()) {
    if (used.has(i) || zone?.style?.image !== clue.image) continue
    const square = zoneSquare(zone)
    const holds = square && location.every((v, axis) => v >= square.from[axis] && v <= square.to[axis])
    if (holds) {
      used.add(i)
      return square
    }
  }
  return null
}

// The answer of a clue that has it only in `solution`: '' unless every path cell holds one letter. `lost` says that
// the path holds values the answer could not be read from.
/**
 * @param {Record<string, any>} data @param {import('./types.js').Pos[]} path @param {number} cols
 * @returns {{ answer: string, lost: boolean }}
 */
function solutionAnswer(data, path, cols) {
  const values = path.map(({ r, c }) => {
    const cell = data.solution?.[r]?.[cols - 1 - c]
    return isObject(cell) ? cell.value : cell
  })
  const isLetter = (/** @type {unknown} */ v) => typeof v === 'string' && [...v].length === 1 && !!normalizeLetter(v)
  if (values.every(isLetter)) return { answer: values.join(''), lost: false }
  const blank = [String(data.block ?? '#'), String(data.empty ?? 0)]
  return { answer: '', lost: values.some((v) => v != null && !blank.includes(String(v))) }
}

// One clue as a placement. `open` holds the cells of a zone whose picture is left out.
/**
 * @param {any} clue @param {number} i
 * @param {{ data: Record<string, any>, rows: number, cols: number, base: number, zones: any[], used: Set<number>,
 *   found: { formatting: boolean, solution: boolean }, imageSrc: (url: string) => string | null }} file
 * @returns {{ placement: import('./types.js').Placement, open: import('./types.js').Pos[], pictureLeftOut: boolean }}
 */
function readPlacement(clue, i, file) {
  const { data, rows, cols, base } = file
  const outside = () => new Refusal('ipuzOutside', named(clue, i))
  /** @param {[number, number] | null} pair */
  const toPos = (pair) => {
    if (!pair) throw outside()
    const [x, y] = [pair[0] - base, pair[1] - base]
    if (x < 0 || x >= cols || y < 0 || y >= rows) throw outside()
    return { r: y, c: cols - 1 - x }
  }
  const location = toPair(clue.location)
  const clueCellPos = toPos(location)
  const path = clue.cells.map((/** @type {unknown} */ cell) => toPos(toPair(cell)))
  let { answer } = clue
  if (answer == null) {
    const solved = solutionAnswer(data, path, cols)
    answer = solved.answer
    if (solved.lost) file.found.solution = true
  }
  const snapshot = { clue: fromHtml(clue.clue ?? '', file.found), answer: answer.replace(UNSTORABLE_RE, '') }
  const placement = { clueCellPos, path, snapshot }
  if (clue.image == null || clue.image === '') return { placement, open: [], pictureLeftOut: false }

  const square = takeZone(file.zones, file.used, clue, /** @type {[number, number]} */ (location))
  // The top-left cell as stored is the top-right one of the file.
  const pictureAt = square && toPos([square.to[0], square.from[1]])
  if (square) toPos([square.from[0], square.to[1]])
  const src = typeof clue.image === 'string' ? file.imageSrc(clue.image) : null
  if (pictureAt && src) {
    return {
      placement: { ...placement, pictureAt, snapshot: { ...snapshot, image: src } },
      open: [],
      pictureLeftOut: false,
    }
  }
  return { placement, open: pictureAt ? imageCells(pictureAt) : [], pictureLeftOut: true }
}

// Lists what a clue or a cell object holds that is not read. An empty `style` says nothing.
/** @param {Record<string, any>} object @param {Set<string>} read @param {Set<string>} fields */
function listUnread(object, read, fields) {
  for (const [name, value] of Object.entries(object)) {
    const emptyStyle = name === 'style' && (!value || (isObject(value) && Object.keys(value).length === 0))
    if (!read.has(name) && !emptyStyle) fields.add(name)
  }
}

// The grid decides only which cells are blocks: a "#" or null cell with no clue or picture on it.
/**
 * @param {Record<string, any>} data @param {{ rows: number, cols: number }} size
 * @param {Set<string>} taken keys of the cells that stay open @param {Set<string>} fields
 * @returns {import('./types.js').Cell[][]}
 */
function readCells(data, { rows, cols }, taken, fields) {
  const block = String(data.block ?? '#')
  const empty = String(data.empty ?? 0)
  const cellFields = new Set(['cell'])
  const valueFields = new Set(['value'])
  for (const cell of (data.solution ?? []).flat(1)) if (isObject(cell)) listUnread(cell, valueFields, fields)
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      let value = data.puzzle[r]?.[cols - 1 - c] ?? null
      if (isObject(value)) {
        listUnread(value, cellFields, fields)
        value = value.cell === undefined ? empty : value.cell
      }
      const isBlock = value === null || String(value) === block
      if (!isBlock && String(value) !== empty) fields.add('numbers')
      return { role: isBlock && !taken.has(cellKey(r, c)) ? 'block' : 'open' }
    })
  )
}

/** @param {Record<string, any>} data @param {any[]} zones @param {Set<number>} used @param {any[]} list */
function unreadFields(data, zones, used, list) {
  /** @type {Set<string>} */
  const fields = new Set()
  for (const name of Object.keys(data)) {
    if (name === 'showenumerations' ? data[name] === true : !KNOWN_FIELDS.has(name)) fields.add(name)
  }
  const unmatched = data.zones !== undefined && (!Array.isArray(data.zones) || used.size < zones.length)
  if (unmatched) fields.add('zones')
  for (const clue of list) listUnread(clue, CLUE_FIELDS, fields)
  for (const i of used) {
    listUnread(zones[i], ZONE_FIELDS, fields)
    listUnread(zones[i].style, ZONE_STYLE_FIELDS, fields)
  }
  return fields
}

// Title and description as the database accepts them.
/** @param {Record<string, any>} data @param {{ formatting: boolean }} found */
function readTexts(data, found) {
  const title = limited(fromHtml(data.title ?? '', found), MAX_TITLE_LENGTH)
  const description = limited(fromHtml(data.intro ?? '', found), MAX_DESCRIPTION_LENGTH)
  return { title, description }
}

/** @param {string} text @param {(url: string) => string | null} imageSrc */
function readFile(text, imageSrc) {
  const data = parseJson(text)
  checkKind(data)
  const size = readSize(data)
  const list = readClues(data)
  checkClues(list)

  const zones = Array.isArray(data.zones) ? data.zones : []
  const base = positionBase(data, list, zones)
  const found = { formatting: false, solution: false }
  /** @type {Set<number>} */
  const used = new Set()
  const file = { data, ...size, base, zones, used, found, imageSrc }
  const read = list.map((clue, i) => readPlacement(clue, i, file))

  const placements = read.map((p) => p.placement)
  const taken = new Set(
    read
      .flatMap(({ placement: p, open }) => [p.clueCellPos, ...(p.pictureAt ? imageCells(p.pictureAt) : []), ...open])
      .map(({ r, c }) => cellKey(r, c))
  )
  const fields = unreadFields(data, zones, used, list)
  if (found.solution) fields.add('solution')
  const cells = readCells(data, size, taken, fields)
  const { title, description } = readTexts(data, found)

  return {
    draft: { ...(title.value && { title: title.value }), description: description.value, ...size, cells, placements },
    leftOut: {
      fields: [...new Set([...fields].map((name) => cut(plain(name), MAX_SHOWN_LENGTH)))],
      formatting: found.formatting,
      pictures: read.flatMap((p, i) => (p.pictureLeftOut ? [i + 1] : [])),
      titleCut: title.cut,
      descriptionCut: description.cut,
    },
  }
}

/**
 * Never throws: every value is type-checked, and a last try/catch answers `ipuzInvalid`.
 * Text fields of the draft are always strings. `title` is missing when the file has none; placements carry no clueId.
 * `leftOut.pictures` and `error.clue.n` are clue numbers from 1, in the file's order, as in the validation list.
 * @param {string} text @param {{ imageSrc: (url: string) => string | null }} io
 * @returns {{ draft: Omit<import('./types.js').Draft, 'id' | 'title'> & { title?: string },
 *     leftOut: { fields: string[], formatting: boolean, pictures: number[], titleCut: boolean, descriptionCut: boolean },
 *     error?: undefined }
 *   | { error: { key: string, clue?: { n: number, text: string } }, draft?: undefined, leftOut?: undefined }}
 */
export function parseIpuz(text, { imageSrc }) {
  try {
    return /** @type {any} */ (readFile(text, imageSrc))
  } catch (e) {
    return { error: e instanceof Refusal ? e.error : { key: 'ipuzInvalid' } }
  }
}

/**
 * The distinct clues to save to the bank: every one that passes checkClueInput, except those whose picture was left
 * out (`leftOutPictures` is `leftOut.pictures`).
 * @param {import('./types.js').Placement[]} placements @param {number[]} leftOutPictures
 * @returns {{ clue: string, answer: string, image?: string }[]}
 */
export function bankPairs(placements, leftOutPictures) {
  const skip = new Set(leftOutPictures)
  const pairs = new Map()
  placements.forEach(({ snapshot }, i) => {
    const { error, clue, answer, image } = checkClueInput(snapshot)
    if (error || skip.has(i + 1)) return
    const pair = /** @type {{ clue: string, answer: string, image?: string }} */ ({
      clue,
      answer,
      ...(image && { image }),
    })
    pairs.set(pairKey(pair), pair)
  })
  return [...pairs.values()]
}
