import { describe, expect, it } from 'vitest'
import { jumpDelta, overflows, visibleFraction } from './overviewMath'

const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top })

describe('visibleFraction', () => {
  it('is the whole board when it all fits', () => {
    const f = visibleFraction(rect(10, 100, 210, 300), rect(0, 0, 360, 640))
    expect(f).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    expect(overflows(f)).toBe(false)
  })
  it('measures the part inside the view, from the left and top', () => {
    // A 1000×800 board whose left 400px and top 200px are scrolled away.
    const f = visibleFraction(rect(-400, -200, 600, 600), rect(0, 100, 360, 640))
    expect(f.x).toBeCloseTo(0.4)
    expect(f.w).toBeCloseTo(0.36)
    expect(f.y).toBeCloseTo(0.375)
    expect(f.h).toBeCloseTo(0.625)
    expect(overflows(f)).toBe(true)
  })
  it('mirrored board: column 0 at the right edge is the right of the map', () => {
    // RTL grid 1000 wide starting at its right edge: the view shows the right 360px (physical).
    const f = visibleFraction(rect(-640, 0, 360, 500), rect(0, 0, 360, 640))
    expect(f.x).toBeCloseTo(0.64)
    expect(f.x + f.w).toBeCloseTo(1)
  })
  it('is zero-sized, not negative, when nothing is visible', () => {
    const f = visibleFraction(rect(0, 1000, 100, 1100), rect(0, 0, 360, 640))
    expect(f.h).toBe(0)
  })
  it('returns null for an empty grid', () => {
    expect(visibleFraction(rect(0, 0, 0, 0), rect(0, 0, 10, 10))).toBeNull()
  })
})

describe('jumpDelta', () => {
  it('centres the board point in the view', () => {
    // Board starts at x=0, 1000 wide; the view is 0..360 (centre 180); the point at 0.9 is x=900.
    expect(jumpDelta(0.9, 0, 1000, 0, 360)).toBe(720)
  })
  it('works for a board scrolled off to the left (negative start)', () => {
    expect(jumpDelta(0.5, -640, 1000, 0, 360)).toBe(-320) // 0.5 → x=-140; -140-180
  })
  it('clamps the fraction', () => {
    expect(jumpDelta(2, 0, 100, 0, 100)).toBe(50)
  })
})
