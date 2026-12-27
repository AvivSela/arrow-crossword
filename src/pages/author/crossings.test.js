import { describe, expect, it } from 'vitest'
import en from '../../copy/author.en.js'
import { validateBoard } from '../../validateBoard'
import { clashOf, clashText } from './crossings'

const run = (cells) => cells.map(([r, c]) => ({ r, c }))
const placement = (id, clueCellPos, cells, answer, clue) => ({
  id,
  clueCellPos,
  path: run(cells),
  snapshot: { clue, answer },
})

describe('crossing clashes', () => {
  // אבג across row 1, and דאה down column 1: they share (1,1).
  const placements = [
    placement(
      'p1',
      { r: 1, c: 0 },
      [
        [1, 1],
        [1, 2],
        [1, 3],
      ],
      'אבג',
      'ראשונה'
    ),
    placement(
      'p2',
      { r: 0, c: 0 },
      [
        [0, 1],
        [1, 1],
        [2, 1],
      ],
      'דהו',
      'שנייה'
    ),
  ]

  it('gives both sides their clue, letter and position', () => {
    const issue = {
      rule: 'crossing-agreement',
      placementId: 'p2',
      message: '',
      crossing: { cell: { r: 1, c: 1 }, letter: 'ה', otherId: 'p1', otherLetter: 'א' },
    }
    expect(clashOf(issue, placements)).toEqual({
      cell: { r: 1, c: 1 },
      sides: [
        { index: 1, letter: 'ה', at: 2 },
        { index: 0, letter: 'א', at: 1 },
      ],
    })
    expect(clashOf({ rule: 'adjacency', placementId: 'p1', message: '' }, placements)).toBeNull()
  })

  it('finds placements whose ids are not strings', () => {
    const issue = {
      rule: 'crossing-agreement',
      placementId: 2,
      message: '',
      crossing: { cell: { r: 1, c: 1 }, letter: 'ה', otherId: '1', otherLetter: 'א' },
    }
    const numbered = placements.map((p, i) => ({ ...p, id: i + 1 }))
    expect(clashOf(issue, numbered).sides.map((side) => side.index)).toEqual([1, 0])
  })

  it('words two clashes on one clue differently', () => {
    const board = {
      id: 'b',
      rows: 4,
      cols: 4,
      cells: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({ role: 'open' }))),
      placements: [
        placements[0],
        placement(
          'p2',
          { r: 2, c: 0 },
          [
            [2, 1],
            [1, 1],
            [1, 2],
          ],
          'דהו',
          'שנייה'
        ),
      ],
    }
    const lines = validateBoard(board)
      .errors.map((e) => clashOf(e, board.placements))
      .filter(Boolean)
      .map(({ sides: [mine, theirs] }) => clashText(en.issues, board.placements, mine, theirs))
    expect(lines).toEqual([
      'Letter 2 of the answer is ה, but Clue 1 ("ראשונה") puts א in the same cell.',
      'Letter 3 of the answer is ו, but Clue 1 ("ראשונה") puts ב in the same cell.',
    ])
  })
})
