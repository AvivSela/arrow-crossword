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
  // 3 x 4: the picture covers (0,0)-(1,1); one answer leaves it from (0,1), one from (1,0) downwards.
  const answers = [
    placement({
      clueCellPos: { r: 0, c: 1 },
      path: [
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'מי', answer: 'אב' },
    }),
    placement({
      id: 'p2',
      clueCellPos: { r: 1, c: 0 },
      path: [
        { r: 2, c: 0 },
        { r: 2, c: 1 },
      ],
      snapshot: { clue: 'איפה', answer: 'גן' },
    }),
  ]
  const image = (over = {}) => ({ r: 0, c: 0, src: 'user-1/pic.webp', ...over })
  const withImages = (images, over = {}) => board({ rows: 3, placements: answers, images, ...over })

  it('a picture with one answer has no errors or warnings', () =>
    expect(validateBoard(withImages([image()], { placements: [answers[0]] }))).toEqual({ errors: [], warnings: [] }))
  fires('two answers', () => withImages([image()]), 'image-answers')
  fires('no answer', () => withImages([image()], { placements: [] }), 'image-unused')
  it('a pathless answer counts', () => {
    const pending = { ...answers[0], path: [] }
    const rules = validateBoard(withImages([image()], { placements: [pending] })).errors.map((e) => e.rule)
    expect(rules).not.toContain('image-unused')
  })

  fires('outside the grid', () => withImages([image({ r: 2 })]), 'image-bounds')
  fires('malformed position', () => withImages([image({ r: undefined })]), 'image-bounds')
  fires('overlapping pictures', () => withImages([image(), image({ r: 1 })]), 'image-overlap')
  fires('covering an answer path', () => withImages([image({ c: 2 })]), 'image-path')
  fires('a URL as src', () => withImages([image({ src: 'https://example.com/a.webp' })]), 'image-src')
  fires('a parent folder in src', () => withImages([image({ src: '../a.webp' })]), 'image-src')
  fires('a long alt', () => withImages([image({ alt: 'א'.repeat(101) })]), 'image-alt')
  fires('not an array', () => withImages({}), 'structure')
  fires('seven pictures', () => withImages(Array(7).fill(image())), 'structure')
  fires(
    'over a block cell',
    () => {
      const b = withImages([image()])
      b.cells[1][1] = { role: 'block' }
      return b
    },
    'image-block'
  )
})
