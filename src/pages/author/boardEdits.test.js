import { describe, expect, it } from 'vitest'
import { MAX_SIZE } from '../../boardRender'
import * as edits from './boardEdits.js'
import { blankCells } from './boardCells.js'

const at = (r, c) => ({ r, c })
const clue = (r, c, path = [], rest = {}) => ({
  clueCellPos: at(r, c),
  path,
  snapshot: { clue: 'c', answer: 'a' },
  ...rest,
})
const picture = (r, c, pictureAt) => ({
  clueCellPos: at(r, c),
  path: [],
  snapshot: { clue: 'cat', answer: 'a', image: 'cat.webp' },
  clueId: 'p1',
  pictureAt,
})
const board = (placements = [], rows = 5, cols = 5) => ({ rows, cols, cells: blankCells(rows, cols), placements })

describe('lookups', () => {
  const draft = board([clue(0, 0, [at(0, 1)]), clue(0, 0), picture(2, 2, at(2, 2))])

  it('finds the clues of a cell', () => {
    expect(edits.cluesAt(draft, 0, 0)).toEqual([0, 1])
    expect(edits.cluesAt(draft, 4, 4)).toEqual([])
  })

  it('paints only what holds no clue, path or picture', () => {
    expect([at(0, 0), at(0, 1), at(3, 3)].map((q) => edits.canPaint(draft, q.r, q.c))).toEqual([false, false, false])
    expect(edits.canPaint(draft, 4, 4)).toBe(true)
  })
})

describe('cells', () => {
  it('toggles one cell and keeps the rest', () => {
    const draft = board([clue(0, 0)])
    const blocked = edits.toggleBlock(draft, 1, 1)
    expect(blocked.cells[1][1]).toEqual({ role: 'block' })
    expect(blocked.cells[1][0]).toBe(draft.cells[1][0])
    expect(blocked.placements).toBe(draft.placements)
    expect(edits.toggleBlock(blocked, 1, 1).cells[1][1]).toEqual({ role: 'open' })
  })

  it('paints the allowed cells', () => {
    const draft = board()
    const painted = edits.paint(draft, [at(0, 0), at(0, 1)], 'block', (q) => q.c === 0)
    expect(painted.cells[0][0]).toEqual({ role: 'block' })
    expect(painted.cells[0][1]).toBe(draft.cells[0][1])
    expect(painted.placements).toBe(draft.placements)
  })

  it('returns the same draft when nothing changes', () => {
    const draft = board()
    expect(edits.paint(draft, [at(0, 0)], 'open', () => true)).toBe(draft)
  })
})

describe('clues', () => {
  const first = clue(0, 0)
  const second = clue(1, 1)
  const draft = board([first, second])

  it('patches one placement', () => {
    const next = edits.patchPlacement(draft, 1, (p) => ({ ...p, path: [at(1, 2)] }))
    expect(next.placements[0]).toBe(first)
    expect(next.placements[1].path).toEqual([at(1, 2)])
    expect(next.cells).toBe(draft.cells)
  })

  it('adds, deletes and puts back without copying the others', () => {
    const added = edits.addClue(draft, at(2, 2))
    expect(added.placements[2]).toEqual({ clueCellPos: at(2, 2), path: [], snapshot: { clue: '', answer: '' } })
    expect(added.placements[0]).toBe(first)
    const deleted = edits.deleteClue(draft, 0)
    expect(deleted.placements).toEqual([second])
    expect(deleted.placements[0]).toBe(second)
    const back = edits.insertClue(deleted, 0, first)
    expect(back.placements[0]).toBe(first)
    expect(back.placements[1]).toBe(second)
  })

  it('adds a second clue only where there is room', () => {
    expect(edits.addSecondClue(draft, at(0, 0)).draft.placements).toHaveLength(3)
    expect(edits.addSecondClue(board([first, clue(0, 0)]), at(0, 0))).toEqual({ refused: 'full' })
    expect(edits.addSecondClue(board([picture(2, 2, at(2, 2))]), at(3, 3))).toEqual({ refused: 'picture' })
  })

  it('removes a picture, keeping the answer and the entry to replace', () => {
    const next = edits.removePicture(board([picture(2, 2, at(2, 2)), first]), 0)
    expect(next.placements[0]).toEqual({
      clueCellPos: at(2, 2),
      path: [],
      snapshot: { clue: '', answer: 'a' },
      replacesId: 'p1',
    })
    expect(next.placements[1]).toBe(first)
  })
})

