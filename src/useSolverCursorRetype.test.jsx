// @vitest-environment jsdom
// Typing a whole word again over its filled or revealed squares: letters are held while that may be what is
// happening (`local`), then moved into place.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cells, key, mount, setup, teardown } from './solverCursorHarness'

vi.mock('./useKeepCursorInView', () => import('./solverCursorFollows'))

beforeEach(setup)
afterEach(teardown)

const prefix = () => ({ filled: cells({ a0: 'א', a1: 'ב' }) })
// The word picked from its clue: the cursor starts past the filled squares.
const picked = (session = prefix()) => {
  const h = mount(session)
  h.select('a')
  h.take()
  return h
}

describe('a word picked past its filled squares', () => {
  it('holds the letters, then moves the whole word into place', () => {
    const h = picked()
    expect(h.at).toBe('a2')
    h.type('א')
    expect(h.take()).toEqual(['a2=א local'])
    h.type('ב')
    expect(h.take()).toEqual(['a3=ב local'])
    h.type('ג')
    expect(h.take()).toEqual(['a3=ג local'])
    h.type('ד')
    expect(h.take()).toEqual(['a3=ד', 'a2=ג', 'a3=ד', 'share'])
    expect(h.at).toBe('a3')
  })

  it('types on as usual after the realignment', () => {
    const h = picked()
    for (const letter of 'אבגד') h.type(letter)
    h.take()
    h.type('ה')
    expect(h.take()).toEqual(['a3=ה', 'share'])
  })

  it('does the same for letters that come in one input', () => {
    const h = picked()
    h.type('אבגד')
    expect(h.take()).toEqual(['a2=א local', 'a3=ב local', 'a3=ג local', 'a3=ד', 'a2=ג', 'a3=ד', 'share'])
  })

  it('shares at once when the letters cannot be the word again', () => {
    const h = picked()
    h.type('ג')
    expect(h.take()).toEqual(['a2=ג', 'share'])
    // Nor later ones, whatever they are.
    h.type('ב')
    expect(h.take()).toEqual(['a3=ב', 'share'])
    h.type('ג')
    h.type('ד')
    expect(h.take()).toEqual(['a3=ג', 'share', 'a3=ד', 'share'])
  })

  it('does not realign when a kept letter differs', () => {
    const h = picked()
    for (const letter of 'אגגד') h.type(letter)
    expect(h.log).toEqual(['a2=א local', 'a3=ג', 'share', 'a3=ג', 'share', 'a3=ד', 'share'])
  })

  it('realigns in pencil in pencil mode', () => {
    const h = picked({ ...prefix(), pencilMode: true })
    h.type('אבגד')
    expect(h.take().slice(-4)).toEqual(['a3=ד pencil', 'a2=ג pencil', 'a3=ד pencil', 'share'])
  })

  it('starts over after the word is picked again', () => {
    const h = picked()
    h.type('א')
    h.take()
    h.select('a')
    expect(h.take()).toEqual(['share'])
    // a2 is filled now, so the word starts at a3 and אבג fits the kept squares.
    expect(h.at).toBe('a3')
    h.type('א')
    expect(h.take()).toEqual(['a3=א local'])
  })

  it.each([
    ['a tap', (h) => h.tap('a2')],
    ['going to a square', (h) => h.run((c) => c.goToCell(key('a2')))],
    ['an arrow', (h) => h.press('ArrowRight')],
    ['Delete', (h) => h.press('Delete')],
    ['Backspace', (h) => h.press('Backspace')],
  ])('is forgotten after %s', (_, leave) => {
    // a3 holds a letter, so that Delete has something to erase.
    const h = picked({ filled: cells({ a0: 'א', a1: 'ב', a3: 'ז' }) })
    h.type('א')
    h.take()
    leave(h)
    expect(h.log[0]).toBe('share')
    h.take()
    h.type('א')
    h.type('ב')
    expect(h.take().join()).not.toContain('local')
  })

  it('is kept by a Delete that finds nothing to erase', () => {
    const h = picked()
    h.type('א')
    h.take()
    h.press('Delete')
    expect(h.log).toEqual([])
    h.type('ב')
    expect(h.take()).toEqual(['a3=ב local'])
  })

  it('is not started by a tap on a square', () => {
    const h = mount(prefix())
    h.start('a2')
    h.type('א')
    expect(h.take()).toEqual(['a2=א', 'share'])
  })
})

describe('a word with a revealed square', () => {
  const first = () => ({ revealedCells: cells({ a0: true }), filled: cells({ a0: 'א' }) })

  it('may be typed whole from its first open square however the cursor got there', () => {
    const h = mount(first())
    h.start('a1')
    h.type('א')
    expect(h.take()).toEqual(['a1=א local'])
    h.type('ב')
    h.type('ג')
    h.take()
    h.type('ד')
    expect(h.take()).toEqual(['a3=ד', 'a1=ב', 'a2=ג', 'a3=ד', 'share'])
  })

  it('may be typed whole from the locked square itself', () => {
    const h = mount(first())
    h.start('a0')
    h.type('א')
    expect(h.take()).toEqual(['a1=א local'])
  })

  it('counts a reveal that came after the word was picked', () => {
    const h = mount()
    h.start('a1')
    h.set(first())
    h.type('א')
    expect(h.take()).toEqual(['a1=א local'])
  })

  it('is typed as usual from past an open square', () => {
    const h = mount({ revealedCells: cells({ a3: true }), filled: cells({ a3: 'ד' }) })
    h.start('a1')
    h.type('ד')
    expect(h.take()).toEqual(['a1=ד', 'share'])
  })

  it('moves the word into place with the revealed square in the middle', () => {
    const h = mount({ revealedCells: cells({ a2: true }), filled: cells({ a2: 'ג' }) })
    h.start('a0')
    h.type('אבגד')
    expect(h.take()).toEqual(['a0=א', 'a1=ב', 'a3=ג local', 'a3=ד', 'a0=א', 'a1=ב', 'a2=ג', 'a3=ד', 'share'])
  })
})
