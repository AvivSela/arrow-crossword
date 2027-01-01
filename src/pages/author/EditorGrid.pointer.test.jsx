// @vitest-environment jsdom
// EditorGrid with a mouse: clicks on cells and clue halves, the paint stroke, and dragging clues and pictures.
// Written before the grid was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent } from '@testing-library/react'
import { cell, halves, mount, stubBrowser, teardown, transfer } from './EditorGrid.harness'
import { board, makeDraft } from './EditorGrid.fixtures'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const mouse = { pointerType: 'mouse', button: 0, buttons: 1 }
const down = (r, c, over) => fireEvent.pointerDown(cell(r, c), { ...mouse, ...over })
const enter = (r, c, over) => fireEvent.pointerEnter(cell(r, c), { ...mouse, ...over })
const up = () => fireEvent.pointerUp(window)
const click = (r, c) => fireEvent.click(cell(r, c))
const at = (r, c) => ({ r, c })

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('clicking', () => {
  it('clicks the cell', () => {
    const { props } = mount(board())
    click(1, 4)
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(1, 4)
  })

  it('does nothing on a read-only board', () => {
    const { props } = mount(board(), { readOnly: true })
    click(1, 4)
    fireEvent.click(halves(0, 0)[0])
    expect(props.onCellClick).not.toHaveBeenCalled()
    expect(props.onSelect).not.toHaveBeenCalled()
  })

  it('on a clue half selects it, without clicking the cell', () => {
    const { props, update } = mount(board())
    fireEvent.click(halves(3, 2)[1])
    update({ sel: 0 })
    fireEvent.click(halves(0, 0)[0])
    expect(props.onSelect.mock.calls).toEqual([[2], [0]])
    expect(props.onCellClick).not.toHaveBeenCalled()
  })

  it('on the selected half of a shared cell clicks the cell, which selects the other', () => {
    const { props } = mount(board(), { sel: 2 })
    fireEvent.click(halves(3, 2)[1])
    expect(props.onSelect).not.toHaveBeenCalled()
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(3, 2)
  })

  it('on a clue half clicks the cell while cells are edited', () => {
    const { props } = mount(board(), { mode: 'cells' })
    fireEvent.click(halves(0, 0)[0])
    expect(props.onSelect).not.toHaveBeenCalled()
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(0, 0)
  })
})

describe('a paint stroke', () => {
  const paint = (over) => mount(makeDraft([], { blocks: ['4-0', '4-1'] }), { mode: 'cells', ...over })

  it('gives the crossed cells the role the first one lacks, from the second cell on', () => {
    const { props } = paint()
    down(0, 0)
    enter(0, 0)
    expect(props.onPaint.mock.calls).toEqual([[[at(0, 0)], 'block']])
    enter(0, 1)
    enter(0, 3)
    expect(props.onPaint.mock.calls.slice(1)).toEqual([
      [[at(0, 1)], 'block'],
      [[at(0, 2), at(0, 3)], 'block'],
    ])
  })

  it('includes the first cell in the first paint', () => {
    const { props } = paint()
    down(4, 0)
    expect(props.onPaint).not.toHaveBeenCalled()
    enter(4, 2)
    expect(props.onPaint).toHaveBeenCalledExactlyOnceWith([at(4, 0), at(4, 1), at(4, 2)], 'open')
  })

  it('keeps its role when the board re-renders under it', () => {
    const { props, update } = paint()
    down(0, 0)
    enter(0, 1)
    update({ draft: makeDraft([], { blocks: ['0-0', '0-1'] }) })
    enter(0, 2)
    expect(props.onPaint).toHaveBeenLastCalledWith([at(0, 2)], 'block')
  })

  it.each([
    ['a finger', { pointerType: 'touch' }],
    ['another button', { button: 2 }],
  ])('does not start with %s', (_, over) => {
    const { props } = paint()
    down(0, 0, over)
    enter(0, 1)
    expect(props.onPaint).not.toHaveBeenCalled()
  })

  it('does not start where painting is refused, but crosses such cells', () => {
    const canPaint = vi.fn((r) => r !== 1)
    const { props } = paint({ canPaint })
    down(1, 0)
    enter(0, 0)
    expect(props.onPaint).not.toHaveBeenCalled()
    down(0, 0)
    enter(1, 0)
    expect(canPaint.mock.calls).toEqual([
      [1, 0],
      [0, 0],
    ])
    expect(props.onPaint).toHaveBeenCalledExactlyOnceWith([at(0, 0), at(1, 0)], 'block')
  })

  it('does not start while clues are edited, nor on a read-only board', () => {
    const canPaint = vi.fn(() => true)
    const { props, update } = paint({ canPaint, mode: 'clues' })
    down(0, 0)
    update({ mode: 'cells' })
    enter(0, 1)
    update({ readOnly: true })
    down(0, 0)
    enter(0, 2)
    expect(canPaint).not.toHaveBeenCalled()
    expect(props.onPaint).not.toHaveBeenCalled()
  })

  it('pauses while the button is up, and stops when the mode changes', () => {
    const { props, update } = paint()
    down(0, 0)
    enter(0, 1, { buttons: 2 })
    update({ mode: 'clues' })
    enter(0, 1)
    expect(props.onPaint).not.toHaveBeenCalled()
  })

  it.each(['pointerUp', 'pointerCancel'])('ends on %s anywhere in the window', (end) => {
    const { props } = paint()
    down(0, 0)
    fireEvent[end](window)
    enter(0, 1)
    expect(props.onPaint).not.toHaveBeenCalled()
  })

  it('swallows the click of a drag back to its first cell, once', () => {
    const { props } = paint()
    down(0, 0)
    enter(0, 1)
    enter(0, 0)
    up()
    click(0, 0)
    expect(props.onCellClick).not.toHaveBeenCalled()
    click(0, 0)
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(0, 0)
  })

  it.each([
    ['a plain press', () => {}, [0, 0]],
    ['a click elsewhere after painting', () => enter(0, 1), [0, 1]],
  ])('lets %s click', (_, drag, to) => {
    const { props } = paint()
    down(0, 0)
    drag()
    up()
    click(...to)
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(...to)
  })

  it('forgets the last stroke at the next press, even one that starts none', () => {
    const { props } = paint()
    down(0, 0)
    enter(0, 1)
    up()
    down(0, 0, { button: 2 })
    click(0, 0)
    expect(props.onCellClick).toHaveBeenCalledExactlyOnceWith(0, 0)
  })

  it('takes its window listeners away with it', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    paint().unmount()
    for (const type of ['pointerup', 'pointercancel']) {
      const added = add.mock.calls.filter(([name]) => name === type)
      expect(added).toHaveLength(1)
      expect(remove.mock.calls.filter(([name]) => name === type)).toEqual(added)
    }
  })
})

