import { describe, expect, it } from 'vitest'
import { pictureArea, pictureFits } from './pictureArea.js'

const open = { role: 'open' }
const draft = (over = {}) => ({
  cells: Array.from({ length: 3 }, () => [open, open, open]),
  placements: [],
  ...over,
})

describe('pictureArea', () => {
  it('starts at the clicked cell when it fits', () => expect(pictureArea(draft(), 0, 0)).toEqual({ r: 0, c: 0 }))

  it('shifts to stay inside the grid', () => expect(pictureArea(draft(), 2, 2)).toEqual({ r: 1, c: 1 }))

  it('stays off clue cells, paths, pictures and blocks', () => {
    const placements = [{ clueCellPos: { r: 0, c: 0 }, path: [{ r: 0, c: 1 }] }]
    expect(pictureArea(draft({ placements }), 1, 1)).toEqual({ r: 1, c: 1 })
    expect(pictureArea(draft({ placements }), 0, 2)).toBeNull()
    expect(pictureArea(draft({ images: [{ r: 0, c: 0 }] }), 1, 1)).toBeNull()
    const cells = [
      [open, open, open],
      [open, { role: 'block' }, open],
      [open, open, open],
    ]
    expect(pictureArea(draft({ cells }), 0, 0)).toBeNull()
  })

  it('stops at six pictures', () => {
    const images = Array.from({ length: 6 }, () => ({ r: 9, c: 9 }))
    expect(pictureArea(draft({ images }), 0, 0)).toBeNull()
  })
})

describe('pictureFits', () => {
  it('does not count the picture being moved, or its own answer', () => {
    const moved = draft({
      images: [{ r: 0, c: 0, src: 'u/a.webp' }],
      placements: [{ clueCellPos: { r: 0, c: 1 }, path: [{ r: 0, c: 2 }] }],
    })
    expect(pictureFits(moved, { r: 1, c: 1 }, 'u/a.webp')).toBe(true)
    expect(pictureFits(moved, { r: 0, c: 1 }, 'u/a.webp')).toBe(true)
    expect(pictureFits(moved, { r: 1, c: 1 })).toBe(false)
  })
})
