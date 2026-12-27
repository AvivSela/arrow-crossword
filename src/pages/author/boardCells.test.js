import { describe, expect, it } from 'vitest'
import { cellsBetween } from './boardCells'

describe('cellsBetween', () => {
  it('lists the cells after `from` up to `to`, in either direction', () => {
    expect(cellsBetween({ r: 0, c: 0 }, { r: 0, c: 3 })).toEqual([
      { r: 0, c: 1 },
      { r: 0, c: 2 },
      { r: 0, c: 3 },
    ])
    expect(cellsBetween({ r: 2, c: 1 }, { r: 0, c: 1 })).toEqual([
      { r: 1, c: 1 },
      { r: 0, c: 1 },
    ])
  })

  it('leaves no gap on a slant', () => {
    expect(cellsBetween({ r: 0, c: 0 }, { r: 1, c: 3 })).toEqual([
      { r: 0, c: 1 },
      { r: 1, c: 2 },
      { r: 1, c: 3 },
    ])
  })

  it('is empty when the pointer has not left the cell', () => {
    expect(cellsBetween({ r: 1, c: 1 }, { r: 1, c: 1 })).toEqual([])
  })
})
