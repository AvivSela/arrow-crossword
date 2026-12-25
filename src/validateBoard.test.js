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

const rules = (b, opts) => validateBoard(b, opts).errors.map((e) => e.rule)
const fires = (name, b, rule) => it(name, () => expect(rules(b())).toContain(rule))
const passes = (name, b, rule) => it(name, () => expect(rules(b())).not.toContain(rule))

describe('validateBoard', () => {
  it('known-good board has no errors', () => expect(rules(board())).toEqual([]))

  // path-shape: straight, or one turn right after the first cell.
  const shaped = (path, answer) =>
    board({
      rows: 3,
      cols: 4,
      placements: [placement({ path, snapshot: { clue: 'רמז', answer, length: path.length } })],
    })
  const at = (r, c) => ({ r, c })
  passes(
    'path-shape: a turn after the first cell passes',
    () => shaped([at(0, 1), at(1, 1), at(2, 1)], 'שמש'),
    'path-shape'
  )
  fires('path-shape: a turn after two cells fails', () => shaped([at(0, 1), at(0, 2), at(1, 2)], 'שמש'), 'path-shape')
  fires('path-shape: a second turn fails', () => shaped([at(0, 1), at(1, 1), at(1, 2)], 'שמש'), 'path-shape')
  passes('path-shape: a broken path reports adjacency only', () => shaped([at(0, 1), at(2, 2)], 'שמ'), 'path-shape')

  // structure: size and placement count.
  passes('structure: 21 x 21 passes', () => board({ rows: 21, cols: 21, placements: [] }), 'structure')
  fires('structure: 22 rows fails', () => board({ rows: 22, cols: 4, placements: [] }), 'structure')
  fires('structure: 22 cols fails', () => board({ rows: 1, cols: 22, placements: [] }), 'structure')
  const tooMany = (n) =>
    validateBoard(board({ placements: Array.from({ length: n }, (_, i) => placement({ id: `p${i}` })) })).errors.filter(
      (e) => e.rule === 'structure' && /maximum/.test(e.message)
    )
  it('structure: 150 placements passes', () => expect(tooMany(150)).toEqual([]))
  it('structure: 151 placements fails', () => expect(tooMany(151)).not.toEqual([]))

  // clue-text.
  passes('clue-text: normal clue passes', () => withSnapshot({ clue: 'כוכב בשמיים' }), 'clue-text')
  passes('clue-text: 200 chars passes', () => withSnapshot({ clue: 'א'.repeat(200) }), 'clue-text')
  fires('clue-text: empty fails', () => withSnapshot({ clue: '' }), 'clue-text')
  fires('clue-text: whitespace-only fails', () => withSnapshot({ clue: '   ' }), 'clue-text')
  fires('clue-text: 201 chars fails', () => withSnapshot({ clue: 'א'.repeat(201) }), 'clue-text')
  fires('clue-text: non-string fails', () => withSnapshot({ clue: 5 }), 'clue-text')
  fires('clue-text: control char fails', () => withSnapshot({ clue: 'רמז\u0007' }), 'clue-text')
  fires('clue-text: bidi override fails', () => withSnapshot({ clue: 'רמז\u202e' }), 'clue-text')
  fires('clue-text: bidi isolate fails', () => withSnapshot({ clue: 'רמז\u2067' }), 'clue-text')

  // answer-charset.
  passes('answer-charset: Hebrew passes', () => withSnapshot({ answer: 'שמש' }), 'answer-charset')
  passes('answer-charset: final letter passes', () => withSnapshot({ answer: 'שלום' }), 'answer-charset')
  passes('answer-charset: space between words passes', () => withSnapshot({ answer: 'שם טוב' }), 'answer-charset')
  fires('answer-charset: double space fails', () => withSnapshot({ answer: 'שם  טוב' }), 'answer-charset')
  fires('answer-charset: outer space fails', () => withSnapshot({ answer: ' שם' }), 'answer-charset')
  fires('answer-charset: English fails', () => withSnapshot({ answer: 'SUN' }), 'answer-charset')
  fires('answer-charset: mixed fails', () => withSnapshot({ answer: 'שמ1' }), 'answer-charset')
  fires('answer-charset: empty fails', () => withSnapshot({ answer: '' }), 'answer-charset')
  fires('answer-charset: 31 letters fails', () => withSnapshot({ answer: 'א'.repeat(31) }), 'answer-charset')
  passes('answer-charset: failure skips length-match', () => withSnapshot({ answer: 'ABCDE' }), 'length-match')

  // Existing rules still fire.
  fires('length-match still fires', () => withSnapshot({ answer: 'שמשש' }), 'length-match')
  fires('missing snapshot still fires', () => board({ placements: [placement({ snapshot: undefined })] }), 'snapshot')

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
  const dupWarnings = (b) => validateBoard(b).warnings.filter((w) => w.rule === 'clue-duplicate')
  it('clue-long: warns over 40 characters, without an error', () => {
    const long = (n) => {
      const b = twoPlacements('c-1', 'c-2')
      b.placements[0].snapshot = { ...b.placements[0].snapshot, clue: 'א'.repeat(n) }
      return validateBoard(b)
    }
    expect(long(40).warnings).toEqual([])
    expect(long(41).warnings.map((w) => w.rule)).toEqual(['clue-long'])
    expect(long(41).errors).toEqual([])
  })
  it('clue-duplicate: same clueId twice warns once', () =>
    expect(dupWarnings(twoPlacements('c-1', 'c-1'))).toHaveLength(1))
  it('clue-duplicate: is not an error', () => expect(rules(twoPlacements('c-1', 'c-1'))).toEqual([]))
  it('clue-duplicate: different clueIds do not warn', () =>
    expect(dupWarnings(twoPlacements('c-1', 'c-2'))).toEqual([]))
  it('clue-duplicate: placements without clueId do not warn', () =>
    expect(dupWarnings(twoPlacements(undefined, undefined))).toEqual([]))

  const strict = { requireClueId: true }
  it('clue-uncommitted: fires with requireClueId', () => expect(rules(board(), strict)).toContain('clue-uncommitted'))
  passes('clue-uncommitted: off by default', () => board(), 'clue-uncommitted')
  it('clue-uncommitted: linked placement passes', () =>
    expect(rules(board({ placements: [placement({ clueId: 'c-1' })] }), strict)).not.toContain('clue-uncommitted'))
  it('clue-uncommitted: reports the placement id', () =>
    expect(validateBoard(board(), strict).errors).toContainEqual(
      expect.objectContaining({ rule: 'clue-uncommitted', placementId: 'p1' })
    ))
})

