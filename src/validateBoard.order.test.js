// The full list of issues, in order and with exact messages: the editor lists them in this order and
// scripts/validate-board.mjs prints the messages.

import { describe, expect, it } from 'vitest'
import { validateBoard } from './validateBoard.js'

const at = (r, c) => ({ r, c })
const grid = (rows, cols) => Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ role: 'open' })))
const issue = (rule, placementId, message, data) => ({ rule, placementId, message, ...data })

// A placement with a clue cell, a path and an answer of that many letters, unless the snapshot says otherwise.
const put = (id, clueCellPos, path, snapshot = {}, over = {}) => ({
  id,
  clueId: `clue-${id}`,
  clueCellPos,
  path,
  snapshot: { clue: 'רמז', answer: 'א'.repeat(path.length), ...snapshot },
  ...over,
})
const picture = (id, pictureAt, clueCellPos, path, snapshot = {}) =>
  put(id, clueCellPos, path, { image: 'u/a.webp', clue: 'נוף', ...snapshot }, { pictureAt })

const outside = (what) => `${what} is outside the 22 x 8 grid (or malformed)`
const altMessage = "a picture's description must be a plain string of at most 100 characters"
const textMessage = 'snapshot.clue must be a string of 1-200 characters'
const controlMessage = 'snapshot.clue contains control or bidi-override characters'
const charset = (answer) => `answer "${answer}" must be 1-30 Hebrew letters (א-ת), with single spaces between words`
const noPath = 'path must be a non-empty array'
const uncommitted = 'clue is not saved to the clue bank yet'

// One board, one row or so per rule. Too tall on purpose: that error does not stop the checks.
function manyBrokenRules() {
  const cells = grid(22, 8)
  cells[2][0] = { role: 'block' }
  cells[2][2] = { role: 'block' }
  cells[19][0] = { role: 'block' }
  cells[21][6] = null
  cells[21][7] = { role: 'wall' }

  const longAnswer = 'א'.repeat(31)
  const placements = [
    put('a', at(0, 0), [at(0, 1), at(0, 2), at(0, 3)], { answer: 'אבג' }, { clueId: 'k' }),
    // ids, clue ids and missing paths
    { id: 'a', path: [] },
    null,
    { id: 'dup1', clueId: 'k' },
    { id: 'dup2', clueId: 'k', path: 'no' },
    // bounds and blocks
    put('oob', at(-1, 0), [at(1, 1), at(1, 8), at(1, 3)]),
    put('nopos', undefined, [null], {}, { snapshot: undefined }),
    put('blk', at(2, 0), [at(2, 1), at(2, 2)]),
    // three clues or more in one cell
    put('c1', at(3, 3), [at(3, 4)]),
    put('c2', at(3, 3), [at(3, 2)]),
    put('c3', at(3, 3), [at(2, 3)]),
    put('c4', at(3, 3), [at(4, 3)]),
    // adjacency and shape
    put('adj', at(5, 0), [at(5, 2), at(5, 4), at(5, 5)]),
    put('bent', at(6, 0), [at(6, 1), at(6, 2), at(7, 2)]),
    // snapshot, definition and answer
    put('numans', at(8, 0), [at(8, 1)], { answer: 5 }),
    put('def1', at(9, 0), [at(9, 1), at(9, 2)], { clue: '', answer: 'AB' }),
    put('def2', at(10, 4), [at(10, 5)], { clue: 'א\n', answer: 'אב' }),
    put('def3', at(4, 0), [at(4, 1)], { clue: 'א'.repeat(201) }),
    put('def4', at(4, 4), [at(4, 5)], { clue: 5 }),
    put('def5', at(4, 6), [at(4, 7)], { clue: 'א'.repeat(41) }, { clueId: 'k5' }),
    put('def6', at(7, 4), [at(7, 5)], { clue: `${'א'.repeat(41)}\u202e`, answer: longAnswer }),
    // crossings: an answer of the wrong length claims no cells
    put('h', at(11, 0), [at(11, 1), at(11, 2), at(11, 3)], { answer: 'אבג' }),
    put('len', at(10, 3), [at(11, 3)], { answer: 'דד' }),
    put('v', at(10, 1), [at(11, 1), at(12, 1)], { answer: 'דה' }),
    put('z', at(11, 4), [at(11, 3), at(11, 2), at(11, 1)], { answer: 'שתם' }),
    // picture definitions
    picture('src', at(13, 0), at(13, 1), [at(13, 2)], { image: 'http://x/a.webp', clue: 5 }),
    picture('nodesc', at(13, 3), at(13, 4), [at(13, 5)], { clue: ' ' }),
    picture('noclue', at(15, 0), at(15, 1), [at(15, 2)], { clue: undefined }),
    picture('long', at(15, 3), at(15, 4), [at(15, 5)], { clue: 'א'.repeat(101) }),
    picture('ctrl', at(15, 6), at(16, 6), [at(16, 5)], { clue: 'א\u0007א' }),
    // picture places
    picture('nowhere', undefined, at(17, 6), [at(17, 7)]),
    picture('prev', at(18, 1), at(18, 2), [at(18, 3)]),
    picture('all', at(18, 0), at(20, 0), [at(21, 0)]),
    put('thru', at(18, 0), [at(17, 0)]),
    put('into', at(20, 1), [at(19, 1)]),
    picture(undefined, at(21, 0), at(21, 1), [at(21, 2)]),
    // clue cells on an answer path
    put('cip1', at(0, 2), [at(1, 2)]),
    put('cip2', at(11, 2), [at(12, 2)]),
  ]
  return { rows: 22, cols: 8, cells, placements, description: 'שתי\nשורות' }
}

