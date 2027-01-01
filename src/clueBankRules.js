// @ts-check
// Pure rules for clue bank entries (no Supabase import).
// They mirror clue_bank_text_check (last set by migration 0021) and validateBoard.js (clue-text, answer-charset);
// the database stays the authority.

import { answerLetters, FINALS, fitsPattern, gridPattern, normalizeAnswer } from './boardRender.js'

export const MAX_CLUE_LENGTH = 200
export const MAX_ANSWER_LENGTH = 30
// A picture's description, which screen readers read in place of it (ADR 0028).
export const MAX_ALT_LENGTH = 100

// Control characters and bidi overrides/isolates (U+202A-202E, U+2066-2069).
// eslint-disable-next-line no-control-regex -- rejecting control characters is the point
const BAD_CLUE_CHARS = /[\u0001-\u001F‪-‮⁦-⁩]/
// False for a text of only spaces and invisible format characters (zero-width spaces, direction marks).
/** @param {string} s */
export const hasVisibleText = (s) => /[^\s\p{Cf}]/u.test(s)
const ANSWER_RE = /^[א-ת]+( [א-ת]+)*$/ // words separated by single spaces

// checkClue and checkAnswer return { value } or { error, reason }. `error` is English; the author pages translate
// the `reason` code (copy/author.*.js, messages).
export function checkClue(clue = '', picture = false) {
  let c = clue.trim()
  if (!hasVisibleText(c)) {
    if (!picture) return { error: 'Enter a clue.', reason: 'clueEmpty' }
    c = '' // a picture's description of invisible characters is no description
  }
  const max = picture ? MAX_ALT_LENGTH : MAX_CLUE_LENGTH
  if (c.length > max) return { error: `The clue is limited to ${max} characters.`, reason: 'clueTooLong' }
  if (BAD_CLUE_CHARS.test(c))
    return { error: 'The clue contains control or bidi-override characters.', reason: 'clueBadChars' }
  return { value: c }
}

export function checkAnswer(answer = '') {
  const a = normalizeAnswer(answer)
  if (!a) return { error: 'Enter an answer.', reason: 'answerEmpty' }
  if (answerLetters(a).length > MAX_ANSWER_LENGTH)
    return { error: `The answer is limited to ${MAX_ANSWER_LENGTH} letters.`, reason: 'answerTooLong' }
  if (!ANSWER_RE.test(a))
    return { error: 'The answer may contain only Hebrew letters (א-ת) and spaces.', reason: 'answerNotHebrew' }
  return { value: a }
}

// With a picture the clue is only its description, and may be empty.
/** @returns {{ clue: string, answer: string, image?: string, error?: undefined, reason?: undefined } | { error: string, reason: string, clue?: undefined, answer?: undefined, image?: undefined }}
 * @param {{ clue: string, answer: string, image?: string }} input
 */
export function checkClueInput({ clue, answer, image = undefined }) {
  const c = checkClue(clue, Boolean(image))
  if (c.error) return c
  const a = checkAnswer(answer)
  if (a.error) return a
  return { clue: /** @type {string} */ (c.value), answer: /** @type {string} */ (a.value), ...(image && { image }) }
}

// Whether placement `i` is ready to save to the bank. As in validateBoard, only an answer that fills its path gives
// crossing letters: a half-typed one would hold this clue back with no crossing error shown.
/** @param {import('./types.js').Placement[]} placements @param {number} i */
export function readyToSave(placements, i) {
  const { path, snapshot } = placements[i]
  const { answer, error } = checkClueInput(snapshot)
  if (error !== undefined || path.length === 0) return false
  const letters = answerLetters(answer)
  if (letters.length !== path.length) return false
  const filled = placements.map((p) =>
    answerLetters(p.snapshot.answer).length === p.path.length ? p : { ...p, path: [] }
  )
  return fitsPattern(letters, gridPattern(filled, i))
}

// Niqqud and cantillation marks (the maqaf, U+05BE, is punctuation and is not among them).
const HEBREW_MARKS = /[֑-ׇֽֿׁׂׅׄ]/g

