// Bail-out paths and geometry rules of validateBoard not hit by validateBoard.test.js.

import { describe, it, expect } from 'vitest'
import { validateBoard } from './validateBoard.js'

const open = (rows, cols) => Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ role: 'open' })))
const p = (over = {}) => ({
  id: 'p1',
  clueCellPos: { r: 0, c: 0 },
  path: [
    { r: 0, c: 1 },
    { r: 0, c: 2 },
    { r: 0, c: 3 },
  ],
  snapshot: { clue: 'רמז', answer: 'שמש', length: 3 },
  ...over,
})
const b = (over = {}) => ({ rows: 1, cols: 4, cells: open(1, 4), placements: [p()], ...over })
const rules = (board) => validateBoard(board).errors.map((e) => e.rule)

describe('validateBoard bail-outs', () => {
  it.each([
    ['zero rows', { rows: 0 }],
    ['fractional rows', { rows: 2.5 }],
    ['string rows', { rows: '3' }],
    ['zero cols', { cols: 0 }],
  ])('structure: %s', (_, over) => {
    expect(rules(b(over))).toEqual(['structure'])
  })

  it('structure: null board does not throw', () => {
    expect(rules(null)).toEqual(['structure'])
  })

  it.each([
    ['wrong row count', { cells: open(2, 4) }],
    ['row not an array', { cells: [null] }],
    ['wrong row length', { cells: open(1, 3) }],
    ['cells missing', { cells: undefined }],
  ])('structure: cells with %s', (_, over) => {
    expect(rules(b(over))).toEqual(['structure'])
  })

  it.each([
    ['unknown role', [[{ role: 'foo' }, { role: 'open' }, { role: 'open' }, { role: 'open' }]]],
    ['null cell', [[null, { role: 'open' }, { role: 'open' }, { role: 'open' }]]],
  ])('structure: cell with %s', (_, cells) => {
    expect(rules(b({ cells, placements: [] }))).toEqual(['structure'])
  })

  it.each([null, {}])('structure: placements %j is not an array', (placements) => {
    expect(rules(b({ placements }))).toEqual(['structure'])
  })

  it.each([
    ['empty', { path: [] }],
    ['missing', { path: undefined }],
  ])('structure: %s path', (_, over) => {
    expect(rules(b({ placements: [p(over)] }))).toContain('structure')
  })
})

describe('validateBoard geometry', () => {
  it.each([
    ['negative', { r: -1, c: 0 }],
    ['past the grid', { r: 0, c: 9 }],
    ['undefined', undefined],
  ])('in-bounds: %s clueCellPos', (_, pos) => {
    expect(rules(b({ placements: [p({ clueCellPos: pos })] }))).toContain('in-bounds')
  })

  it('in-bounds: path cell outside the grid, mid-path', () => {
    const path = [
      { r: 0, c: 1 },
      { r: 5, c: 2 },
      { r: 0, c: 3 },
    ]
    const errs = validateBoard(b({ placements: [p({ path })] })).errors
    expect(errs.some((e) => e.rule === 'in-bounds' && /path\[1\]/.test(e.message))).toBe(true)
  })

  it('adjacency: clue cell not next to path[0]', () => {
    const path = [
      { r: 0, c: 2 },
      { r: 0, c: 3 },
      { r: 0, c: 4 },
    ]
    expect(rules(b({ cols: 5, cells: open(1, 5), placements: [p({ path })] }))).toContain('adjacency')
  })

  it.each([
    [
      'diagonal',
      [
        { r: 0, c: 1 },
        { r: 1, c: 2 },
        { r: 1, c: 3 },
      ],
    ],
    [
      'gap',
      [
        { r: 0, c: 1 },
        { r: 0, c: 3 },
        { r: 1, c: 3 },
      ],
    ],
  ])('adjacency: %s step', (_, path) => {
    expect(rules(b({ rows: 2, cells: open(2, 4), placements: [p({ path })] }))).toContain('adjacency')
  })
})