describe('resize', () => {
  it('drops what no longer fits and keeps the rest as it is', () => {
    const inside = clue(0, 0)
    const draft = board([inside, clue(4, 4), clue(0, 1, [at(0, 4)]), picture(1, 1, at(2, 2))])
    const { draft: next, dropped } = edits.resize(draft, 3, 3)
    expect(dropped).toBe(3)
    expect(next.placements[0]).toBe(inside)
    expect(next.cells[0][0]).toBe(draft.cells[0][0])
    expect([next.rows, next.cols, next.cells.length]).toEqual([3, 3, 3])
  })

  it('clamps the size', () => {
    const { draft } = edits.resize(board(), NaN, 1000)
    expect([draft.rows, draft.cols]).toEqual([1, MAX_SIZE])
  })
})

describe('picks', () => {
  const text = { id: 'b', clue: 'dog', answer: 'x' }
  const image = { id: 'i', clue: 'cat', answer: 'y', image: 'cat.webp' }

  it('links a text entry, gives the picture room back and names the replaced entry', () => {
    const other = clue(0, 0)
    const picked = edits.pickEntry(board([picture(2, 2, at(2, 2)), other]), 0, text)
    expect(picked.replaced).toBe('p1')
    expect(picked.draft.placements[0]).toEqual({
      clueCellPos: at(2, 2),
      path: [],
      snapshot: { clue: 'dog', answer: 'x' },
      clueId: 'b',
    })
    expect(picked.draft.placements[1]).toBe(other)
  })

  it('finds room for a picture entry, or refuses', () => {
    expect(edits.pickEntry(board([clue(0, 0)]), 0, image).draft.placements[0].pictureAt).toEqual(at(0, 0))
    expect(edits.pickEntry(board([clue(0, 0)], 1, 1), 0, image)).toEqual({ refused: 'noRoom' })
  })

  it('names nothing replaced when the entry is the same or there was none', () => {
    expect(edits.pickEntry(board([clue(0, 0, [], { clueId: 'b' })]), 0, text).replaced).toBeNull()
    expect(edits.pickEntry(board([clue(0, 0)]), 0, text).replaced).toBeNull()
  })
})

describe('taking back', () => {
  const before = { snapshot: { clue: 'cat', answer: 'a', image: 'cat.webp' }, clueId: 'p1', pictureAt: at(2, 2) }
  const picked = clue(2, 2, [], { clueId: 'b' })

  it('restores what a pick replaced', () => {
    const other = clue(0, 0)
    const { draft } = edits.takeBackPick(board([picked, other]), 0, before)
    expect(draft.placements[0]).toEqual({ ...before, clueCellPos: at(2, 2), path: [] })
    expect(draft.placements[1]).toBe(other)
  })

  it('restores a text without a picture', () => {
    const { draft } = edits.takeBackPick(board([picked]), 0, { snapshot: { clue: 'old', answer: 'a' } })
    expect(draft.placements[0]).toEqual({ clueCellPos: at(2, 2), path: [], snapshot: { clue: 'old', answer: 'a' } })
  })

  it("refuses when the picture's cells are taken, by another clue or its own path", () => {
    expect(edits.takeBackPick(board([picked, clue(3, 3)]), 0, before)).toEqual({ refused: 'noRoom' })
    expect(edits.takeBackPick(board([{ ...picked, path: [at(2, 3)] }]), 0, before)).toEqual({ refused: 'noRoom' })
  })

  it('moves a clue back, leaving its text', () => {
    const moved = picture(0, 0, at(0, 0))
    const other = clue(4, 4)
    const draft = board([moved, other])
    const next = edits.takeBackMove(draft, 0, { clueCellPos: at(2, 2), path: [], pictureAt: at(2, 2) })
    expect(next.placements[0]).toEqual({ ...moved, clueCellPos: at(2, 2), pictureAt: at(2, 2) })
    expect(next.placements[1]).toBe(other)
    const plain = edits.takeBackMove(board([clue(1, 1)]), 0, { clueCellPos: at(0, 0), path: [], pictureAt: undefined })
    expect('pictureAt' in plain.placements[0]).toBe(false)
  })
})
