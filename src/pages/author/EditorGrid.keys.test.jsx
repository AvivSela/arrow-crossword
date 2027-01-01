// @vitest-environment jsdom
// EditorGrid's keyboard: the one tab stop, the arrows as seen on the right-to-left grid, and the keys that act on a
// cell. Written before the grid was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cell, focus, halves, key, mount, stubBrowser, tabStops, teardown } from './EditorGrid.harness'
import { board, makeDraft } from './EditorGrid.fixtures'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const focused = () => document.activeElement.dataset.cell
// Presses `k` on the focused cell and says where focus went.
const press = (from, k, init) => {
  focus(cell(...from))
  const taken = !key(cell(...from), k, init)
  return [focused(), taken]
}

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('the tab stop', () => {
  it('starts at the first cell and follows focus', () => {
    mount(board())
    expect(tabStops()).toEqual(['0-0'])
    focus(cell(3, 4))
    expect(tabStops()).toEqual(['3-4'])
    expect(document.querySelectorAll('[data-cell][tabindex="-1"]')).toHaveLength(24)
  })

  it('stays inside a board that shrank', () => {
    const { update } = mount(makeDraft())
    focus(cell(4, 3))
    update({ draft: makeDraft([], { rows: 3, cols: 2 }) })
    expect(tabStops()).toEqual(['2-1'])
  })

  it('stays on its cell when the cell changes kind', () => {
    const { update } = mount(makeDraft())
    focus(cell(0, 0))
    const before = cell(0, 0)
    update({ draft: board() })
    expect(cell(0, 0)).toBe(before)
    expect(document.activeElement).toBe(before)
  })
})

describe('moving', () => {
  it.each([
    ['ArrowUp', '1-2'],
    ['ArrowDown', '3-2'],
    ['ArrowLeft', '2-3'], // the grid is right-to-left: left is the next column
    ['ArrowRight', '2-1'],
    ['Home', '2-0'],
    ['End', '2-4'],
  ])('%s goes to %s', (k, to) => {
    mount(board())
    expect(press([2, 2], k)).toEqual([to, true])
    expect(tabStops()).toEqual([to])
  })

  it.each([
    [[0, 2], 'ArrowUp'],
    [[4, 2], 'ArrowDown'],
    [[2, 4], 'ArrowLeft'],
    [[2, 0], 'ArrowRight'],
  ])('stays at %o on %s', (from, k) => {
    mount(board())
    expect(press(from, k)).toEqual([from.join('-'), true])
  })

  it('also moves with Shift, and with focus on something inside the cell', () => {
    mount(board())
    expect(press([2, 2], 'ArrowDown', { shiftKey: true })[0]).toBe('3-2')
    key(halves(3, 2)[0], 'ArrowUp')
    expect(focused()).toBe('2-2')
  })

  it.each(['altKey', 'ctrlKey', 'metaKey'])('leaves keys with %s alone', (mod) => {
    const { props } = mount(board())
    for (const k of ['ArrowLeft', 'Enter', 'F2']) expect(press([2, 2], k, { [mod]: true })).toEqual(['2-2', false])
    expect(props.onCellClick).not.toHaveBeenCalled()
    expect(props.onEditClue).not.toHaveBeenCalled()
  })

  it('leaves other keys alone', () => {
    mount(board())
    for (const k of ['a', 'Tab', 'Escape', 'Delete']) expect(press([2, 2], k)).toEqual(['2-2', false])
  })
})

describe('acting on a cell', () => {
  it('F2 edits the cell’s clue, from inside it too, and when read-only', () => {
    const { props, update } = mount(board())
    expect(press([0, 0], 'F2')[1]).toBe(true)
    key(halves(3, 2)[1], 'F2')
    update({ readOnly: true })
    press([1, 4], 'F2')
    expect(props.onEditClue.mock.calls).toEqual([
      [0, 0],
      [3, 2],
      [1, 4],
    ])
  })

  it.each(['Enter', ' '])('%j does what a click does', (k) => {
    const { props } = mount(board())
    expect(press([1, 4], k)[1]).toBe(true)
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(1, 4)
  })

  it.each(['Enter', ' '])('%j is left to a button inside the cell', (k) => {
    const { props } = mount(board())
    expect(key(halves(0, 0)[0], k)).toBe(true)
    expect(props.onCellClick).not.toHaveBeenCalled()
  })

  it('does nothing but keeps the page still when read-only', () => {
    const { props } = mount(board(), { readOnly: true })
    expect(press([0, 0], 'Enter', { shiftKey: true })[1]).toBe(true)
    expect(press([1, 4], ' ')[1]).toBe(true)
    expect(props.onCellClick).not.toHaveBeenCalled()
    expect(props.onAddSecondClue).not.toHaveBeenCalled()
  })

  it('Shift+Enter adds a second clue to a cell with one', () => {
    const { props } = mount(board())
    press([0, 0], 'Enter', { shiftKey: true })
    expect(props.onAddSecondClue).toHaveBeenCalledExactlyOnceWith({ r: 0, c: 0 })
    expect(props.onCellClick).not.toHaveBeenCalled()
  })

  it.each([
    ['an empty cell', [1, 4], {}],
    ['a full cell', [3, 2], {}],
    ['a picture cell', [2, 0], {}],
    ['cells edited', [0, 0], { mode: 'cells' }],
  ])('Shift+Enter is a click on %s', (_, at, over) => {
    const { props } = mount(board(), over)
    press(at, 'Enter', { shiftKey: true })
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(...at)
    expect(props.onAddSecondClue).not.toHaveBeenCalled()
  })

  it('Shift+Space is a click', () => {
    const { props } = mount(board())
    press([0, 0], ' ', { shiftKey: true })
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(0, 0)
    expect(props.onAddSecondClue).not.toHaveBeenCalled()
  })
})
