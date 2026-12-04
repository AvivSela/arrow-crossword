// Which tab a key moves to. /admin has two tabs, where both arrows land on the other one, so the direction is
// checked here with three.

import { describe, it, expect } from 'vitest'
import { tabAfterKey } from './tabKeys.js'

describe('tabAfterKey', () => {
  it('left to right: ArrowRight is next, ArrowLeft previous, both wrapping', () => {
    expect(tabAfterKey('ArrowRight', 0, 3, 'ltr')).toBe(1)
    expect(tabAfterKey('ArrowLeft', 0, 3, 'ltr')).toBe(2)
    expect(tabAfterKey('ArrowRight', 2, 3, 'ltr')).toBe(0)
  })
  it('right to left: ArrowLeft is next, ArrowRight previous', () => {
    expect(tabAfterKey('ArrowLeft', 0, 3, 'rtl')).toBe(1)
    expect(tabAfterKey('ArrowRight', 0, 3, 'rtl')).toBe(2)
    expect(tabAfterKey('ArrowLeft', 2, 3, 'rtl')).toBe(0)
  })
  it('Home and End go to the first and last tab', () => {
    expect(tabAfterKey('Home', 2, 3, 'rtl')).toBe(0)
    expect(tabAfterKey('End', 0, 3, 'ltr')).toBe(2)
  })
  it('leaves other keys alone', () => {
    for (const key of ['Tab', 'Enter', 'ArrowDown', 'a']) expect(tabAfterKey(key, 1, 3, 'ltr')).toBeNull()
  })
})
