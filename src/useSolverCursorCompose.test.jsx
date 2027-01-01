// @vitest-environment jsdom
// IME composition: the composed letters are written as they change, whatever order the browser ends it in.

import { act, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SENTINEL, cells, mount, setup, teardown } from './solverCursorHarness'
import { follows } from './solverCursorFollows'

vi.mock('./useKeepCursorInView', () => import('./solverCursorFollows'))

beforeEach(setup)
afterEach(teardown)

const composing = (name, session) => {
  const h = mount(session)
  h.start(name)
  h.compositionStart()
  return h
}

describe('composing', () => {
  it('writes only the squares that changed, and moves along', () => {
    const h = composing('a0')
    h.compose('א')
    expect(h.take()).toEqual(['a0=א', 'share'])
    expect(h.at).toBe('a1')
    h.compose('אב')
    expect(h.take()).toEqual(['a1=ב', 'share'])
    expect(h.at).toBe('a2')
    h.compose('אג')
    expect(h.take()).toEqual(['a1=ג', 'share'])
    expect(follows).toEqual(['always', 'always', 'always'])
    // Rewriting the value would end the composition.
    expect(h.input.value).toBe(`${SENTINEL}אג`)
  })

  it('clears the squares of letters taken back', () => {
    const h = composing('a0')
    h.compose('אבג')
    h.take()
    h.compose('א')
    expect(h.take()).toEqual(['a1=-', 'a2=-', 'share'])
    expect(h.at).toBe('a1')
    h.compose('')
    expect(h.take()).toEqual(['a0=-', 'share'])
    expect(h.at).toBe('a0')
  })

  it('ends with the input reset and nothing more written', () => {
    const h = composing('a0')
    h.compose('אב')
    h.take()
    h.compositionEnd()
    expect(h.input.value).toBe(SENTINEL)
    expect(h.log).toEqual([])
    h.type('ג')
    expect(h.take()).toEqual(['a2=ג', 'share'])
  })

  it('starts the next composition at the cursor, leaving the last one alone', () => {
    const h = composing('a0')
    h.compose('א')
    h.compositionEnd()
    h.compositionStart()
    h.take()
    h.compose('ב')
    expect(h.take()).toEqual(['a1=ב', 'share'])
  })

  it('forgets a composition that never ended when the next one starts', () => {
    const h = composing('a0')
    h.compose('א')
    h.compositionStart()
    h.take()
    h.compose('ב')
    expect(h.take()).toEqual(['a1=ב', 'share'])
  })

  it('needs no compositionstart', () => {
    const h = mount()
    h.start('a0')
    h.compose('א')
    expect(h.take()).toEqual(['a0=א', 'share'])
  })

  it('keeps the last letter on the last square', () => {
    const h = composing('a2')
    h.compose('אבג')
    expect(h.take()).toEqual(['a2=א', 'a3=ג', 'share'])
    expect(h.at).toBe('a3')
  })

  it('passes over locked squares', () => {
    const h = composing('a0', { revealedCells: cells({ a1: true }), filled: cells({ a1: 'ז' }) })
    h.compose('גד')
    // Not the word again (a1 holds ז), so nothing is held.
    expect(h.take()).toEqual(['a0=ג', 'a2=ד', 'share'])
    expect(h.at).toBe('a3')
    // Now it does match, and is held.
    h.compose('גז')
    expect(h.take()).toEqual(['a2=ז local'])
  })

  it('keeps the cursor on a locked square while there are no letters', () => {
    const h = composing('a1', { revealedCells: cells({ a1: true }) })
    h.compose('q')
    expect(h.at).toBe('a1')
    // A letter goes to the next open square; deleting it brings the cursor back.
    h.compose('א')
    expect(h.at).toBe('a3')
    h.compose('')
    expect(h.at).toBe('a1')
  })

  it('writes nothing when no square is open', () => {
    const h = composing('a3', { revealedCells: cells({ a3: true }), filled: cells({ a3: 'ד' }) })
    h.compose('א')
    expect(h.take()).toEqual(['share'])
    expect(h.at).toBe('a3')
  })

  it('writes pencil letters in pencil mode', () => {
    const h = composing('a0', { pencilMode: true })
    h.compose('א')
    expect(h.take()).toEqual(['a0=א pencil', 'share'])
  })

  it('writes nothing with no word selected', () => {
    const h = mount()
    h.compositionStart()
    h.compose('א')
    h.compositionEnd()
    expect(h.log).toEqual([])
    expect(follows).toEqual([])
    expect(h.input.value).toBe(SENTINEL)
  })

  it('is ignored on a solved board', () => {
    const h = composing('a0', {})
    h.set({ solved: true })
    h.compose('א')
    expect(h.log).toEqual([])
  })
})

