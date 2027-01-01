// @vitest-environment jsdom
// When held letters are sent, moves made while composing, the wrong-keyboard hint and the demo board's session.

import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cells, key, mount, setup, teardown } from './solverCursorHarness'

vi.mock('./useKeepCursorInView', () => import('./solverCursorFollows'))

beforeEach(setup)
afterEach(teardown)

const wait = (ms) => act(() => vi.advanceTimersByTime(ms))
const hide = (state) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  act(() => document.dispatchEvent(new Event('visibilitychange')))
}
const leavePage = () => act(() => window.dispatchEvent(new Event('pagehide')))

// A word retyped from past its filled squares, with one letter held back.
const holding = () => {
  const h = mount({ filled: cells({ a0: 'א', a1: 'ב' }) })
  h.select('a')
  h.take()
  h.type('א')
  h.take()
  return h
}

describe('held letters', () => {
  it('are sent 3 s after the last key', () => {
    const h = holding()
    wait(2999)
    expect(h.log).toEqual([])
    wait(1)
    expect(h.take()).toEqual(['share'])
    wait(10000)
    expect(h.log).toEqual([])
  })

  it('wait again on each key', () => {
    const h = holding()
    wait(2000)
    h.type('ב')
    h.take()
    wait(2999)
    expect(h.log).toEqual([])
    wait(1)
    expect(h.log).toEqual(['share'])
  })

  it('are sent once when something else sends them first', () => {
    const h = holding()
    h.run((c) => c.share())
    expect(h.take()).toEqual(['share'])
    wait(10000)
    expect(h.log).toEqual([])
  })

  it('can be made to wait from outside', () => {
    const h = mount()
    h.run((c) => c.share(true))
    expect(h.log).toEqual([])
    wait(3000)
    expect(h.log).toEqual(['share'])
  })

  it('are sent when the tab is hidden, not when it shows again', () => {
    const h = holding()
    hide('visible')
    expect(h.log).toEqual([])
    hide('hidden')
    expect(h.take()).toEqual(['share'])
    // The timer still runs; sending again finds nothing held.
    wait(3000)
    expect(h.log).toEqual(['share'])
  })

  it('are sent on pagehide', () => {
    const h = holding()
    leavePage()
    expect(h.log).toEqual(['share'])
  })

  it('are sent on unmount, which stops the timer and the listeners', () => {
    const h = holding()
    h.view.unmount()
    expect(h.take()).toEqual(['share'])
    wait(10000)
    hide('hidden')
    leavePage()
    expect(h.log).toEqual([])
  })

  it('are not sent by a re-render', () => {
    const h = mount()
    h.set({ filled: cells({ a0: 'א' }) })
    h.set({ solved: true })
    expect(h.log).toEqual([])
  })
})

// Blurring a composing input ends the composition at once, as browsers do; jsdom needs telling.
const imeEndsOnBlur = (h, events) =>
  h.input.addEventListener('blur', () => {
    events.push(`blur ${h.where()}`)
    h.compositionEnd()
  })

const square = (c, r) => `calc(${c} * (var(--cell) + 1px))|calc(${r} * (var(--cell) + 1px))`