describe('validateBoard crossings', () => {
  // A vertical word crossing the horizontal one at (1,1).
  const grid = { rows: 3, cols: 4, cells: open(3, 4) }
  const horiz = (answer = 'שמש') =>
    p({
      id: 'h',
      clueCellPos: { r: 1, c: 0 },
      path: [
        { r: 1, c: 1 },
        { r: 1, c: 2 },
        { r: 1, c: 3 },
      ],
      snapshot: { clue: 'א', answer, length: 3 },
    })
  const vert = (answer) =>
    p({
      id: 'v',
      clueCellPos: { r: 0, c: 1 },
      path: [
        { r: 1, c: 1 },
        { r: 2, c: 1 },
      ],
      snapshot: { clue: 'ב', answer, length: 2 },
    })

  it('crossing-agreement: different letters fail', () => {
    expect(rules({ ...grid, placements: [horiz(), vert('דג')] })).toContain('crossing-agreement')
  })

  it('crossing-agreement: reports the cell, both letters and the other placement', () => {
    const [first, second] = [horiz(), vert('דג')]
    const { errors } = validateBoard({ ...grid, placements: [first, second] })
    const { crossing } = errors.find((e) => e.rule === 'crossing-agreement')
    expect(crossing).toMatchObject({ otherId: first.id, letter: 'ד', otherLetter: 'ש' })
    expect(first.path).toContainEqual(crossing.cell)
    expect(second.path).toContainEqual(crossing.cell)
  })

  it('crossing-agreement: same letter passes', () => {
    expect(rules({ ...grid, placements: [horiz(), vert('שג')] })).not.toContain('crossing-agreement')
  })

  it('crossing-agreement: final and regular forms agree', () => {
    expect(rules({ ...grid, placements: [horiz('מכם'), vert('םג')] })).not.toContain('crossing-agreement')
  })
})

describe('validateBoard clue-in-path', () => {
  it('fails when a clue cell lies on another placement path', () => {
    const board = {
      rows: 1,
      cols: 4,
      cells: open(1, 4),
      placements: [
        p({
          id: 'a',
          path: [
            { r: 0, c: 1 },
            { r: 0, c: 2 },
          ],
          snapshot: { clue: 'א', answer: 'שמ', length: 2 },
        }),
        p({
          id: 'b',
          clueCellPos: { r: 0, c: 2 },
          path: [{ r: 0, c: 3 }],
          snapshot: { clue: 'ב', answer: 'ש', length: 1 },
        }),
      ],
    }
    expect(rules(board)).toContain('clue-in-path')
  })
})

describe('validateBoard placement ids and blocks', () => {
  it('names a placement without an id by its index', () => {
    const [error] = validateBoard(b({ placements: [p({ id: undefined, path: [] })] })).errors
    expect(error.placementId).toBe('#0')
  })

  it('structure: duplicate placement id', () => {
    const errs = validateBoard(b({ placements: [p(), p()] })).errors
    expect(errs.some((e) => e.rule === 'structure' && /duplicate placement id/.test(e.message))).toBe(true)
  })

  it('warns once for a clue used three times', () => {
    const placements = ['a', 'b', 'c'].map((id) => p({ id, clueId: 'k' }))
    const { warnings } = validateBoard(b({ placements }))
    expect(warnings.map((w) => [w.rule, w.placementId])).toEqual([['clue-duplicate', 'b']])
  })

  it.each([
    ['clue cell', 0, /clueCellPos/],
    ['path cell', 2, /path\[1\]/],
  ])('blocked-cell: %s on a block', (_, c, message) => {
    const cells = open(1, 4)
    cells[0][c] = { role: 'block' }
    const errs = validateBoard(b({ cells })).errors
    expect(errs.map((e) => e.rule)).toEqual(['blocked-cell'])
    expect(errs[0].message).toMatch(message)
  })
})
