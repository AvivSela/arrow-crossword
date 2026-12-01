// Pure rules for clue bank entries (no Supabase import, so Node scripts can load it).
// They mirror the checks in 0005_clue_bank_owner.sql and validateBoard.js (clue-text,
// answer-charset); the database stays the authority.

import { answerLetters, normalizeAnswer } from './boardRender.js'

export const MAX_CLUE_LENGTH = 200
export const MAX_ANSWER_LENGTH = 30

// Control characters and bidi overrides/isolates (U+202A-202E, U+2066-2069).
// eslint-disable-next-line no-control-regex -- rejecting control characters is the point
const BAD_CLUE_CHARS = /[\u0001-\u001F‪-‮⁦-⁩]/
const ANSWER_RE = /^[א-ת]+( [א-ת]+)*$/ // words separated by single spaces

// Each returns the cleaned value (trimmed; runs of spaces in an answer become one) as { value } or { error, reason }: the problem in English, and a code
// the author pages translate (copy/author.*.js, messages).
export function checkClue(clue = '') {
  const c = clue.trim()
  if (!c) return { error: 'Enter a clue.', reason: 'clueEmpty' }
  if (c.length > MAX_CLUE_LENGTH)
    return { error: `The clue is limited to ${MAX_CLUE_LENGTH} characters.`, reason: 'clueTooLong' }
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

// Returns { clue, answer } trimmed, or { error, reason } for the first problem.
/** @returns {{ clue: string, answer: string, error?: undefined, reason?: undefined } | { error: string, reason: string, clue?: undefined, answer?: undefined }} */
export function checkClueInput({ clue, answer }) {
  const c = checkClue(clue)
  if (c.error) return c
  const a = checkAnswer(answer)
  if (a.error) return a
  return { clue: c.value, answer: a.value }
}

// Rows whose clue or answer contains the query (case-insensitive, surrounding space ignored).
export function filterClues(rows, query) {
  const q = query.trim().toLowerCase()
  if (!q) return rows
  return rows.filter((r) => r.clue.toLowerCase().includes(q) || r.answer.toLowerCase().includes(q))
}

export const pairKey = ({ clue, answer }) => `${clue}\u0000${answer}`
