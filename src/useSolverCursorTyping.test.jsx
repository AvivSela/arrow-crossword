// @vitest-environment jsdom
// Typing and erasing: where letters go, what is written and shared, and in which order.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SENTINEL, cells, mount, setup, teardown } from './solverCursorHarness'
import { follows } from './solverCursorFollows'

vi.mock('./useKeepCursorInView', () => import('./solverCursorFollows'))

beforeEach(setup)
afterEach(teardown)

describe('typing letters', () => {
  it('writes the letter, shares, follows and moves on', () => {
    const h = mount()
    h.start('a0')
    h.type('א')
    expect(h.log).toEqual(['a0=א', 'share'])
    expect(follows).toEqual(['always'])
    expect(h.at).toBe('a1')
    expect(h.input.value).toBe(SENTINEL)
    h.type('ב')
    expect(h.log).toEqual(['a0=א', 'share', 'a1=ב', 'share'])
    expect(h.at).toBe('a2')
  })

  it('keeps writing over the last square', () => {
    const h = mount()
    h.start('a3')
    h.type('א')
    h.type('ב')
    expect(h.log).toEqual(['a3=א', 'share', 'a3=ב', 'share'])
    expect(h.at).toBe('a3')
  })

  it('spreads several letters from one input over the word', () => {
    const h = mount()
    h.start('c0')
    h.type('אבגד')
    expect(h.take()).toEqual(['c0=א', 'c1=ב', 'c2=ג', 'c2=ד', 'share'])
    expect(h.at).toBe('c2')
    expect(follows).toEqual(['always'])
  })

  it('writes regular letters for final ones and skips anything else', () => {
    const h = mount()
    h.start('a0')
    h.type('ם 1!ך')
    expect(h.take()).toEqual(['a0=מ', 'a1=כ', 'share'])
    expect(h.at).toBe('a2')
  })

  it('stays put on input with no letters', () => {
    const h = mount()
    h.start('a1')
    h.type('5')
    expect(h.take()).toEqual([])
    expect(follows).toEqual([])
    expect(h.at).toBe('a1')
    expect(h.input.value).toBe(SENTINEL)
  })

  it('does nothing when the value is the sentinel alone', () => {
    const h = mount()
    h.start('a1')
    // React reports a change only from a value it has not seen.
    h.input.value = 'x'
    h.type('')
    expect(h.log).toEqual([])
    expect(follows).toEqual([])
    expect(h.at).toBe('a1')
  })

  it('writes pencil letters in pencil mode', () => {
    const h = mount({ pencilMode: true })
    h.start('c0')
    h.type('אב')
    expect(h.take()).toEqual(['c0=א pencil', 'c1=ב pencil', 'share'])
  })

  it('does nothing with no word selected', () => {
    const h = mount()
    h.type('א')
    expect(h.log).toEqual([])
    expect(follows).toEqual([])
    expect(h.input.value).toBe(SENTINEL)
  })
})

describe('locked (revealed) squares', () => {
  it('are passed over', () => {
    const h = mount({ revealedCells: cells({ a2: true }), filled: cells({ a2: 'ג' }) })
    h.start('a1')
    h.type('א')
    expect(h.at).toBe('a3')
    h.type('ב')
    expect(h.take()).toEqual(['a1=א', 'share', 'a3=ב', 'share'])
    expect(h.at).toBe('a3')
  })

  it('send a letter typed on one to the next open square', () => {
    const h = mount({ revealedCells: cells({ a1: true }), filled: cells({ a1: 'ב' }) })
    h.start('a1')
    h.type('א')
    expect(h.take()).toEqual(['a2=א', 'share'])
    expect(h.at).toBe('a3')
  })

  it('repeat the last open square when the word ends locked', () => {
    const h = mount({ revealedCells: cells({ a3: true }), filled: cells({ a3: 'ד' }) })
    h.start('a2')
    h.type('א')
    h.type('ב')
    expect(h.take()).toEqual(['a2=א', 'share', 'a2=ב', 'share'])
    expect(h.at).toBe('a2')
  })

  it('take nothing when no square from the cursor on is open', () => {
    const h = mount({ revealedCells: cells({ a2: true, a3: true }), filled: cells({ a2: 'ג', a3: 'ד' }) })
    h.start('a3')
    h.type('א')
    expect(h.take()).toEqual(['share'])
    expect(h.at).toBe('a3')
  })

  it('keep the cursor when no letter came', () => {
    const h = mount({ revealedCells: cells({ a1: true }) })
    h.start('a1')
    h.type('5')
    expect(h.take()).toEqual([])
    expect(h.at).toBe('a1')
  })
})