describe('moving while composing', () => {
  it.each([
    ['a clue tap', (h) => h.select('c')],
    ['Tab', (h) => h.press('Tab', { shiftKey: true })],
  ])('commits into the old word before %s starts the new one', (_, move) => {
    const h = mount({ filled: cells({ a0: 'א', a1: 'ב', c0: 'א' }) })
    h.select('a')
    h.compositionStart()
    h.compose('א')
    h.take()
    const events = []
    imeEndsOnBlur(h, events)
    h.input.addEventListener('focus', () => events.push(`focus ${h.where()}`))
    move(h)
    // The blur comes on the old square, the focus on the new one.
    expect(events).toEqual([`blur ${square(4, 1)}`, `focus ${square(1, 3)}`])
    expect(h.take()).toEqual(['share'])
    expect(h.at).toBe('c1')
    // Had the old word's letter gone into the new run, these would not be a retype of it.
    h.type('א')
    expect(h.take()).toEqual(['c1=א local'])
    h.type('ב')
    h.type('ג')
    expect(h.take()).toEqual(['c2=ב local', 'c2=ג', 'c1=ב', 'c2=ג', 'share'])
  })

  it.each([
    ['a square tap', (h) => h.tap('c0')],
    ['going to a square', (h) => h.run((c) => c.goToCell(key('c0')))],
  ])('blurs before %s', (_, move) => {
    const h = mount()
    h.start('a0')
    h.compositionStart()
    h.compose('א')
    h.take()
    const events = []
    imeEndsOnBlur(h, events)
    move(h)
    expect(events).toEqual([`blur ${square(2, 1)}`])
    expect(h.take()).toEqual(['share'])
    expect(document.activeElement).toBe(h.input)
    h.compositionStart()
    h.compose('ב')
    expect(h.take()).toEqual(['c0=ב', 'share'])
  })

  it('blurs when a word is picked after composing with none selected', () => {
    const h = mount()
    h.input.focus()
    h.compose('א')
    const blurred = vi.fn()
    h.input.addEventListener('blur', blurred)
    h.tap('a0')
    expect(blurred).toHaveBeenCalledOnce()
  })

  it('does not blur otherwise', () => {
    const h = mount()
    h.start('a0')
    h.compositionStart()
    h.compose('א')
    h.compositionEnd()
    const blurred = vi.fn()
    h.input.addEventListener('blur', blurred)
    h.tap('c0')
    expect(blurred).not.toHaveBeenCalled()
  })
})

describe('the wrong-keyboard hint', () => {
  it('shows on a Latin letter and clears after 6 s', () => {
    const h = mount()
    h.start('a0')
    h.type('a')
    expect(h.cursor.wrongKeyboard).toBe(true)
    expect(h.take()).toEqual(['share'])
    wait(5999)
    expect(h.cursor.wrongKeyboard).toBe(true)
    wait(1)
    expect(h.cursor.wrongKeyboard).toBe(false)
  })

  it('comes once per visit', () => {
    const h = mount()
    h.start('a0')
    h.type('a')
    wait(6000)
    h.type('b')
    expect(h.cursor.wrongKeyboard).toBe(false)
  })

  it('shows while composing too', () => {
    const h = mount()
    h.start('a0')
    h.compose('q')
    expect(h.cursor.wrongKeyboard).toBe(true)
  })

  it.each(['א', '5', '!', 'é'])('does not show for %s', (typed) => {
    const h = mount()
    h.start('a0')
    h.type(typed)
    expect(h.cursor.wrongKeyboard).toBe(false)
  })

  it('is cancelled by unmounting', () => {
    const h = mount()
    h.start('a0')
    const started = vi.spyOn(globalThis, 'setTimeout')
    const cleared = vi.spyOn(globalThis, 'clearTimeout')
    h.type('a')
    const hint = started.mock.calls.findIndex(([, ms]) => ms === 6000)
    const id = started.mock.results[hint].value
    expect(cleared).not.toHaveBeenCalledWith(id)
    h.view.unmount()
    expect(cleared).toHaveBeenCalledWith(id)
  })
})

// landing/DemoBoard gives no more than this, and keeps Tab for itself.
describe("the demo board's partial session", () => {
  const demo = (pencilMode) => ({ pencilMode, shareLetters: () => {}, touched: {} })

  it.each([false, undefined])('types, erases, moves and unmounts (pencilMode: %s)', (pencilMode) => {
    const h = mount(demo(pencilMode))
    h.select('a')
    h.type('אב')
    // a2 is empty, so this goes back to a1.
    h.press('Backspace')
    h.press('ArrowDown')
    h.tap('c0')
    h.compositionStart()
    h.compose('ג')
    h.compositionEnd()
    expect(h.log).toEqual(['a0=א', 'a1=ב', 'a1=-', 'c0=ג'])
    expect(h.at).toBe('c1')
    h.view.unmount()
  })
})
