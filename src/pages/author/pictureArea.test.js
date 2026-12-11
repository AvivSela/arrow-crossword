import { describe, expect, it } from 'vitest'
import { pictureArea, pictureFits } from './pictureArea.js'

const open = { role: 'open' }
const clue = (r, c, path = [], over = {}) => ({ clueCellPos: { r, c }, path, snapshot: {}, ...over })
const draft = (...placements) => ({ cells: Array.from({ length: 3 }, () => [open, open, open]), placements })

describe('pictureArea', () => {
  it('starts at the clue cell when it fits', () => expect(pictureArea(draft(clue(0, 0)), 0)).toEqual({ r: 0, c: 0 }))

  it('shifts to stay inside the grid', () => expect(pictureArea(draft(clue(2, 2)), 0)).toEqual({ r: 1, c: 1 }))

  it('stays off its own path, other clues, their paths and pictures, and blocks', () => {
    expect(pictureArea(draft(clue(0, 0, [{ r: 0, c: 1 }])), 0)).toBeNull()
    expect(pictureArea(draft(clue(1, 1, [{ r: 1, c: 0 }])), 0)).toEqual({ r: 1, c: 1 })
    expect(pictureArea(draft(clue(0, 0), clue(1, 1)), 0)).toBeNull()
    expect(pictureArea(draft(clue(2, 2), clue(0, 0, [], { pictureAt: { r: 0, c: 0 } })), 0)).toBeNull()
    const blocked = draft(clue(0, 0))
    blocked.cells[1][1] = { role: 'block' }
    expect(pictureArea(blocked, 0)).toBeNull()
  })

  it('stops at six pictures', () => {
    const others = Array.from({ length: 6 }, () => clue(9, 9, [], { pictureAt: { r: 9, c: 9 } }))
    expect(pictureArea(draft(clue(0, 0), ...others), 0)).toBeNull()
  })
})

describe('pictureFits', () => {
  it('does not count the clue being moved', () => {
    const moved = draft(clue(0, 0, [{ r: 0, c: 2 }], { pictureAt: { r: 0, c: 0 } }), clue(2, 0))
    expect(pictureFits(moved, { r: 0, c: 1 }, 0)).toBe(true)
    expect(pictureFits(moved, { r: 1, c: 0 }, 0)).toBe(false)
    expect(pictureFits(moved, { r: 0, c: 2 }, 0)).toBe(false)
  })
})