describe('Delete', () => {
  it('shares, empties the square and stays on it', () => {
    const h = mount({ filled: cells({ a1: 'ב' }) })
    h.start('a1')
    expect(h.press('Delete')).toBe(false)
    expect(h.log).toEqual(['share', 'a1=-'])
    expect(h.at).toBe('a1')
    expect(follows).toEqual([])
  })

  it('erases a pencil letter', () => {
    const h = mount({ pencil: cells({ a1: 'ב' }) })
    h.start('a1')
    h.press('Delete')
    expect(h.log).toEqual(['share', 'a1=- pencil'])
  })

  it.each([
    ['an empty square', {}],
    ['a locked square', { filled: cells({ a1: 'ב' }), revealedCells: cells({ a1: true }) }],
  ])('does nothing on %s', (_, session) => {
    const h = mount(session)
    h.start('a1')
    expect(h.press('Delete')).toBe(false)
    expect(h.log).toEqual([])
    expect(h.at).toBe('a1')
  })

  it('does nothing with no word selected', () => {
    const h = mount()
    expect(h.press('Delete')).toBe(false)
    expect(h.log).toEqual([])
  })
})

// A hardware keyboard sends the key; a soft one takes the sentinel out of the input.
describe.each([
  ['the Backspace key', (h) => expect(h.press('Backspace')).toBe(false)],
  ['a soft keyboard Backspace', (h) => h.softBackspace()],
])('%s', (_, backspace) => {
  it('erases the letter on the cursor and stays', () => {
    const h = mount({ filled: cells({ a0: 'א', a1: 'ב' }) })
    h.start('a1')
    backspace(h)
    expect(h.log).toEqual(['share', 'a1=-'])
    expect(h.at).toBe('a1')
    expect(h.input.value).toBe(SENTINEL)
  })

  it('goes back from an empty square and erases there', () => {
    const h = mount({ filled: cells({ a0: 'א' }) })
    h.start('a1')
    backspace(h)
    expect(h.log).toEqual(['share', 'a0=-'])
    expect(h.at).toBe('a0')
    expect(follows).toEqual(['always'])
    expect(h.input.value).toBe(SENTINEL)
  })

  it('goes back past locked squares, from an empty or a locked one', () => {
    const h = mount({ revealedCells: cells({ a1: true, a2: true }), filled: cells({ a0: 'א', a1: 'ב', a2: 'ג' }) })
    h.start('a2')
    backspace(h)
    expect(h.take()).toEqual(['share', 'a0=-'])
    expect(h.at).toBe('a0')
  })

  it('only shares at the start of the word', () => {
    const h = mount()
    h.start('a0')
    backspace(h)
    expect(h.log).toEqual(['share'])
    expect(h.at).toBe('a0')
    expect(follows).toEqual([])
  })

  it('writes nothing when going back onto an empty square', () => {
    const h = mount()
    h.start('a2')
    backspace(h)
    expect(h.log).toEqual(['share'])
    expect(h.at).toBe('a1')
    expect(follows).toEqual(['always'])
  })

  it('erases a pencil letter on the square it goes back to', () => {
    const h = mount({ pencil: cells({ a1: 'ב' }) })
    h.start('a2')
    backspace(h)
    expect(h.log).toEqual(['share', 'a1=- pencil'])
    expect(h.at).toBe('a1')
  })

  it('does nothing with no word selected', () => {
    const h = mount()
    backspace(h)
    expect(h.log).toEqual([])
    expect(h.input.value).toBe(SENTINEL)
  })
})