/** @param {string} text */
function normalizeSearch(text) {
  return text
    .normalize('NFKD')
    .replace(HEBREW_MARKS, '')
    .replace(/־/g, ' ')
    .replace(/[ךםןףץ]/g, (ch) => FINALS[/** @type {keyof typeof FINALS} */ (ch)])
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** @param {string} text */
const withoutSpaces = (text) => text.replace(/ /g, '')

// Spaces in answers don't count towards a match.
/**
 * @template {{ clue: string, answer: string }} T
 * @param {T[]} rows
 * @param {string} query
 * @returns {T[]}
 */
export function filterClues(rows, query) {
  const q = normalizeSearch(query)
  if (!q) return rows
  const letters = withoutSpaces(q)
  return rows.filter(
    (r) => normalizeSearch(r.clue).includes(q) || withoutSpaces(normalizeSearch(r.answer)).includes(letters)
  )
}

// When each clue was last used: the newest `updated_at` of a board in `boards` (the other boards) holding it.
/**
 * @param {{ updated_at: string, placements?: { clueId?: string | null }[] | null }[]} boards
 * @returns {Map<string, string>}
 */
export function lastUsedById(boards) {
  const last = new Map()
  for (const board of boards) {
    for (const { clueId } of board.placements ?? []) {
      if (clueId != null && !(last.get(clueId) >= board.updated_at)) last.set(clueId, board.updated_at)
    }
  }
  return last
}

// ISO timestamps, newest first; a missing one sorts last.
const newestFirst = (a = '', b = '') => (a < b ? 1 : a > b ? -1 : 0)

// A `length` of 0 (no path yet) takes any length. Entries clashing with the crossing letters are only counted, or
// listed last with `showClashes`. Then: not yet on this board, most recently used elsewhere, newest.
/**
 * @template {import('./types.js').BankEntry} T
 * @param {T[]} bank
 * @param {{ length: number, query: string, pattern?: (string | null)[], usedHere?: Set<string>,
 *   lastUsed?: Map<string, string>, showClashes?: boolean, limit?: number }} options
 */
export function offerClues(
  bank,
  { length, query, pattern = [], usedHere = new Set(), lastUsed = new Map(), showClashes = false, limit = 50 }
) {
  const active = bank.filter((c) => !c.archived_at)
  const sized = length ? active.filter((c) => answerLetters(c.answer).length === length) : active
  const found = filterClues(sized, query).map((entry) => ({
    entry,
    fits: fitsPattern(answerLetters(entry.answer), pattern),
    used: usedHere.has(entry.id),
  }))
  found.sort(
    (a, b) =>
      Number(b.fits) - Number(a.fits) ||
      Number(a.used) - Number(b.used) ||
      newestFirst(lastUsed.get(a.entry.id), lastUsed.get(b.entry.id)) ||
      newestFirst(a.entry.created_at, b.entry.created_at)
  )
  const fitting = found.filter((o) => o.fits)
  const listed = showClashes ? found : fitting
  return {
    shown: listed.slice(0, limit),
    total: listed.length,
    clashes: found.length - fitting.length,
    empty: emptyReason(active, sized, found, listed),
  }
}

/** @param {unknown[]} active @param {unknown[]} sized @param {unknown[]} found @param {unknown[]} listed */
function emptyReason(active, sized, found, listed) {
  if (!active.length) return 'bank'
  if (!sized.length) return 'length'
  if (!found.length) return 'query'
  return listed.length ? null : 'clash'
}

// A drawn path still waiting for a clue: not linked, and nothing typed in it.
/** @param {import('./types.js').Placement} placement */
export const isEmptySlot = ({ path, clueId, snapshot }) =>
  path.length > 0 && clueId == null && !snapshot.image && !snapshot.clue.trim() && !snapshot.answer.trim()

// For each empty slot, by placement index: how many entries the picker lists for it.
/** @param {import('./types.js').BankEntry[]} bank @param {import('./types.js').Placement[]} placements */
export function slotCounts(bank, placements) {
  return new Map(
    placements.flatMap((p, i) => {
      if (!isEmptySlot(p)) return []
      const pattern = gridPattern(placements, i)
      return [[i, offerClues(bank, { length: p.path.length, query: '', pattern }).total]]
    })
  )
}

// The option an arrow key moves to, wrapping at the ends; from none, Down takes the first and Up the last.
/** @param {string[]} ids @param {string | null | undefined} activeId @param {string} key */
export function nextActive(ids, activeId, key) {
  const step = key === 'ArrowDown' ? 1 : -1
  const at = ids.indexOf(/** @type {string} */ (activeId))
  const next = at === -1 ? (step === 1 ? 0 : ids.length - 1) : (at + step + ids.length) % ids.length
  return ids[next] ?? null
}

/** @param {{ clue: string, answer: string, image?: string | null }} pair */
export const pairKey = ({ clue, answer, image = '' }) => `${clue}\u0000${answer}\u0000${image ?? ''}`
