// @vitest-environment jsdom
// Selecting by clue and square taps, what the hook returns and the hidden input.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cellKey } from './boardRender'
import { keepFocus } from './useSolverCursor'
import { SENTINEL, cells, key, mount, placement, setup, teardown } from './solverCursorHarness'
import { follows, keepThroughZoom } from './solverCursorFollows'

vi.mock('./useKeepCursorInView', () => import('./solverCursorFollows'))

beforeEach(setup)
afterEach(teardown)

describe('the returned object', () => {
  it('has nothing selected at first', () => {
    const h = mount()
    expect(h.cursor.active).toBeNull()
    expect(h.cursor.activePlacement).toBeNull()
    expect(h.cursor.activeCell).toBeNull()
    expect(h.cursor.activePathKeys).toEqual(new Set())
    expect(h.cursor.wrongKeyboard).toBe(false)
    expect(h.cursor.typing).toBe('typing')
    expect(h.cursor.keepThroughZoom).toBe(keepThroughZoom)
    expect(h.log).toEqual([])
  })

  it('keeps its members', () => {
    expect(Object.keys(mount().cursor).sort()).toEqual(
      [
        'active',
        'activeCell',
        'activePathKeys',
        'activePlacement',
        'enterGrid',
        'exitRef',
        'focusInput',
        'goToCell',
        'inputProps',
        'jumpWord',
        'keepThroughZoom',
        'keyAt',
        'onExitKeyDown',
        'pencilRef',
        'scopeKeys',
        'selectCell',
        'selectPlacement',
        'share',
        'typing',
        'wrongKeyboard',
      ].sort()
    )
  })

  it('describes the selected word and square', () => {
    const h = mount()
    h.tap('a2')
    expect(h.cursor.active).toEqual({ pid: 'a', i: 2 })
    expect(h.cursor.activePlacement).toBe(placement('a'))
    expect(h.cursor.activeCell).toEqual({ r: 1, c: 3 })
    expect(h.cursor.activePathKeys).toEqual(new Set(['a0', 'a1', 'a2', 'a3'].map(key)))
    expect(h.cursor.keyAt(placement('b'), 2)).toBe(cellKey(2, 2))
  })

  it('gives the keys of the square, the word or the board', () => {
    const h = mount()
    expect(h.cursor.scopeKeys('cell')).toEqual([])
    expect(h.cursor.scopeKeys('word')).toEqual([])
    const all = ['a0', 'a1', 'a2', 'a3', 'b0', 'b2', 'c0', 'c1', 'c2'].map(key)
    expect(h.cursor.scopeKeys('board')).toEqual(all)
    h.tap('a2')
    expect(h.cursor.scopeKeys('cell')).toEqual([key('a2')])
    expect(h.cursor.scopeKeys('word')).toEqual(['a0', 'a1', 'a2', 'a3'].map(key))
    expect(h.cursor.scopeKeys('board')).toEqual(all)
  })
})

describe('the hidden input', () => {
  it('holds the sentinel and stays out of the way of the keyboard', () => {
    const { input } = mount()
    expect(input.value).toBe(SENTINEL)
    expect(input.readOnly).toBe(false)
    const attributes = Object.fromEntries([...input.attributes].map((a) => [a.name, a.value]))
    expect(attributes).toMatchObject({
      dir: 'rtl',
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-describedby': 'sv-keys-hint',
      enterkeyhint: 'next',
      class: 'sv-input',
    })
    expect(input.style.opacity).toBe('0')
    expect(input.style.fontSize).toBe('16px')
    expect(input.style.pointerEvents).toBe('none')
    expect(input.style.caretColor).toBe('transparent')
    // jsdom writes a transparent background shorthand as 'none'.
    expect(input.style.background).toBe('none')
    expect([input.style.borderWidth, input.style.padding, input.style.margin]).toEqual(['0px', '0px', '0px'])
  })

  it('sits on the selected square, measured from the right', () => {
    const h = mount()
    expect(h.input.style.right).toBe('0px')
    expect(h.input.style.top).toBe('0px')
    h.tap('a2')
    expect(h.input.style.right).toBe('calc(3 * (var(--cell) + 1px))')
    expect(h.input.style.top).toBe('calc(1 * (var(--cell) + 1px))')
  })

  it('is already on the new square when it takes focus', () => {
    const h = mount()
    const focusedAt = []
    h.input.addEventListener('focus', () => focusedAt.push(h.where()))
    h.tap('a2')
    expect(document.activeElement).toBe(h.input)
    h.input.blur()
    h.select('c')
    h.input.blur()
    h.run((c) => c.goToCell(key('b2')))
    expect(focusedAt).toEqual([
      'calc(3 * (var(--cell) + 1px))|calc(1 * (var(--cell) + 1px))',
      'calc(0 * (var(--cell) + 1px))|calc(3 * (var(--cell) + 1px))',
      'calc(2 * (var(--cell) + 1px))|calc(2 * (var(--cell) + 1px))',
    ])
  })

  it('keepFocus stops a press from taking the focus', () => {
    const preventDefault = vi.fn()
    keepFocus({ preventDefault })
    expect(preventDefault).toHaveBeenCalledOnce()
  })
})

