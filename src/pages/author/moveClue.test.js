import { describe, expect, it } from 'vitest'
import { planMove } from './moveClue.js'

const at = (r, c) => ({ r, c })
const draft = (placements, blocked = []) => ({
  rows: 4,
  cols: 4,
  cells: Array.from({ length: 4 }, (_, r) =>
    Array.from({ length: 4 }, (_, c) => ({ role: blocked.some((q) => q.r === r && q.c === c) ? 'block' : 'open' }))
  ),
  placements,
})
const clue = (clueCellPos, path = [], pictureAt) => ({
  clueCellPos,
  path,
  snapshot: { clue: 'x', answer: '' },
  ...(pictureAt && { pictureAt }),
})
const down = clue(at(0, 0), [at(1, 0), at(2, 0)])
const across = clue(at(0, 0), [at(0, 1), at(0, 2)])
const moved = (placement, to, path, pictureAt) => ({
  placement: { ...placement, clueCellPos: to, path, ...(pictureAt && { pictureAt }) },
})

describe('planMove', () => {
  it('moves a clue without a path alone', () => {
    expect(planMove(draft([clue(at(0, 0))]), 0, at(3, 3))).toEqual(moved(clue(at(0, 0)), at(3, 3), []))
  })

  it('keeps the path in place when it can still start at the new cell', () => {
    expect(planMove(draft([down]), 0, at(1, 1))).toEqual(moved(down, at(1, 1), down.path))
  })

  it('shifts the path with the clue when it cannot', () => {
    expect(planMove(draft([down]), 0, at(1, 2))).toEqual(moved(down, at(1, 2), [at(2, 2), at(3, 2)]))
  })

  it('shifts a path that would turn too late from the new cell', () => {
    // Beside the first cell, but the path would then turn after its second cell.
    const bent = clue(at(1, 0), [at(1, 1), at(1, 2), at(2, 2)])
    expect(planMove(draft([bent]), 0, at(0, 1))).toEqual(moved(bent, at(0, 1), [at(0, 2), at(0, 3), at(1, 3)]))
  })

  it('shifts, never keeps, when dropped onto its own path', () => {
    expect(planMove(draft([across]), 0, at(0, 2))).toEqual({
      placement: { ...across, clueCellPos: at(0, 2), path: [] },
      clearsPath: true,
    })
    expect(planMove(draft([down]), 0, at(1, 0))).toEqual(moved(down, at(1, 0), [at(2, 0), at(3, 0)]))
  })

  it.each([
    ['off the board', draft([down]), at(2, 3)],
    ['onto a blocked cell', draft([down], [at(3, 3)]), at(2, 3)],
    ['over another clue', draft([down, clue(at(3, 3))]), at(2, 3)],
    ['under a picture', draft([down, clue(at(2, 2), [], at(2, 2))]), at(1, 2)],
  ])('clears a path that would go %s', (_, board, to) => {
    expect(planMove(board, 0, to)).toEqual({
      placement: { ...down, clueCellPos: to, path: [] },
      clearsPath: true,
    })
  })

  it('lets paths cross', () => {
    const other = clue(at(2, 0), [at(2, 1), at(2, 2), at(2, 3)])
    expect(planMove(draft([down, other]), 0, at(1, 2)).placement.path).toEqual([at(2, 2), at(3, 2)])
  })

  it.each([
    ['blocked', draft([down], [at(3, 3)])],
    ['onPath', draft([down, clue(at(3, 0), [at(3, 1), at(3, 2), at(3, 3)])])],
    ['full', draft([down, clue(at(3, 3)), clue(at(3, 3))])],
    ['underPicture', draft([down, clue(at(2, 2), [], at(2, 2))])],
  ])('refuses a cell: %s', (why, board) => {
    expect(planMove(board, 0, at(3, 3))).toEqual({ refused: why })
  })

  describe('a picture', () => {
    const picture = clue(at(0, 0), [at(0, 2)], at(0, 0))

    it('moves with its clue and shifts its path', () => {
      expect(planMove(draft([picture]), 0, at(2, 0))).toEqual(moved(picture, at(2, 0), [at(2, 2)], at(2, 0)))
    })

    it('does not keep a path under its new area', () => {
      expect(planMove(draft([picture]), 0, at(0, 1))).toEqual(moved(picture, at(0, 1), [at(0, 3)], at(0, 1)))
    })

    it('is refused where it has no room', () => {
      expect(planMove(draft([picture]), 0, at(3, 3))).toEqual({ refused: 'noRoom' })
      expect(planMove(draft([picture, clue(at(3, 1))]), 0, at(2, 0))).toEqual({ refused: 'noRoom' })
    })
  })
})
