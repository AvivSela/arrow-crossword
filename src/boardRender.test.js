import { describe, expect, it, vi } from 'vitest'
import {
  analyzeBoard,
  boardFill,
  cellKey,
  direction,
  displayArrow,
  expectedLetter,
  fitsPattern,
  getCellInfo,
  gridPattern,
  isAdjacent,
  isSolved,
  layoutClues,
  normalizeLetter,
  pictureAt,
  pictures,
  wordLengths,
} from './boardRender'

describe('wordLengths', () => {
  it('gives one length for a single word', () => {
    expect(wordLengths('שמש')).toEqual([3])
  })

  it('counts the letters of each word', () => {
    expect(wordLengths('בית ספר')).toEqual([3, 3])
    expect(wordLengths(' תפוח  עץ ')).toEqual([4, 2])
  })

  it('counts final letters as letters', () => {
    expect(wordLengths('עץ רך')).toEqual([2, 2])
  })
})

describe('gridPattern', () => {
  const at = (answer, ...path) => ({ clueCellPos: { r: 9, c: 9 }, snapshot: { clue: '', answer }, path })
  const p = (r, c) => ({ r, c })
  const across = at('', p(0, 0), p(0, 1), p(0, 2))

  it('is all empty without a crossing', () =>
    expect(gridPattern([across, at('אב', p(2, 0), p(2, 1))], 0)).toEqual([null, null, null]))
  it('takes the crossing letter from the middle of another answer', () =>
    expect(gridPattern([across, at('אבג', p(1, 1), p(0, 1), p(2, 1))], 0)).toEqual([null, 'ב', null]))
  it('ignores the placement’s own letters', () =>
    expect(gridPattern([at('אבג', ...across.path)], 0)).toEqual([null, null, null]))
  it('counts letters, not spaces, and gives finals as regular letters', () =>
    expect(gridPattern([across, at('א ם', p(1, 0), p(0, 0))], 0)).toEqual(['מ', null, null]))
  it('skips non-Hebrew and missing letters', () =>
    expect(gridPattern([across, at('a', p(0, 0), p(0, 1))], 0)).toEqual([null, null, null]))
  it('takes the first of two answers that disagree', () =>
    expect(gridPattern([across, at('א', p(0, 0)), at('ב', p(0, 0))], 0)).toEqual(['א', null, null]))
})

describe('fitsPattern', () => {
  it('accepts anything against an empty pattern', () => expect(fitsPattern([...'אב'], [])).toBe(true))
  it('matches a final letter against its regular form', () => expect(fitsPattern([...'אם'], [null, 'מ'])).toBe(true))
  it('rejects a different or missing letter', () => {
    expect(fitsPattern([...'אב'], ['ב', null])).toBe(false)
    expect(fitsPattern([...'א'], [null, 'ב'])).toBe(false)
  })
})

const open = { role: 'open' }
const block = { role: 'block' }
const snap = (answer) => ({ clue: 'x', answer, length: answer.length })

// 3x3: (0,0) holds two clues (p1 down-then-right, p2 right), (2,0) holds p3
// (right, then up through p1's middle cell), (2,2) is open but on no path.
// p1 and p3 cross at (1,1) and agree on ב.
function makeBoard() {
  return {
    rows: 3,
    cols: 3,
    cells: [
      [open, open, open],
      [open, open, open],
      [open, open, open],
    ],
    placements: [
      {
        id: 'p1',
        clueCellPos: { r: 0, c: 0 },
        path: [
          { r: 1, c: 0 },
          { r: 1, c: 1 },
          { r: 1, c: 2 },
        ],
        snapshot: snap('אבג'),
      },
      {
        id: 'p2',
        clueCellPos: { r: 0, c: 0 },
        path: [
          { r: 0, c: 1 },
          { r: 0, c: 2 },
        ],
        snapshot: snap('הו'),
      },
      {
        id: 'p3',
        clueCellPos: { r: 2, c: 0 },
        path: [
          { r: 2, c: 1 },
          { r: 1, c: 1 },
        ],
        snapshot: snap('דב'),
      },
    ],
  }
}

describe('cellKey / isAdjacent', () => {
  it('builds "r,c" keys', () => {
    expect(cellKey(2, 5)).toBe('2,5')
  })
  it('isAdjacent accepts orthogonal neighbours only', () => {
    expect(isAdjacent({ r: 1, c: 1 }, { r: 1, c: 2 })).toBe(true)
    expect(isAdjacent({ r: 1, c: 1 }, { r: 2, c: 2 })).toBe(false)
    expect(isAdjacent({ r: 1, c: 1 }, { r: 1, c: 1 })).toBe(false)
    expect(isAdjacent({ r: 1, c: 1 }, { r: 1, c: 3 })).toBe(false)
  })
})

