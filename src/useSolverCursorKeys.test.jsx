// @vitest-environment jsdom
// Moving by keys, word jumps and the skip link, a solved board, and the way out of the grid.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SENTINEL, cells, key, mount, teardown, setup } from './solverCursorHarness'
import { follows } from './solverCursorFollows'

vi.mock('./useKeepCursorInView', () => import('./solverCursorFollows'))

beforeEach(setup)
afterEach(teardown)

describe('arrows', () => {
  // The grid is right to left: screen left is the next column.
  it.each([
    ['ArrowLeft', 'a1', 'a2'],
    ['ArrowRight', 'a2', 'a1'],
    ['ArrowDown', 'b0', 'b1'],
    ['ArrowUp', 'b2', 'b1'],
  ])('%s from %s goes to %s', (arrow, from, to) => {
    const h = mount()
    h.start(from)
    expect(h.press(arrow)).toBe(false)
    expect(h.at).toBe(to)
    expect(h.log).toEqual(['share'])
    expect(follows).toEqual(['always'])
  })

  it('jumps over squares no word runs through', () => {
    const h = mount()
    h.start('a0')
    h.press('ArrowDown')
    expect(h.at).toBe('c1')
    h.press('ArrowUp')
    expect(h.at).toBe('a0')
  })

  it('stays in the selected word through a crossing, else takes the word there', () => {
    const h = mount()
    h.start('a0')
    h.press('ArrowLeft')
    expect(h.at).toBe('a1')
    h.press('ArrowUp')
    expect(h.at).toBe('b0')
    h.press('ArrowDown')
    expect(h.at).toBe('b1')
  })

  it.each([
    ['ArrowUp', 'b0'],
    ['ArrowDown', 'c0'],
    ['ArrowRight', 'c0'],
    ['ArrowLeft', 'a3'],
    ['ArrowUp', 'a0'],
    ['ArrowRight', 'a0'],
  ])('%s at the edge of the board from %s does nothing', (arrow, from) => {
    const h = mount()
    h.start(from)
    expect(h.press(arrow)).toBe(false)
    expect(h.at).toBe(from)
    expect(h.log).toEqual([])
    expect(follows).toEqual([])
  })

  it('does nothing with no word selected', () => {
    const h = mount()
    expect(h.press('ArrowLeft')).toBe(false)
    expect(h.at).toBeNull()
    expect(h.log).toEqual([])
  })

  it('does not move the focus', () => {
    const h = mount()
    h.start('a0')
    h.input.blur()
    h.press('ArrowLeft')
    expect(h.at).toBe('a1')
    expect(document.activeElement).toBe(document.body)
  })
})

describe('word jumps', () => {
  it('Tab and Shift+Tab walk the words and wrap', () => {
    const h = mount()
    expect(h.press('Tab')).toBe(false)
    expect(h.at).toBe('a0')
    h.press('Tab')
    expect(h.at).toBe('b0')
    h.press('Tab')
    h.press('Tab')
    expect(h.at).toBe('a0')
    h.press('Tab', { shiftKey: true })
    expect(h.at).toBe('c0')
    expect(document.activeElement).toBe(h.input)
  })

  it('goes to the last word backwards from nothing', () => {
    const h = mount()
    h.run((c) => c.jumpWord(-1))
    expect(h.at).toBe('c0')
    expect(h.log).toEqual(['share'])
    expect(follows).toEqual(['always'])
  })

  it('lands on the first square still to be typed', () => {
    const h = mount({ filled: cells({ b0: 'א' }) })
    h.tap('a0')
    h.run((c) => c.jumpWord(1))
    expect(h.at).toBe('b1')
  })
})

