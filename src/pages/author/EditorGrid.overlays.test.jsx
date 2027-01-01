// @vitest-environment jsdom
// EditorGrid: the full-text popup and its mix with the other handlers of a cell, the cell width, crossing conflicts,
// the flash and the line that says what is selected. Written before the grid was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent } from '@testing-library/react'
import {
  a,
  cell,
  classes,
  focus,
  frameObservers,
  halves,
  mount,
  resize,
  spoken,
  stubBrowser,
  tabStops,
  teardown,
  transfer,
} from './EditorGrid.harness'
import { board, makeDraft } from './EditorGrid.fixtures'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const popup = () => document.querySelector('.au-peek')
const texts = () => popup() && [...popup().children].map((p) => p.textContent)
// jsdom has no :hover or :focus-visible of its own.
const under = (el) => {
  const matches = el.matches.bind(el)
  el.matches = (selector) => selector === ':hover' || selector === ':focus-visible' || matches(selector)
  return el
}
const move = (el, over) => fireEvent.pointerMove(under(el), { pointerType: 'mouse', buttons: 0, ...over })
const wait = (ms) => act(() => vi.advanceTimersByTime(ms))
const rest = (r, c) => {
  move(cell(r, c))
  wait(400)
}

beforeEach(() => {
  stubBrowser()
  vi.useFakeTimers()
})
afterEach(teardown)

describe('the full-text popup', () => {
  it('opens after the mouse rests on a clue cell, and closes after it leaves', () => {
    mount(board())
    move(cell(0, 0))
    wait(399)
    expect(popup()).toBeNull()
    wait(1)
    expect(texts()).toEqual(['שאלה'])
    fireEvent.pointerLeave(cell(0, 0))
    wait(149)
    expect(popup()).toBeTruthy()
    wait(1)
    expect(popup()).toBeNull()
  })

  it('stays while the mouse is on it', () => {
    mount(board())
    rest(0, 0)
    fireEvent.pointerLeave(cell(0, 0))
    fireEvent.pointerEnter(popup())
    wait(1000)
    expect(popup()).toBeTruthy()
    fireEvent.pointerLeave(popup())
    wait(150)
    expect(popup()).toBeNull()
  })

  it('has every text of the cell’s clues, and nothing for a cell without any', () => {
    const draft = board()
    draft.placements[3].snapshot.clue = 'הצידה'
    mount(draft)
    rest(3, 2)
    expect(texts()).toEqual(['הצידה', 'למטה'])
    fireEvent.pointerLeave(cell(3, 2))
    wait(150)
    rest(4, 0)
    expect(popup()).toBeNull()
    rest(1, 0)
    expect(popup()).toBeNull()
  })

  it('opens at once for the keyboard, moving the tab stop too, and closes on blur', () => {
    mount(board())
    focus(under(cell(0, 0)))
    expect(texts()).toEqual(['שאלה'])
    expect(tabStops()).toEqual(['0-0'])
    focus(cell(1, 4))
    expect(popup()).toBeNull()
    expect(tabStops()).toEqual(['1-4'])
    focus(cell(0, 0))
    expect(tabStops()).toEqual(['0-0'])
  })

  it('closes on Escape, used up', () => {
    mount(board())
    rest(0, 0)
    expect(fireEvent.keyDown(cell(0, 0), { key: 'Escape' })).toBe(false)
    expect(popup()).toBeNull()
  })

  it('gets out of the way of a press', () => {
    mount(board())
    rest(0, 0)
    fireEvent.pointerDown(cell(1, 4), { pointerType: 'mouse', button: 0 })
    expect(popup()).toBeNull()
  })

  it('gets out of the way of a clue drag, which the cell under it still takes', () => {
    const { props } = mount(board())
    rest(0, 0)
    fireEvent.dragStart(halves(0, 0)[0], { dataTransfer: transfer() })
    expect(popup()).toBeNull()
    fireEvent.drop(cell(1, 4), { dataTransfer: transfer() })
    expect(props.onMoveClue).toHaveBeenCalledExactlyOnceWith(0, 1, 4)
  })

  it('works on a cell that is also painted, and does not open during the stroke', () => {
    const { props } = mount(board(), { mode: 'cells' })
    rest(0, 0)
    expect(popup()).toBeTruthy()
    fireEvent.pointerDown(cell(0, 0), { pointerType: 'mouse', button: 0, buttons: 1 })
    expect(popup()).toBeNull()
    fireEvent.pointerLeave(cell(0, 0))
    move(cell(3, 2), { buttons: 1 })
    fireEvent.pointerEnter(cell(3, 2), { pointerType: 'mouse', buttons: 1 })
    wait(400)
    expect(popup()).toBeNull()
    expect(props.onPaint).toHaveBeenCalled()
  })

  it('leaves a picture cell’s click, paint press and drag working', () => {
    const { props } = mount(board())
    rest(1, 0)
    fireEvent.pointerDown(cell(1, 0), { pointerType: 'mouse', button: 0 })
    fireEvent.click(cell(1, 0))
    focus(under(cell(1, 0)))
    fireEvent.dragStart(cell(1, 0), { dataTransfer: transfer() })
    fireEvent.drop(cell(3, 3), { dataTransfer: transfer() })
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(1, 0)
    expect(props.onMovePicture).toHaveBeenCalledExactlyOnceWith(1, { r: 3, c: 3 })
    expect(tabStops()).toEqual(['1-0'])
  })

  it('does not open on touch, or for a touch pointer', () => {
    mount(board())
    move(cell(0, 0), { pointerType: 'touch' })
    wait(400)
    expect(popup()).toBeNull()
    teardown()
    stubBrowser({ touch: true })
    vi.useFakeTimers()
    mount(board())
    rest(0, 0)
    focus(under(cell(0, 0)))
    expect(popup()).toBeNull()
  })

  it('goes when its clue loses its text or its cell', () => {
    const { update } = mount(board())
    rest(0, 0)
    update({ draft: makeDraft() })
    expect(popup()).toBeNull()
    update({ draft: board() })
    rest(0, 0)
    update({ draft: makeDraft([], { rows: 0, cols: 0 }) })
    expect(popup()).toBeNull()
  })
})