// iOS Safari takes the composed text out, puts the committed one in as a plain input, then ends the composition.
describe('WebKit input order', () => {
  it.each([true, false])('ignores deleteCompositionText (composing: %s)', (isComposing) => {
    const h = composing('a0')
    h.compose('אב')
    h.take()
    h.compose('', { target: { value: '' }, inputType: 'deleteCompositionText', isComposing })
    expect(h.log).toEqual([])
    expect(follows).toEqual(['always'])
    expect(h.input.value).toBe('')
    expect(h.at).toBe('a2')
  })

  it('does not take deleteCompositionText for a Backspace outside a composition', () => {
    const h = mount({ filled: cells({ a0: 'א' }) })
    h.start('a0')
    fireEvent.input(h.input, { target: { value: '' }, inputType: 'deleteCompositionText' })
    expect(h.log).toEqual([])
  })

  it('does not type the committed text again', () => {
    const h = composing('a0')
    h.compose('אב')
    h.take()
    h.compose('', { target: { value: '' }, inputType: 'deleteCompositionText' })
    h.compose('אב', { inputType: 'insertFromComposition', isComposing: false })
    expect(h.take()).toEqual(['share'])
    expect(h.input.value).toBe(SENTINEL)
    h.compositionEnd()
    expect(h.log).toEqual([])
    expect(h.at).toBe('a2')
    h.type('ג')
    expect(h.take()).toEqual(['a2=ג', 'share'])
  })

  it('writes a committed text that differs from the composed one', () => {
    const h = composing('a0')
    h.compose('אב')
    h.take()
    h.compose('אג', { inputType: 'insertFromComposition', isComposing: false })
    expect(h.take()).toEqual(['a1=ג', 'share'])
    expect(h.input.value).toBe(SENTINEL)
  })

  it('counts the committed letters once towards a retyped word', () => {
    const h = mount({ filled: cells({ a0: 'א', a1: 'ב' }) })
    h.select('a')
    h.compositionStart()
    h.compose('א')
    h.compose('א', { inputType: 'insertFromComposition', isComposing: false })
    h.compositionEnd()
    h.take()
    h.type('ב')
    h.type('ג')
    expect(h.take()).toEqual(['a3=ב local', 'a3=ג local'])
    h.type('ד')
    expect(h.take()).toEqual(['a3=ד', 'a2=ג', 'a3=ד', 'share'])
  })
})

describe('composing a whole word again', () => {
  const picked = (session = { filled: cells({ a0: 'א', a1: 'ב' }) }) => {
    const h = mount(session)
    h.select('a')
    h.take()
    h.compositionStart()
    return h
  }
  // The word אבגד composed from a2, which realigns it.
  const realigned = () => {
    const h = picked()
    for (const text of ['א', 'אב', 'אבג', 'אבגד']) h.compose(text)
    return h
  }

  it('holds the letters, then moves the word into place', () => {
    const h = picked()
    h.compose('א')
    expect(h.take()).toEqual(['a2=א local'])
    h.compose('אב')
    expect(h.take()).toEqual(['a3=ב local'])
    h.compose('אבג')
    expect(h.take()).toEqual(['a3=ג local'])
    h.compose('אבגד')
    expect(h.take()).toEqual(['a2=ג', 'a3=ד', 'share'])
    expect(h.at).toBe('a3')
    expect(follows).toEqual(['ifHidden', 'always', 'always', 'always', 'always'])
    // The realignment sent everything, so no timer is left to send again.
    act(() => vi.advanceTimersByTime(3000))
    h.compositionEnd()
    expect(h.log).toEqual([])
  })

  it('sends held letters 3 s after the last one', () => {
    const h = picked()
    h.compose('א')
    h.take()
    act(() => vi.advanceTimersByTime(2999))
    expect(h.log).toEqual([])
    act(() => vi.advanceTimersByTime(1))
    expect(h.log).toEqual(['share'])
  })

  it('then compares against the letters where they now sit', () => {
    const h = realigned()
    h.take()
    h.compose('אבגה')
    expect(h.take()).toEqual(['a3=ה', 'share'])
    expect(h.at).toBe('a3')
  })

  it('never clears the squares that were filled before', () => {
    const h = realigned()
    h.take()
    h.compose('אב')
    expect(h.take()).toEqual(['a2=-', 'a3=-', 'share'])
    expect(h.at).toBe('a2')
    h.compose('')
    expect(h.take()).toEqual(['share'])
    expect(h.at).toBe('a0')
  })

  it('places letters composed after typed ones', () => {
    const h = picked()
    h.compositionEnd()
    h.type('א')
    h.take()
    h.compositionStart()
    h.compose('בגד')
    expect(h.take()).toEqual(['a2=ג', 'a3=ד', 'share'])
    h.compose('בגה')
    expect(h.take()).toEqual(['a3=ה', 'share'])
  })

  it('gives a locked square none of the other letters', () => {
    const h = picked({ revealedCells: cells({ a3: true }), filled: cells({ a0: 'א', a3: 'ד' }) })
    h.compose('אבג')
    expect(h.take()).toEqual(['a1=א local', 'a2=ג local'])
    h.compose('אבגד')
    // The realignment asks for a3 too; the session refuses a revealed square.
    expect(h.take()).toEqual(['a1=ב', 'a2=ג', 'a3=ד', 'share'])
    h.compose('אהגד')
    expect(h.take()).toEqual(['a1=ה', 'share'])
  })
})
