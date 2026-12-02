import { describe, expect, it } from 'vitest'
import { scrollDelta } from './useKeepCursorInView'

describe('scrollDelta', () => {
  it('does nothing when the cell is inside the margin', () => {
    expect(scrollDelta(100, 144, 0, 360, 44)).toBe(0)
  })
  it('scrolls back by the shortfall on either side', () => {
    expect(scrollDelta(10, 54, 0, 360, 44)).toBe(-34)
    expect(scrollDelta(330, 374, 0, 360, 44)).toBe(374 - (360 - 44))
  })
  it('shrinks the margin when the space is tight', () => {
    expect(scrollDelta(0, 100, 0, 110, 44)).toBe(-5)
  })
})