describe('direction', () => {
  const o = { r: 1, c: 1 }
  it('maps each neighbour to its logical direction', () => {
    expect(direction(o, { r: 0, c: 1 })).toBe('up')
    expect(direction(o, { r: 2, c: 1 })).toBe('down')
    expect(direction(o, { r: 1, c: 0 })).toBe('left')
    expect(direction(o, { r: 1, c: 2 })).toBe('right')
  })
  it('throws on diagonal, identical or distant cells', () => {
    expect(() => direction(o, { r: 2, c: 2 })).toThrow(/adjacent/)
    expect(() => direction(o, o)).toThrow(/adjacent/)
    expect(() => direction(o, { r: 1, c: 3 })).toThrow(/adjacent/)
  })
})

describe('displayArrow (RTL)', () => {
  it('mirrors left/right only when rtl', () => {
    expect(displayArrow('left', true)).toBe('right')
    expect(displayArrow('right', true)).toBe('left')
    expect(displayArrow('left', false)).toBe('left')
    expect(displayArrow('right', false)).toBe('right')
  })
  it('never changes up/down', () => {
    expect(displayArrow('up', true)).toBe('up')
    expect(displayArrow('down', true)).toBe('down')
  })
})

describe('analyzeBoard', () => {
  it('maps clue cells to their placements and path cells to entries with index', () => {
    const board = makeBoard()
    const { clueCells, pathCells } = analyzeBoard(board)
    expect(clueCells.get('0,0').map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(clueCells.get('2,0').map((p) => p.id)).toEqual(['p3'])
    expect(pathCells.get('1,0')).toEqual([{ placement: board.placements[0], index: 0 }])
  })
  it('records a crossing as two entries on one cell', () => {
    const { pathCells } = analyzeBoard(makeBoard())
    expect(pathCells.get('1,1').map((e) => [e.placement.id, e.index])).toEqual([
      ['p1', 1],
      ['p3', 1],
    ])
  })
  it('handles a board with no placements', () => {
    const { clueCells, pathCells } = analyzeBoard({ placements: [] })
    expect(clueCells.size).toBe(0)
    expect(pathCells.size).toBe(0)
  })
  it('throws when a cell holds more than two clues', () => {
    const board = makeBoard()
    board.placements.push({ ...board.placements[0], id: 'p4' })
    expect(() => analyzeBoard(board)).toThrow(/more than 2 clues/)
  })
})

describe('getCellInfo', () => {
  const board = makeBoard()
  const analysis = analyzeBoard(board)

  it('classifies block, clue, answer and empty cells', () => {
    const b = makeBoard()
    b.cells[2][2] = block
    expect(getCellInfo(b, analyzeBoard(b), 2, 2)).toEqual({ type: 'block' })
    expect(getCellInfo(board, analysis, 0, 0).type).toBe('clue')
    expect(getCellInfo(board, analysis, 1, 0).type).toBe('answer')
    expect(getCellInfo(board, analysis, 2, 2)).toEqual({ type: 'empty' })
  })

  it('returns logical arrows when rtl is off', () => {
    const [a, b] = getCellInfo(board, analysis, 0, 0).clues
    expect(a.arrowDirection).toBe('down')
    expect(a.turnDirection).toBe('right')
    expect(b.arrowDirection).toBe('right')
    expect(b.turnDirection).toBeNull()
  })

  it('mirrors left/right with rtl but leaves stored coordinates untouched', () => {
    const before = JSON.stringify(board)
    const [a, b] = getCellInfo(board, analysis, 0, 0, { rtl: true }).clues
    // p1 goes down then logically right (c increasing): shown as left on the RTL grid.
    expect(a.arrowDirection).toBe('down')
    expect(a.turnDirection).toBe('left')
    expect(b.arrowDirection).toBe('left')
    expect(JSON.stringify(board)).toBe(before)
    expect(a.placement.path[1]).toEqual({ r: 1, c: 1 })
  })

  it('derives a vertical turn and keeps array order for a two-clue cell', () => {
    const { clues } = getCellInfo(board, analysis, 2, 0, { rtl: true })
    expect(clues).toHaveLength(1)
    expect(clues[0].arrowDirection).toBe('left') // logical right, mirrored
    expect(clues[0].turnDirection).toBe('up')
    expect(getCellInfo(board, analysis, 0, 0).clues.map((c) => c.placement.id)).toEqual(['p1', 'p2'])
  })

  it('has no turn for a single-cell path', () => {
    const b = makeBoard()
    b.placements = [{ ...b.placements[0], path: [{ r: 1, c: 0 }], snapshot: snap('א') }]
    const { clues } = getCellInfo(b, analyzeBoard(b), 0, 0)
    expect(clues[0].turnDirection).toBeNull()
  })

  it('throws when the clue cell is not adjacent to path[0]', () => {
    const b = makeBoard()
    b.placements[0].path[0] = { r: 2, c: 2 }
    expect(() => getCellInfo(b, analyzeBoard(b), 0, 0)).toThrow(/adjacent/)
  })
})

describe('layoutClues', () => {
  const clue = (arrowDirection, turnDirection = null) => ({ arrowDirection, turnDirection })

  it('is single for fewer than two clues', () => {
    const one = [clue('down')]
    expect(layoutClues(one)).toEqual({ orientation: 'single', clues: one })
    expect(layoutClues([]).orientation).toBe('single')
  })
  it('places two same-edge vertical clues side by side, left-bending one on the right', () => {
    const straight = clue('down')
    const bendsLeft = clue('down', 'left')
    const out = layoutClues([bendsLeft, straight])
    expect(out.orientation).toBe('side')
    expect(out.clues).toEqual([straight, bendsLeft])
  })
  it('puts a right-bending clue on the left', () => {
    const straight = clue('up')
    const bendsRight = clue('up', 'right')
    expect(layoutClues([straight, bendsRight]).clues).toEqual([bendsRight, straight])
  })
  it('stacks otherwise: up on top, down at the bottom', () => {
    const down = clue('down')
    const up = clue('up')
    const side = clue('left')
    const out = layoutClues([down, up])
    expect(out.orientation).toBe('stacked')
    expect(out.clues).toEqual([up, down])
    expect(layoutClues([down, side]).clues).toEqual([side, down])
  })
  it('does not mutate its input', () => {
    const input = [clue('down'), clue('up')]
    const copy = [...input]
    layoutClues(input)
    expect(input).toEqual(copy)
  })
})

describe('normalizeLetter', () => {
  it('maps final forms to regular letters', () => {
    expect(normalizeLetter('ך')).toBe('כ')
    expect(normalizeLetter('ם')).toBe('מ')
    expect(normalizeLetter('ן')).toBe('נ')
    expect(normalizeLetter('ף')).toBe('פ')
    expect(normalizeLetter('ץ')).toBe('צ')
  })
  it('keeps regular Hebrew letters and rejects everything else', () => {
    expect(normalizeLetter('א')).toBe('א')
    expect(normalizeLetter('ת')).toBe('ת')
    expect(normalizeLetter('a')).toBeNull()
    expect(normalizeLetter('1')).toBeNull()
    expect(normalizeLetter('')).toBeNull()
  })
})

describe('expectedLetter', () => {
  const analysis = analyzeBoard(makeBoard())
  it('returns the letter at the path index', () => {
    expect(expectedLetter(analysis, '1,0')).toBe('א')
    expect(expectedLetter(analysis, '0,2')).toBe('ו')
  })
  it('agrees on a crossing cell', () => {
    expect(expectedLetter(analysis, '1,1')).toBe('ב')
  })
  it('returns null for a cell on no path', () => {
    expect(expectedLetter(analysis, '2,2')).toBeNull()
    expect(expectedLetter(analysis, '0,0')).toBeNull()
  })
  it('normalizes final letters in the answer', () => {
    const b = makeBoard()
    b.placements = [{ ...b.placements[1], snapshot: snap('הם') }]
    expect(expectedLetter(analyzeBoard(b), '0,2')).toBe('מ')
  })
})

describe('boardFill', () => {
  const analysis = analyzeBoard(makeBoard())
  const full = { '1,0': 'א', '1,1': 'ב', '1,2': 'ג', '0,1': 'ה', '0,2': 'ו', '2,1': 'ד' }
  const rest = { ...full }
  delete rest['0,2']

  it('is partial while an answer cell is empty, whatever else is pencil', () => {
    expect(boardFill(analysis, {}, {})).toBe('partial')
    expect(boardFill(analysis, rest, {})).toBe('partial')
    expect(boardFill(analysis, {}, { '0,2': 'ו' })).toBe('partial')
  })
  it('is pencil when every cell has a letter and one is pencil, right or wrong', () => {
    expect(boardFill(analysis, rest, { '0,2': 'ו' })).toBe('pencil')
    expect(boardFill(analysis, { ...rest, '1,1': 'ג' }, { '0,2': 'א' })).toBe('pencil')
  })
  it('is full when every cell has a pen letter, right or wrong', () => {
    expect(boardFill(analysis, full, {})).toBe('full')
    expect(boardFill(analysis, { ...full, '1,1': 'ג' }, {})).toBe('full')
  })
})

describe('isSolved', () => {
  const full = { '1,0': 'א', '1,1': 'ב', '1,2': 'ג', '0,1': 'ה', '0,2': 'ו', '2,1': 'ד' }

  it('is true when every path cell holds its letter (crossing shared)', () => {
    expect(isSolved(makeBoard(), full)).toBe(true)
  })
  it('is false when empty, partial or wrong', () => {
    expect(isSolved(makeBoard(), {})).toBe(false)
    const partial = { ...full }
    delete partial['0,2']
    expect(isSolved(makeBoard(), partial)).toBe(false)
    expect(isSolved(makeBoard(), { ...full, '1,1': 'ג' })).toBe(false)
  })
  it('accepts a regular letter for a final-form answer', () => {
    const b = makeBoard()
    b.placements = [{ ...b.placements[1], snapshot: snap('הם') }]
    expect(isSolved(b, { '0,1': 'ה', '0,2': 'מ' })).toBe(true)
  })
  it('logs and returns false on an answer/path length mismatch', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const b = makeBoard()
    b.placements[1].snapshot = snap('הוז')
    expect(isSolved(b, full)).toBe(false)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
  it('is vacuously true with no placements', () => {
    expect(isSolved({ placements: [] }, {})).toBe(true)
  })
})

describe('answers with spaces', () => {
  const path = [
    { r: 0, c: 1 },
    { r: 0, c: 2 },
    { r: 0, c: 3 },
    { r: 0, c: 4 },
  ]
  const placement = {
    id: 'p1',
    clueCellPos: { r: 0, c: 0 },
    path,
    snapshot: { clue: 'x', answer: 'שם טו', length: 4 },
  }
  const board = { rows: 1, cols: 5, cells: [Array(5).fill({ role: 'open' })], placements: [placement] }

  it('gives the cell after a word break the next letter', () => {
    expect(expectedLetter(analyzeBoard(board), '0,3')).toBe('ט')
  })
  it('is solved by the letters alone', () => {
    expect(isSolved(board, { '0,1': 'ש', '0,2': 'מ', '0,3': 'ט', '0,4': 'ו' })).toBe(true)
  })
})

describe('pictures', () => {
  const open = { role: 'open' }
  const answer = {
    clueCellPos: { r: 1, c: 1 },
    pictureAt: { r: 0, c: 0 },
    path: [{ r: 1, c: 2 }],
    snapshot: { clue: '', answer: 'א', image: 'u/a.webp' },
  }
  const board = { cells: Array.from({ length: 2 }, () => [open, open, open]), placements: [answer] }

  it('derives them from the placements', () => {
    expect(pictures(board.placements)).toEqual([{ r: 0, c: 0, src: 'u/a.webp', placement: answer }])
    const described = { ...answer, snapshot: { clue: 'נוף', answer: 'א' } }
    expect(pictures([described])[0]).toMatchObject({ src: '', alt: 'נוף' })
    expect(pictureAt(board.placements, 1, 1)?.placement).toBe(answer)
    expect(pictureAt(board.placements, 1, 2)).toBeUndefined()
  })

  it('takes only the position from pictureAt', () => {
    const extra = { ...answer, pictureAt: { r: 0, c: 0, alt: 'x', src: 'y' } }
    expect(pictures([extra])).toEqual([{ r: 0, c: 0, src: 'u/a.webp', placement: extra }])
  })

  it('covers four cells, anchored at the top-left, with the arrow in the clue cell', () => {
    const analysis = analyzeBoard(board)
    const at = (r, c) => getCellInfo(board, analysis, r, c, { rtl: true })
    expect(at(0, 0)).toMatchObject({ type: 'image', anchor: true, clues: [] })
    expect(at(0, 1)).toMatchObject({ type: 'image', anchor: false, clues: [] })
    expect(at(1, 1)).toMatchObject({ type: 'image', clues: [{ arrowDirection: 'left', placement: answer }] })
    expect(at(0, 2).type).toBe('empty')
  })

  it('keeps a picture whole over a block cell', () => {
    const cells = [
      [open, { role: 'block' }, open],
      [open, open, open],
    ]
    const blocked = { ...board, cells }
    expect(getCellInfo(blocked, analyzeBoard(blocked), 0, 1).type).toBe('image')
  })

  it('refuses overlapping pictures', () => {
    const other = { ...answer, clueCellPos: { r: 1, c: 2 }, pictureAt: { r: 1, c: 1 }, path: [{ r: 0, c: 2 }] }
    expect(() => analyzeBoard({ ...board, placements: [answer, other] })).toThrow('two images')
  })
})