describe('validateBoard issue order', () => {
  it('lists every issue of a board that breaks many rules', () => {
    const crossing = (id, r, c, letter, otherLetter) =>
      issue('crossing-agreement', id, `cell (${r},${c}): "${letter}" here but "${otherLetter}" in h`, {
        crossing: { cell: at(r, c), letter, otherId: 'h', otherLetter },
      })

    expect(validateBoard(manyBrokenRules(), { requireClueId: true })).toStrictEqual({
      errors: [
        issue('description', undefined, 'description contains control or bidi-override characters'),
        issue('structure', undefined, 'grid is 22 x 8, the maximum is 21 x 21'),
        issue('structure', undefined, 'cell (21,6) has role undefined, expected "open" or "block"'),
        issue('structure', undefined, 'cell (21,7) has role "wall", expected "open" or "block"'),
        issue('structure', 'a', 'duplicate placement id "a"'),
        issue('clue-uncommitted', 'a', uncommitted),
        issue('structure', 'a', noPath),
        issue('clue-uncommitted', '#2', uncommitted),
        issue('structure', '#2', noPath),
        issue('structure', 'dup1', noPath),
        issue('structure', 'dup2', noPath),
        issue('in-bounds', 'oob', outside('clueCellPos (-1,0)')),
        issue('in-bounds', 'oob', outside('path[1] (1,8)')),
        issue('in-bounds', 'nopos', outside('clueCellPos (undefined,undefined)')),
        issue('in-bounds', 'nopos', outside('path[0] (undefined,undefined)')),
        issue('snapshot', 'nopos', 'missing snapshot.answer (only snapshot-based placements are supported)'),
        issue('blocked-cell', 'blk', 'clueCellPos (2,0) is a block cell'),
        issue('blocked-cell', 'blk', 'path[1] (2,2) is a block cell'),
        issue('clue-cell-capacity', 'c3', 'more than 2 clues in cell (3,3)'),
        issue('adjacency', 'adj', 'clueCellPos (5,0) is not adjacent to path[0] (5,2)'),
        issue('adjacency', 'adj', 'path[0] (5,2) is not adjacent to path[1] (5,4)'),
        issue('path-shape', 'bent', 'the path may turn only after its first cell, and only once'),
        issue('snapshot', 'numans', 'missing snapshot.answer (only snapshot-based placements are supported)'),
        issue('clue-text', 'def1', textMessage),
        issue('answer-charset', 'def1', charset('AB')),
        issue('clue-text', 'def2', controlMessage),
        issue('length-match', 'def2', 'answer "אב" has 2 letters but path has 1 cells'),
        issue('clue-text', 'def3', textMessage),
        issue('clue-text', 'def4', textMessage),
        issue('clue-text', 'def6', controlMessage),
        issue('answer-charset', 'def6', charset('א'.repeat(31))),
        issue('length-match', 'len', 'answer "דד" has 2 letters but path has 1 cells'),
        crossing('v', 11, 1, 'ד', 'א'),
        crossing('z', 11, 3, 'ש', 'ג'),
        crossing('z', 11, 2, 'ת', 'ב'),
        crossing('z', 11, 1, 'מ', 'א'),
        issue('image-src', 'src', 'snapshot.image must be a file name in the board-images bucket'),
        issue('image-alt', 'src', altMessage),
        issue('image-alt', 'noclue', altMessage),
        issue('image-alt', 'long', altMessage),
        issue('image-alt', 'ctrl', altMessage),
        issue('structure', undefined, '9 pictures, the maximum is 6'),
        issue('image-bounds', 'nowhere', 'the picture does not fit inside the grid'),
        issue('image-path', 'prev', 'the picture covers an answer path'),
        issue('image-block', 'all', 'the picture covers a block cell'),
        issue('image-overlap', 'all', 'the picture overlaps another one'),
        issue('image-path', 'all', 'the picture covers an answer path'),
        issue('image-clue-cell', 'all', 'clueCellPos is not under the picture'),
        issue('image-clue', 'all', 'another clue starts from under the picture'),
        issue('image-bounds', '#35', 'the picture does not fit inside the grid'),
        issue('clue-in-path', 'cip1', 'clueCellPos (0,2) is also part of an answer path'),
        issue('clue-in-path', 'cip2', 'clueCellPos (11,2) is also part of an answer path'),
      ],
      warnings: [
        issue('clue-duplicate', 'dup1', 'clue k is used by more than one placement'),
        issue('clue-long', 'def5', 'a clue over 40 characters may not fit in its cell'),
        issue('image-no-description', 'nodesc', 'a picture clue has no description for screen readers'),
      ],
    })
  })

  it('warns about a repeated clue before warning about its definition', () => {
    const placements = [
      put('p1', at(0, 0), [at(0, 1)], {}, { clueId: 'x' }),
      put('p2', at(1, 0), [at(1, 1)], { clue: 'א'.repeat(41) }, { clueId: 'x' }),
    ]
    expect(validateBoard({ rows: 2, cols: 2, cells: grid(2, 2), placements }).warnings.map((w) => w.rule)).toEqual([
      'clue-duplicate',
      'clue-long',
    ])
  })
})