describe('the skip link', () => {
  it('picks the first word when none is selected', () => {
    const h = mount()
    h.run((c) => c.enterGrid())
    expect(h.at).toBe('a0')
    expect(document.activeElement).toBe(h.input)
    expect(follows).toEqual(['always'])
  })

  it('goes back to the selected square without sharing', () => {
    const h = mount()
    h.start('c1')
    h.input.blur()
    h.run((c) => c.enterGrid())
    expect(h.at).toBe('c1')
    expect(document.activeElement).toBe(h.input)
    expect(h.log).toEqual([])
    expect(follows).toEqual(['always'])
  })
})

describe('a solved board', () => {
  it('drops the keyboard and is read-only', () => {
    const h = mount()
    h.tap('a0')
    expect(document.activeElement).toBe(h.input)
    h.set({ solved: true })
    expect(document.activeElement).toBe(document.body)
    expect(h.input.readOnly).toBe(true)
    h.run((c) => c.focusInput())
    expect(document.activeElement).toBe(document.body)
  })

  it('does not move, whatever is tapped', () => {
    const h = mount({ solved: true })
    h.tap('a0')
    h.select('a')
    h.run((c) => c.goToCell(key('a0')))
    h.run((c) => c.jumpWord(1))
    h.run((c) => c.enterGrid())
    expect(h.at).toBeNull()
    expect(h.log).toEqual([])
    // A clue tap and a word jump still ask to follow; with nothing moved that changes nothing.
    expect(follows).toEqual(['ifHidden', 'always', 'always'])
  })

  it('ignores typing and keys', () => {
    const h = mount()
    h.start('a0')
    h.set({ solved: true })
    h.type('א')
    expect(h.input.value).toBe(`${SENTINEL}א`)
    for (const k of ['Backspace', 'Delete', 'Tab', 'ArrowLeft']) expect(h.press(k)).toBe(true)
    expect(h.at).toBe('a0')
    expect(h.log).toEqual([])
  })

  it('still lets Escape out of the grid', () => {
    const h = mount({ solved: true })
    h.input.focus()
    h.press('Escape')
    expect(document.activeElement.id).toBe('exit')
  })
})

describe('keys left to the browser', () => {
  it.each(['ctrlKey', 'metaKey', 'altKey', 'isComposing'])('ignores keys with %s', (modifier) => {
    const h = mount({ filled: cells({ a0: 'א' }) })
    h.start('a0')
    for (const k of ['Backspace', 'Delete', 'Tab', 'ArrowLeft']) expect(h.press(k, { [modifier]: true })).toBe(true)
    expect(h.at).toBe('a0')
    expect(h.log).toEqual([])
  })

  it('leaves other keys alone', () => {
    const h = mount()
    h.start('a0')
    expect(h.press('Enter')).toBe(true)
    expect(h.press('א')).toBe(true)
    expect(h.log).toEqual([])
  })
})

describe('leaving the grid', () => {
  it('Escape blurs the input and stops after the grid', () => {
    const h = mount()
    h.tap('a0')
    const blurred = vi.fn()
    h.input.addEventListener('blur', blurred)
    h.press('Escape')
    expect(blurred).toHaveBeenCalledOnce()
    expect(document.activeElement.id).toBe('exit')
    expect(h.at).toBe('a0')
  })

  const shiftTab = (h, options) => {
    const exit = h.view.getByText('exit')
    exit.focus()
    const allowed = exit.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true, ...options })
    )
    return [allowed, document.activeElement.id]
  }

  it('Shift+Tab from the stop goes to the toolbar', () => {
    expect(shiftTab(mount())).toEqual([false, 'pencil'])
  })

  it.each([{ shiftKey: false }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { key: 'Enter' }])(
    'leaves %o to the browser',
    (options) => {
      expect(shiftTab(mount(), options)).toEqual([true, 'exit'])
    }
  )

  it('leaves Shift+Tab to the browser when the button is disabled or missing', () => {
    expect(shiftTab(mount({}, { pencilDisabled: true }))).toEqual([true, 'exit'])
    teardown()
    expect(shiftTab(mount({}, { pencilButton: false }))).toEqual([true, 'exit'])
  })
})