const start = (el, data = transfer()) => {
  fireEvent.dragStart(el, { dataTransfer: data })
  return data
}
// Whether the cell takes what is dragged over it.
const over = (r, c, data = transfer()) => !fireEvent.dragOver(cell(r, c), { dataTransfer: data })
const drop = (r, c) => !fireEvent.drop(cell(r, c), { dataTransfer: transfer() })

describe('dragging a clue', () => {
  it('moves it to the cell it is dropped on', () => {
    const { props } = mount(board())
    const data = start(halves(0, 0)[0])
    expect(data.effectAllowed).toBe('move')
    expect(data.setData).toHaveBeenCalledExactlyOnceWith('text/plain', '0')
    const hover = transfer()
    expect(over(1, 4, hover)).toBe(true)
    expect(hover.dropEffect).toBe('move')
    expect(drop(1, 4)).toBe(true)
    expect(props.onMoveClue).toHaveBeenCalledExactlyOnceWith(0, 1, 4)
    expect(over(1, 4)).toBe(false)
    drop(2, 4)
    expect(props.onMoveClue).toHaveBeenCalledTimes(1)
  })

  it('forgets it when the drag ends elsewhere', () => {
    const { props } = mount(board())
    start(halves(3, 2)[1])
    fireEvent.dragEnd(halves(3, 2)[1])
    expect(over(1, 4)).toBe(false)
    drop(1, 4)
    expect(props.onMoveClue).not.toHaveBeenCalled()
  })

  it('takes nothing else dragged over a cell, but keeps the browser from opening it', () => {
    const { props } = mount(board())
    expect(over(1, 4)).toBe(false)
    expect(drop(1, 4)).toBe(true)
    expect(props.onMoveClue).not.toHaveBeenCalled()
    expect(props.onMovePicture).not.toHaveBeenCalled()
  })

  it.each([{ mode: 'cells' }, { readOnly: true }])('has no drop targets with %o', (props) => {
    mount(board(), props)
    expect(drop(1, 4)).toBe(false)
    expect(cell(1, 0).hasAttribute('draggable')).toBe(false)
  })
})

describe('dragging a picture', () => {
  it('only its own cells are draggable', () => {
    mount(board())
    expect([...document.querySelectorAll('[data-cell][draggable="true"]')].map((el) => el.dataset.cell)).toEqual([
      '1-0',
      '1-1',
      '2-0',
      '2-1',
    ])
  })

  it('lands where the cell it was held by is dropped', () => {
    const { props } = mount(board())
    const data = start(cell(2, 1))
    expect(data.effectAllowed).toBe('move')
    expect(data.setData).toHaveBeenCalledExactlyOnceWith('text/plain', 'cat.png')
    expect(over(3, 4)).toBe(true)
    drop(3, 4)
    expect(props.onMovePicture).toHaveBeenCalledExactlyOnceWith(1, { r: 2, c: 3 })
    expect(props.onMoveClue).not.toHaveBeenCalled()
    expect(over(3, 4)).toBe(false)
  })

  it('forgets it when the drag ends elsewhere', () => {
    const { props } = mount(board())
    start(cell(1, 0))
    fireEvent.dragEnd(cell(1, 0))
    expect(over(3, 4)).toBe(false)
    drop(3, 4)
    expect(props.onMovePicture).not.toHaveBeenCalled()
  })

  it('wins over a clue drag that never ended, and drops both', () => {
    const { props } = mount(board())
    start(halves(0, 0)[0])
    start(cell(1, 0))
    drop(3, 3)
    expect(props.onMovePicture).toHaveBeenCalledExactlyOnceWith(1, { r: 3, c: 3 })
    expect(over(3, 3)).toBe(false)
    expect(props.onMoveClue).not.toHaveBeenCalled()
  })
})
