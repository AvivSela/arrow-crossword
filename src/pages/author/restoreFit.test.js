import { describe, expect, it } from 'vitest'
import { restoreProblems } from './restoreFit.js'

const open = { role: 'open' }
const at = (r, c) => ({ r, c })
const draft = (placements = [], blocked = []) => ({
  rows: 4,
  cols: 4,
  cells: Array.from({ length: 4 }, (_, r) =>
    Array.from({ length: 4 }, (_, c) => (blocked.some((q) => q.r === r && q.c === c) ? { role: 'block' } : open))
  ),
  placements,
})
const clue = (clueCellPos, path = [], pictureAt) => ({
  clueCellPos,
  path,
  snapshot: { clue: '', answer: '' },
  ...(pictureAt && { pictureAt }),
})
const text = clue(at(0, 0), [at(0, 1), at(0, 2)])
const picture = clue(at(2, 0), [at(2, 2)], at(2, 0))

describe('restoreProblems', () => {
  it('finds nothing on a free board, or where paths cross or a clue shares the cell', () => {
    expect(restoreProblems(draft(), text)).toEqual([])
    expect(restoreProblems(draft(), picture)).toEqual([])
    expect(restoreProblems(draft([clue(at(0, 0)), clue(at(1, 1), [at(0, 1)])]), text)).toEqual([])
  })

  it.each([
    ['a blocked clue cell', draft([], [at(0, 0)]), 'blocked:0,0'],
    ['a blocked path cell', draft([], [at(0, 2)]), 'blocked:0,2'],
    ['a clue cell on a path', draft([clue(at(1, 0), [at(0, 0)])]), 'onPath:0,0'],
    ['a full clue cell', draft([clue(at(0, 0)), clue(at(0, 0))]), 'full:0,0'],
    ['a clue on the path', draft([clue(at(0, 2))]), 'clue:0,2'],
    ['a picture over the path', draft([clue(at(1, 3), [], at(0, 2))]), 'underPicture:0,2'],
    ['a picture over the clue cell', draft([clue(at(1, 1), [], at(0, 0))]), 'underPicture:0,0'],
  ])('reports %s', (_, board, problem) => {
    expect(restoreProblems(board, text)).toContain(problem)
  })

  it.each([
    ['a clue inside the picture', draft([clue(at(3, 1))]), 'pictureTaken:3,1'],
    ['a path through the picture', draft([clue(at(3, 3), [at(3, 1)])]), 'pictureTaken:3,1'],
    ['a blocked picture cell', draft([], [at(3, 1)]), 'blocked:3,1'],
    [
      'one picture too many',
      draft(Array.from({ length: 6 }, () => clue(at(0, 0), [], at(0, 0)))),
      'tooManyPictures:2,0',
    ],
  ])('reports, for a picture, %s', (_, board, problem) => {
    expect(restoreProblems(board, picture)).toContain(problem)
  })
})
