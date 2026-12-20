import { describe, expect, it } from 'vitest'
import { allowedNext, pathShapeOk } from './pathRules.js'

const p = (r, c) => ({ r, c })
const clue = p(2, 2)
const keys = (cells) => cells.map((q) => `${q.r},${q.c}`).sort()

describe('allowedNext', () => {
  it('starts on any neighbour of the clue cell', () => {
    expect(keys(allowedNext(clue, []))).toEqual(['1,2', '2,1', '2,3', '3,2'])
  })

  it('after one cell allows straight on or either turn, never back', () => {
    expect(keys(allowedNext(clue, [p(2, 3)]))).toEqual(['1,3', '2,4', '3,3'])
  })

  it('after two straight cells allows only straight on', () => {
    expect(keys(allowedNext(clue, [p(2, 3), p(2, 4)]))).toEqual(['2,5'])
  })

  it('after a turn allows only the new direction, so no second turn', () => {
    expect(keys(allowedNext(clue, [p(2, 3), p(3, 3)]))).toEqual(['4,3'])
    expect(keys(allowedNext(clue, [p(2, 3), p(1, 3), p(0, 3)]))).toEqual(['-1,3'])
  })
})

describe('pathShapeOk', () => {
  it('accepts straight paths and a turn after the first cell', () => {
    expect(pathShapeOk(clue, [])).toBe(true)
    expect(pathShapeOk(clue, [p(2, 3)])).toBe(true)
    expect(pathShapeOk(clue, [p(2, 3), p(2, 4), p(2, 5)])).toBe(true)
    expect(pathShapeOk(clue, [p(2, 3), p(3, 3), p(4, 3)])).toBe(true)
  })

  it('rejects a turn after two cells, a second turn and a step back', () => {
    expect(pathShapeOk(clue, [p(2, 3), p(2, 4), p(3, 4)])).toBe(false)
    expect(pathShapeOk(clue, [p(2, 3), p(3, 3), p(3, 4)])).toBe(false)
    expect(pathShapeOk(clue, [p(2, 3), p(2, 2)])).toBe(false)
  })

  it('does not throw on a malformed path, it just fails the shape', () => {
    expect(pathShapeOk(clue, [p(0, 0), p(5, 5)])).toBe(false)
    expect(pathShapeOk(clue, [p(2, 3.5)])).toBe(false)
  })
})