describe('tapping a clue', () => {
  it('goes to the first square, focuses and follows if hidden', () => {
    const h = mount()
    h.select('a')
    expect(h.at).toBe('a0')
    expect(document.activeElement).toBe(h.input)
    expect(h.log).toEqual(['share'])
    expect(follows).toEqual(['ifHidden'])
  })

  it('goes to the first empty square', () => {
    const h = mount({ filled: cells({ a0: 'א', a1: 'ב', a3: 'ד' }) })
    h.select('a')
    expect(h.at).toBe('a2')
  })

  it('goes to a square a Check marked wrong', () => {
    const h = mount({ filled: cells({ a0: 'א', a1: 'ב' }), checked: cells({ a1: true }) })
    h.select('a')
    expect(h.at).toBe('a1')
  })

  it('goes to the first square of a full word', () => {
    const h = mount({ filled: cells({ c0: 'א', c1: 'ב', c2: 'ג' }) })
    h.select('c')
    expect(h.at).toBe('c0')
  })

  it('counts a pencil letter as still to be typed', () => {
    const h = mount({ filled: cells({ a0: 'א' }), pencil: cells({ a1: 'ב' }) })
    h.select('a')
    expect(h.at).toBe('a1')
  })
})

describe('tapping a square', () => {
  it('cycles between the words at a crossing on each further tap', () => {
    const h = mount()
    h.tap('a1')
    expect(h.at).toBe('a1')
    h.tap('a1')
    expect(h.at).toBe('b1')
    h.tap('a1')
    expect(h.at).toBe('a1')
    expect(h.log).toEqual(['share', 'share', 'share'])
    expect(follows).toEqual([])
  })

  it('keeps the selected word when coming to the crossing from elsewhere', () => {
    const h = mount()
    h.tap('b0')
    h.tap('a1')
    expect(h.at).toBe('b1')
    h.tap('a3')
    h.tap('a1')
    expect(h.at).toBe('a1')
  })

  it('stays put on a second tap where one word runs', () => {
    const h = mount()
    h.tap('a2')
    h.tap('a2')
    expect(h.at).toBe('a2')
    expect(document.activeElement).toBe(h.input)
  })

  it('stays on a filled square', () => {
    const h = mount({ filled: cells({ a0: 'א' }) })
    h.tap('a0')
    expect(h.at).toBe('a0')
  })
})

describe('going to a square', () => {
  it('stays in the selected word through a crossing, else takes the first word', () => {
    const h = mount()
    h.run((c) => c.goToCell(key('a1')))
    expect(h.at).toBe('a1')
    h.tap('b0')
    h.take()
    follows.length = 0
    h.run((c) => c.goToCell(key('a1')))
    expect(h.at).toBe('b1')
    expect(h.log).toEqual(['share'])
    expect(follows).toEqual(['always'])
    h.run((c) => c.goToCell(key('c2')))
    expect(h.at).toBe('c2')
    expect(document.activeElement).toBe(h.input)
  })
})
