// Asserts validateBoard's rules on small in-memory boards (ported from scripts/validate-fixtures.mjs).

import { describe, it, expect } from 'vitest'
import { validateBoard } from './validateBoard.js'

// 1 x 3 board: clue cell at (0,0), answer "שלום"-style path across (0,1)..(0,3).
const placement = (over = {}) => ({
  id: 'p1',
  clueCellPos: { r: 0, c: 0 },
  path: [
    { r: 0, c: 1 },
    { r: 0, c: 2 },
    { r: 0, c: 3 },
  ],
  snapshot: { clue: 'מילת ברכה', answer: 'שמש', length: 3 },
  ...over,
})

const board = (over = {}) => {
  const { rows = 1, cols = 4 } = over
  return {
    rows,
    cols,
    cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ role: 'open' }))),
    placements: [placement()],
    ...over,
  }
}

const withSnapshot = (snap) => board({ placements: [placement({ snapshot: { clue: 'רמז', answer: 'שמש', ...snap } })] })

const hasRule = (b, rule) => validateBoard(b).errors.some((e) => e.rule === rule)

const check = (name, ok) => it(name, () => expect(ok()).toBe(true))

describe('validateBoard', () => {
  // Known-good board: no errors at all.
  check('known-good board has no errors', () => validateBoard(board()).errors.length === 0)

  // structure: size and placement count.
  check('structure: 21 x 21 passes', () => !hasRule(board({ rows: 21, cols: 21, placements: [] }), 'structure'))
  check('structure: 22 rows fails', () => hasRule(board({ rows: 22, cols: 4, placements: [] }), 'structure'))
  check('structure: 22 cols fails', () => hasRule(board({ rows: 1, cols: 22, placements: [] }), 'structure'))
  const many = (n) => Array.from({ length: n }, (_, i) => placement({ id: `p${i}` }))
  check(
    'structure: 150 placements passes',
    () =>
      !validateBoard(board({ placements: many(150) })).errors.some(
        (e) => e.rule === 'structure' && /maximum/.test(e.message)
      )
  )
  check('structure: 151 placements fails', () =>
    validateBoard(board({ placements: many(151) })).errors.some(
      (e) => e.rule === 'structure' && /maximum/.test(e.message)
    )
  )

  // clue-text.
  check('clue-text: normal clue passes', () => !hasRule(withSnapshot({ clue: 'כוכב בשמיים' }), 'clue-text'))
  check('clue-text: 200 chars passes', () => !hasRule(withSnapshot({ clue: 'א'.repeat(200) }), 'clue-text'))
  check('clue-text: empty fails', () => hasRule(withSnapshot({ clue: '' }), 'clue-text'))
  check('clue-text: whitespace-only fails', () => hasRule(withSnapshot({ clue: '   ' }), 'clue-text'))
  check('clue-text: 201 chars fails', () => hasRule(withSnapshot({ clue: 'א'.repeat(201) }), 'clue-text'))
  check('clue-text: non-string fails', () => hasRule(withSnapshot({ clue: 5 }), 'clue-text'))
  check('clue-text: control char fails', () => hasRule(withSnapshot({ clue: 'רמז\u0007' }), 'clue-text'))
  check('clue-text: bidi override fails', () => hasRule(withSnapshot({ clue: 'רמז‮' }), 'clue-text'))
  check('clue-text: bidi isolate fails', () => hasRule(withSnapshot({ clue: 'רמז⁧' }), 'clue-text'))

  // answer-charset.
  check('answer-charset: Hebrew passes', () => !hasRule(withSnapshot({ answer: 'שמש' }), 'answer-charset'))
  check('answer-charset: final letter passes', () => !hasRule(withSnapshot({ answer: 'שלום' }), 'answer-charset'))
  check(
    'answer-charset: space between words passes',
    () => !hasRule(withSnapshot({ answer: 'שם טוב' }), 'answer-charset')
  )
  check('answer-charset: double space fails', () => hasRule(withSnapshot({ answer: 'שם  טוב' }), 'answer-charset'))
  check('answer-charset: outer space fails', () => hasRule(withSnapshot({ answer: ' שם' }), 'answer-charset'))
  check('answer-charset: English fails', () => hasRule(withSnapshot({ answer: 'SUN' }), 'answer-charset'))
  check('answer-charset: mixed fails', () => hasRule(withSnapshot({ answer: 'שמ1' }), 'answer-charset'))
  check('answer-charset: empty fails', () => hasRule(withSnapshot({ answer: '' }), 'answer-charset'))
  check('answer-charset: 31 letters fails', () => hasRule(withSnapshot({ answer: 'א'.repeat(31) }), 'answer-charset'))
  check('answer-charset: failure skips length-match', () => !hasRule(withSnapshot({ answer: 'ABCDE' }), 'length-match'))

  // Existing rules still fire.
  check('length-match still fires', () => hasRule(withSnapshot({ answer: 'שמשש' }), 'length-match'))
  check('missing snapshot still fires', () =>
    hasRule(board({ placements: [placement({ snapshot: undefined })] }), 'snapshot')
  )

  // clue-duplicate (warning) and clue-uncommitted (error, opt-in).
  const twoPlacements = (idA, idB) =>
    board({
      rows: 2,
      placements: [
        placement({ id: 'p1', clueId: idA }),
        placement({
          id: 'p2',
          clueCellPos: { r: 1, c: 0 },
          path: [
            { r: 1, c: 1 },
            { r: 1, c: 2 },
            { r: 1, c: 3 },
          ],
          clueId: idB,
        }),
      ],
    })
  const dupWarnings = (b, opts) => validateBoard(b, opts).warnings.filter((w) => w.rule === 'clue-duplicate')
  check('clue-duplicate: same clueId twice warns once', () => dupWarnings(twoPlacements('c-1', 'c-1')).length === 1)
  check('clue-duplicate: is not an error', () => validateBoard(twoPlacements('c-1', 'c-1')).errors.length === 0)
  check('clue-duplicate: different clueIds do not warn', () => dupWarnings(twoPlacements('c-1', 'c-2')).length === 0)
  check(
    'clue-duplicate: placements without clueId do not warn',
    () => dupWarnings(twoPlacements(undefined, undefined)).length === 0
  )

  const uncommitted = (b, opts) => validateBoard(b, opts).errors.some((e) => e.rule === 'clue-uncommitted')
  check('clue-uncommitted: fires with requireClueId', () => uncommitted(board(), { requireClueId: true }))
  check('clue-uncommitted: off by default', () => !uncommitted(board()))
  check(
    'clue-uncommitted: linked placement passes',
    () => !uncommitted(board({ placements: [placement({ clueId: 'c-1' })] }), { requireClueId: true })
  )
  check('clue-uncommitted: reports the placement id', () =>
    validateBoard(board(), { requireClueId: true }).errors.some(
      (e) => e.rule === 'clue-uncommitted' && e.placementId === 'p1'
    )
  )
})

describe('description', () => {
  const rules = (description) =>
    validateBoard({ rows: 1, cols: 1, cells: [[{ role: 'open' }]], placements: [], description }).errors.map(
      (e) => e.rule
    )

  it('is optional, limited to 300 characters and one line', () => {
    expect(rules(undefined)).not.toContain('description')
    expect(rules('א'.repeat(300))).not.toContain('description')
    expect(rules('א'.repeat(301))).toContain('description')
    expect(rules('שתי\nשורות')).toContain('description')
    expect(rules(5)).toContain('description')
  })
})