describe('the cell width', () => {
  it('is watched on the frame until the grid goes', () => {
    const { unmount } = mount(board())
    expect(frameObservers()).toHaveLength(1)
    unmount()
    expect(frameObservers()).toHaveLength(0)
  })

  it('follows the board’s columns', () => {
    const { update } = mount(board(), { sel: 0 })
    resize(240)
    expect(document.querySelector('.au-slot')).toBeTruthy()
    update({
      draft: { ...board(), cols: 7, cells: makeDraft([], { blocks: [] }).cells.map((row) => [...row, ...row]) },
    })
    expect(document.querySelector('.au-slot')).toBeNull()
  })
})

describe('conflicts', () => {
  const clashes = [{ cell: { r: 0, c: 2 }, sides: [{ letter: 'ב' }, { letter: 'א' }] }]

  it('marks the cell and says both letters, the shown one first', () => {
    mount(board(), { clashes })
    expect(classes(cell(0, 2))).toEqual(['au-cell', 'au-cell--answer', 'au-cell--conflict'])
    expect(cell(0, 2).querySelector('.au-conflict').textContent).toBe('!')
    expect(spoken(cell(0, 2))).toBe(`${a.letter} מ, ${a.conflict('א', 'ב')}`)
    expect(document.querySelectorAll('.au-cell--conflict')).toHaveLength(1)
  })
})

describe('the flash', () => {
  const flashes = () => [...document.querySelectorAll('.au-flash')]

  it('lights one cell, anew for each number', () => {
    const { update } = mount(board(), { flash: { cell: { r: 1, c: 4 }, n: 1 } })
    const [first] = flashes()
    expect(first.parentElement).toBe(cell(1, 4))
    expect(first.getAttribute('aria-hidden')).toBe('true')
    update({ zoom: 'large' })
    expect(flashes()).toEqual([first])
    update({ flash: { cell: { r: 1, c: 4 }, n: 2 } })
    expect(flashes()).toHaveLength(1)
    expect(flashes()[0]).not.toBe(first)
    update({ flash: null })
    expect(flashes()).toEqual([])
  })
})

describe('what is selected', () => {
  const line = () => document.querySelector('[aria-live="polite"]')

  it('says the clue and its place in its cell', () => {
    const { update } = mount(board())
    expect(line().textContent).toBe('')
    update({ sel: 0 })
    expect(line().textContent).toBe(a.selected(1, 1, 1))
    update({ sel: 3 })
    expect(line().textContent).toBe(a.selected(4, 2, 2))
  })
})