describe('description', () => {
  const errorsFor = (description) =>
    validateBoard({ rows: 1, cols: 1, cells: [[{ role: 'open' }]], placements: [], description }).errors.map(
      (e) => e.rule
    )

  it('is optional, limited to 300 characters and one line', () => {
    expect(errorsFor(undefined)).not.toContain('description')
    expect(errorsFor('א'.repeat(300))).not.toContain('description')
    expect(errorsFor('א'.repeat(301))).toContain('description')
    expect(errorsFor('שתי\nשורות')).toContain('description')
    expect(errorsFor(5)).toContain('description')
  })
})

describe('pictures', () => {
  // 3 x 4: the picture covers (0,0)-(1,1); its answer leaves it from (0,1).
  const answer = (over = {}) =>
    placement({
      clueCellPos: { r: 0, c: 1 },
      pictureAt: { r: 0, c: 0 },
      path: [
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: '', answer: 'אב', image: 'user-1/pic.webp' },
      ...over,
    })
  const snapshot = (over) => ({ snapshot: { clue: '', answer: 'אב', image: 'user-1/pic.webp', ...over } })
  const other = (over = {}) =>
    placement({
      id: 'p2',
      clueCellPos: { r: 2, c: 0 },
      path: [
        { r: 2, c: 1 },
        { r: 2, c: 2 },
      ],
      snapshot: { clue: 'איפה', answer: 'גן' },
      ...over,
    })
  const withPlacements = (...placements) => board({ rows: 3, placements })

  it('a picture clue with a description has no errors or warnings', () => {
    expect(validateBoard(withPlacements(answer(snapshot({ clue: 'נוף' }))))).toEqual({ errors: [], warnings: [] })
  })

  it('a picture clue with no description is a warning, not an error (ADR 0055)', () => {
    const { errors, warnings } = validateBoard(withPlacements(answer()))
    expect(errors).toEqual([])
    expect(warnings.map((w) => w.rule)).toEqual(['image-no-description'])
    expect(validateBoard(withPlacements(answer(snapshot({ clue: '  ' })))).warnings).toHaveLength(1)
  })

  it('a description with no visible characters counts as missing', () => {
    for (const clue of ['\u200B\u200B', '\u200F', ' \u200B ']) {
      const { errors, warnings } = validateBoard(withPlacements(answer(snapshot({ clue }))))
      expect(errors).toEqual([])
      expect(warnings.map((w) => w.rule)).toEqual(['image-no-description'])
    }
    expect(validateBoard(withPlacements(answer(snapshot({ clue: '\u200Fנוף\u200B' })))).warnings).toEqual([])
  })

  fires('outside the grid', () => withPlacements(answer({ pictureAt: { r: 2, c: 0 } })), 'image-bounds')
  fires('no position', () => withPlacements(answer({ pictureAt: undefined })), 'image-bounds')
  fires('no file', () => withPlacements(answer(snapshot({ image: undefined }))), 'image-src')
  fires('a URL as the file', () => withPlacements(answer(snapshot({ image: 'https://a.test/a.webp' }))), 'image-src')
  fires('a parent folder in the file', () => withPlacements(answer(snapshot({ image: '../a.webp' }))), 'image-src')
  fires('a long description', () => withPlacements(answer(snapshot({ clue: 'א'.repeat(101) }))), 'image-alt')
  fires('a clue cell off the picture', () => withPlacements(answer({ pictureAt: { r: 1, c: 0 } })), 'image-clue-cell')
  fires('covering an answer path', () => withPlacements(answer({ pictureAt: { r: 0, c: 1 } })), 'image-path')
  fires(
    'another clue under it',
    () => withPlacements(answer(), other({ clueCellPos: { r: 1, c: 1 }, path: [{ r: 2, c: 1 }] })),
    'image-clue'
  )
  fires(
    'overlapping pictures',
    () => withPlacements(answer(), answer({ id: 'p2', pictureAt: { r: 1, c: 0 }, clueCellPos: { r: 1, c: 1 } })),
    'image-overlap'
  )
  fires('seven pictures', () => withPlacements(...Array(7).fill(answer())), 'structure')
  fires(
    'over a block cell',
    () => {
      const b = withPlacements(answer())
      b.cells[1][1] = { role: 'block' }
      return b
    },
    'image-block'
  )
})