describe('validateBoard descriptions and bail-outs', () => {
  const tooLong = issue('description', undefined, 'description must be a string of at most 300 characters')
  const empty = { rows: 1, cols: 1, cells: grid(1, 1), placements: [] }

  it.each([
    ['too long, with a control character', `${'א'.repeat(300)}\n`],
    ['not a string', 7],
  ])('reports one description error when it is %s', (_, description) => {
    expect(validateBoard({ ...empty, description })).toStrictEqual({ errors: [tooLong], warnings: [] })
  })

  it('stops after bad rows and cols', () => {
    expect(validateBoard({ description: 7, rows: 0, cols: '4' })).toStrictEqual({
      errors: [tooLong, issue('structure', undefined, 'rows/cols must be positive integers, got 0 x 4')],
      warnings: [],
    })
    expect(validateBoard(undefined).errors).toStrictEqual([
      issue('structure', undefined, 'rows/cols must be positive integers, got undefined x undefined'),
    ])
  })

  it('stops after a cells array of the wrong shape', () => {
    expect(validateBoard({ rows: 1, cols: 22, cells: [[]], placements: null })).toStrictEqual({
      errors: [
        issue('structure', undefined, 'grid is 1 x 22, the maximum is 21 x 21'),
        issue('structure', undefined, 'cells must be a 1 x 22 array'),
      ],
      warnings: [],
    })
  })

  it('stops after placements that are not an array', () => {
    expect(validateBoard({ rows: 1, cols: 1, cells: [[{}]] })).toStrictEqual({
      errors: [
        issue('structure', undefined, 'cell (0,0) has role undefined, expected "open" or "block"'),
        issue('structure', undefined, 'placements must be an array'),
      ],
      warnings: [],
    })
  })

  it('reports too many placements before checking each one', () => {
    const placements = Array.from({ length: 151 }, (_, i) => ({ id: `p${i}` }))
    expect(validateBoard({ ...empty, placements }).errors).toStrictEqual([
      issue('structure', undefined, '151 placements, the maximum is 150'),
      ...placements.map(({ id }) => issue('structure', id, noPath)),
    ])
  })
})
