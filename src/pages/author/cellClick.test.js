import { describe, expect, it } from 'vitest'
import { cellKey } from '../../boardRender'
import { blankCells } from './boardCells.js'
import { clickDecision, editTarget, nextCells } from './cellClick.js'

const at = (r, c) => ({ r, c })
const clue = (r, c, path = [], rest = {}) => ({
  clueCellPos: at(r, c),
  path,
  snapshot: { clue: 'c', answer: 'abc' },
  ...rest,
})
const picture = (path = [], clueCellPos = at(2, 2)) => ({
  clueCellPos,
  path,
  snapshot: { clue: 'cat', answer: 'a', image: 'cat.webp' },
  pictureAt: at(2, 2),
})
const board = (placements = [], blocked = []) => {
  const cells = blankCells(6, 6)
  for (const { r, c } of blocked) cells[r][c] = { role: 'block' }
  return { rows: 6, cols: 6, cells, placements }
}
const click = (draft, cell, state) => clickDecision(draft, { mode: 'clues', sel: null, closed: false, ...state }, cell)
const keys = (...cells) => new Set(cells.map((q) => cellKey(q.r, q.c)))

describe('nextCells', () => {
  it('is empty with no selection or a closed path', () => {
    expect(nextCells(null, false).size).toBe(0)
    expect(nextCells(clue(0, 0), true).size).toBe(0)
  })

  it('follows the path rules from the clue cell', () => {
    expect(nextCells(clue(1, 1, [at(1, 2), at(1, 3)]), false)).toEqual(keys(at(1, 4)))
  })

  it('starts a picture path beside any of its cells', () => {
    const next = nextCells(picture(), false)
    expect([at(1, 2), at(1, 3), at(4, 3), at(3, 4)].every((q) => next.has(cellKey(q.r, q.c)))).toBe(true)
  })
})

describe('cells mode', () => {
  it('toggles any cell but an open one under a picture', () => {
    const draft = board([picture()], [at(3, 3)])
    expect(click(draft, at(0, 0), { mode: 'cells' })).toEqual({ type: 'toggle' })
    expect(click(draft, at(2, 2), { mode: 'cells' })).toEqual({ type: 'none' })
    expect(click(draft, at(3, 3), { mode: 'cells' })).toEqual({ type: 'toggle' })
  })
})

describe('clues mode', () => {
  it('ignores a blocked cell', () => {
    expect(click(board([], [at(0, 0)]), at(0, 0))).toEqual({ type: 'none' })
  })

  it('selects the picture from any of its cells', () => {
    expect(click(board([clue(0, 0), picture()]), at(3, 3), { sel: 0 })).toEqual({ type: 'select', index: 1 })
  })

  it('selects the clue of a cell, or the other one of a shared cell', () => {
    const draft = board([clue(1, 1), clue(1, 1)])
    expect(click(draft, at(1, 1))).toEqual({ type: 'select', index: 0 })
    expect(click(draft, at(1, 1), { sel: 0 })).toEqual({ type: 'select', index: 1 })
    expect(click(draft, at(1, 1), { sel: 1 })).toEqual({ type: 'select', index: 0 })
  })

  it('adds a clue in a cell that holds nothing', () => {
    const draft = board([clue(0, 0, [at(0, 1)])])
    expect(click(draft, at(4, 4))).toEqual({ type: 'add' })
    expect(click(draft, at(4, 4), { sel: 0 })).toEqual({ type: 'add' })
    expect(click(draft, at(0, 1))).toEqual({ type: 'none' })
  })

  it('extends the path and takes its last cell back', () => {
    const draft = board([clue(0, 0, [at(0, 1)])])
    expect(click(draft, at(0, 2), { sel: 0 }).placement.path).toEqual([at(0, 1), at(0, 2)])
    expect(click(draft, at(0, 1), { sel: 0, closed: true }).placement.path).toEqual([])
    expect(click(draft, at(0, 2), { sel: 0, closed: true })).toEqual({ type: 'add' })
  })

  it('does not run the path over itself or a clue cell', () => {
    const draft = board([clue(1, 1, [at(1, 2), at(1, 3)]), clue(1, 4)])
    expect(click(draft, at(1, 2), { sel: 0 })).toEqual({ type: 'none' })
    expect(click(draft, at(1, 4), { sel: 0 })).toEqual({ type: 'select', index: 1 })
  })

  it('refuses a turn the path rules do not allow', () => {
    const draft = board([clue(1, 1, [at(1, 2), at(1, 3)])])
    expect(click(draft, at(2, 3), { sel: 0 })).toEqual({ type: 'refuse', key: 'pathTurn' })
  })

  it('moves a picture clue cell to where its path starts', () => {
    const { placement } = click(board([picture()]), at(4, 3), { sel: 0 })
    expect(placement).toMatchObject({ clueCellPos: at(3, 3), path: [at(4, 3)] })
  })
})

describe('editTarget', () => {
  const draft = board([clue(0, 0), clue(0, 0), picture()])

  it('prefers the selected clue of the cell, else the first one', () => {
    expect(editTarget(draft, 1, at(0, 0))).toBe(1)
    expect(editTarget(draft, 2, at(0, 0))).toBe(0)
    expect(editTarget(draft, null, at(3, 3))).toBe(2)
  })

  it('falls back to the selection away from any clue', () => {
    expect(editTarget(draft, 1, at(5, 5))).toBe(1)
    expect(editTarget(draft, null, at(5, 5))).toBeNull()
  })
})
