// @vitest-environment jsdom
// EditorGrid: what every kind of cell is, looks like and says. Written before the grid was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import {
  a,
  cell,
  classes,
  grid,
  halves,
  mount,
  resize,
  seen,
  spoken,
  stubBrowser,
  teardown,
} from './EditorGrid.harness'
import { board, clue, makeDraft, path, text } from './EditorGrid.fixtures'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => `/img/${name}` }))

const arrows = (r, c) => cell(r, c).querySelectorAll('svg').length
const kind = (r, c) => classes(cell(r, c)).filter((name) => name !== 'au-cell')

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('the grid', () => {
  it('is a labelled grid of rows of cells, described by the keyboard note', () => {
    mount(board(), { zoom: 'large' })
    expect(grid().getAttribute('aria-label')).toBe(a.label)
    expect(grid().getAttribute('aria-keyshortcuts')).toBe('F2')
    expect(grid().getAttribute('aria-readonly')).toBe('false')
    expect(document.getElementById(grid().getAttribute('aria-describedby')).textContent).toBe(a.note)
    const rows = screen.getAllByRole('row')
    expect(rows.map((row) => row.children.length)).toEqual([5, 5, 5, 5, 5])
    expect([...rows[1].children].map((el) => el.dataset.cell)).toEqual(['1-0', '1-1', '1-2', '1-3', '1-4'])
    expect(screen.getAllByRole('gridcell')).toHaveLength(25)
    const frame = document.querySelector('.au-gridframe')
    expect(frame.getAttribute('data-zoom')).toBe('large')
    expect(frame.style.getPropertyValue('--cols')).toBe('5')
    expect(frame.style.getPropertyValue('--rows')).toBe('5')
    expect(document.querySelector('.au-gridscroll').dir).toBe('rtl')
  })

  it('says when it is read-only', () => {
    mount(board(), { readOnly: true })
    expect(grid().getAttribute('aria-readonly')).toBe('true')
  })
})

describe('plain cells', () => {
  it('names a block and an empty cell', () => {
    mount(board())
    expect(kind(0, 4)).toEqual(['au-cell--block'])
    expect(spoken(cell(0, 4))).toBe(a.block)
    expect(kind(1, 4)).toEqual([])
    expect(spoken(cell(1, 4))).toBe(a.empty)
    expect(seen(cell(1, 4))).toBe('')
  })

  it('shows the regular letter of an answer, and says when there is none', () => {
    mount(board())
    for (const [r, c, letter] of [
      [0, 1, 'ש'],
      [0, 2, 'מ'], // ם
      [2, 3, 'x'],
    ]) {
      expect(kind(r, c)).toEqual(['au-cell--answer'])
      expect(spoken(cell(r, c))).toBe(`${a.letter} ${letter}`)
      expect(seen(cell(r, c))).toBe(letter)
    }
    for (const [r, c] of [
      [0, 3],
      [4, 2],
    ]) {
      expect(spoken(cell(r, c))).toBe(`${a.noLetter} `)
      expect(seen(cell(r, c))).toBe('')
    }
  })

  it('numbers the selected path', () => {
    const draft = board()
    draft.placements[0].path = path([0, 1], [0, 2])
    draft.placements[0].snapshot = text('שאלה', 'ש')
    mount(draft, { sel: 0 })
    expect(kind(0, 1)).toEqual(['au-cell--answer', 'au-cell--path'])
    expect(spoken(cell(0, 1))).toBe(`${a.letter} ש, ${a.pathStep(1)}`)
    expect(seen(cell(0, 1))).toBe('ש1')
    expect(seen(cell(0, 2))).toBe('2')
    expect(cell(0, 1).querySelector('.au-order').textContent).toBe('1')
    expect(kind(4, 2)).toEqual(['au-cell--answer'])
  })

  it('numbers a selected path cell that has no answer drawn', () => {
    mount(board(), { sel: 0, broken: true })
    expect(kind(0, 1)).toEqual(['au-cell--path'])
    expect(spoken(cell(0, 1))).toBe(`${a.empty}, ${a.pathStep(1)}`)
  })

  it('marks where the path may go next, off the path, while clues are edited', () => {
    const nextKeys = new Set(['0,1', '1,4', '4,2'])
    const { update } = mount(board(), { sel: 0, nextKeys })
    expect(kind(1, 4)).toEqual(['au-cell--next'])
    expect(kind(4, 2)).toEqual(['au-cell--answer', 'au-cell--next'])
    expect(kind(0, 1)).toEqual(['au-cell--answer', 'au-cell--path'])
    for (const over of [{ mode: 'cells' }, { mode: 'clues', readOnly: true }]) {
      update(over)
      expect(document.querySelector('.au-cell--next')).toBeNull()
    }
  })

  it('draws no answers on a board that cannot be analysed, but keeps blocks, clues and pictures', () => {
    mount(board(), { broken: true })
    expect(spoken(cell(0, 1))).toBe(a.empty)
    expect(kind(0, 4)).toEqual(['au-cell--block'])
    expect(kind(0, 0)).toEqual(['au-cell--clue'])
    expect(kind(1, 0)).toContain('au-cell--picture')
    expect(document.querySelector('svg')).toBeNull()
  })
})

describe('clue cells', () => {
  it('holds a clue as a toggle button with its arrow', () => {
    mount(board())
    const [half] = halves(0, 0)
    expect(kind(0, 0)).toEqual(['au-cell--clue'])
    expect(half.getAttribute('role')).toBe('button')
    expect(half.getAttribute('aria-pressed')).toBe('false')
    expect(half.getAttribute('draggable')).toBe('true')
    expect(half.hasAttribute('tabindex')).toBe(false)
    expect(classes(half)).toEqual(['au-clue'])
    expect(spoken(half)).toBe(`${a.clueOf(1, 1)} שאלה`)
    expect(half.querySelector('.au-clue__text').textContent).toBe('שאלה')
    expect(arrows(0, 0)).toBe(1)
  })

  it('marks the selected clue, and is not draggable when cells are edited or read-only', () => {
    const { update } = mount(board(), { sel: 0 })
    expect(classes(halves(0, 0)[0])).toEqual(['au-clue', 'au-clue--active'])
    expect(halves(0, 0)[0].getAttribute('aria-pressed')).toBe('true')
    for (const over of [{ mode: 'cells' }, { mode: 'clues', readOnly: true }]) {
      update(over)
      expect(halves(0, 0)[0].getAttribute('draggable')).toBe('false')
    }
  })

  it('shows a clue with no path as pending', () => {
    mount(board())
    const [half] = halves(4, 0)
    expect(classes(half)).toEqual(['au-clue', 'au-clue--empty', 'au-clue--pending'])
    expect(spoken(half)).toBe(`${a.clueOf(1, 1)} ${a.noText} ${a.needsPath}`)
    expect(seen(half)).toBe(`${a.cluePlaceholder}${a.pathMissing}`)
    expect(arrows(4, 0)).toBe(0)
  })

  it('says when a path does not fit the rules', () => {
    mount(makeDraft([clue(0, 0, { path: path([0, 1], [0, 2], [1, 2]), snapshot: text('ש', '') })]))
    const [half] = halves(0, 0)
    expect(classes(half)).toEqual(['au-clue', 'au-clue--pending'])
    expect(spoken(half)).toBe(`${a.clueOf(1, 1)} ש ${a.badShape}`)
    expect(seen(half)).toBe(`ש${a.badShape}`)
  })

  it('counts the bank clues that fit an empty slot, in words once the cells are wide', () => {
    mount(board(), {
      counts: new Map([
        [3, 2],
        [4, 1],
      ]),
    })
    const empty = () => halves(3, 2).find((half) => half.classList.contains('au-clue--empty'))
    expect(spoken(empty())).toBe(`${a.clueOf(1, 2)} ${a.noText}, ${a.options(2)}`)
    expect(seen(empty())).toBe('2')
    resize(55 * 5)
    expect(seen(empty())).toBe('2')
    expect(screen.getByText(a.countLegend)).toBeTruthy()
    resize(56 * 5)
    expect(spoken(empty())).toBe(`${a.clueOf(1, 2)} ${a.noText}, ${a.options(2)}`)
    expect(seen(empty())).toBe(a.options(2))
    expect(screen.queryByText(a.countLegend)).toBeNull()
  })

  it('has no count legend without counts', () => {
    const { update } = mount(board())
    expect(screen.queryByText(a.countLegend)).toBeNull()
    update({ counts: new Map() })
    expect(screen.queryByText(a.countLegend)).toBeNull()
  })

  it('splits a cell between two clues, ordered and numbered by their arrows', () => {
    mount(board())
    expect(kind(3, 2)).toEqual(['au-cell--clue', 'au-cell--split'])
    // The sideways arrow goes above the downward one.
    expect(halves(3, 2).map(spoken)).toEqual([`${a.clueOf(1, 2)} ${a.noText}`, `${a.clueOf(2, 2)} למטה`])
    expect(arrows(3, 2)).toBe(2)
  })

  it('puts two clues side by side when both arrows leave by the same edge', () => {
    mount(
      makeDraft([
        clue(1, 1, { path: path([2, 1], [2, 2]), snapshot: text('ראשונה', '') }),
        clue(1, 1, { path: path([2, 1], [2, 0]), snapshot: text('שנייה', '') }),
      ])
    )
    expect(kind(1, 1)).toEqual(['au-cell--clue', 'au-cell--side', 'au-cell--split'])
    expect(halves(1, 1).map((half) => seen(half))).toEqual(['שנייה', 'ראשונה'])
  })

  it('keeps the drafted order while one of the two has no path', () => {
    mount(
      makeDraft([
        clue(1, 1, { path: path([2, 1]), snapshot: text('ראשונה', '') }),
        clue(1, 1, { snapshot: text('שנייה', '') }),
      ])
    )
    expect(kind(1, 1)).toEqual(['au-cell--clue', 'au-cell--split'])
    expect(halves(1, 1).map((half) => half.querySelector('.au-clue__text').textContent)).toEqual(['ראשונה', 'שנייה'])
    expect(arrows(1, 1)).toBe(1)
  })
})

describe('the "+ clue" slot', () => {
  const slot = () => document.querySelector('.au-slot')

  it('sits under the selected clue of a cell with room, once cells are big enough', () => {
    const { props } = mount(board(), { sel: 0 })
    expect(slot()).toBeNull()
    resize(39 * 5)
    expect(slot()).toBeNull()
    resize(40 * 5)
    expect(slot().parentElement).toBe(cell(0, 0))
    expect(slot().tabIndex).toBe(-1)
    expect(spoken(slot())).toBe(a.slotLabel)
    expect(seen(slot())).toBe(a.slot)
    expect(kind(0, 0)).toEqual(['au-cell--clue', 'au-cell--split'])
    fireEvent.click(slot())
    expect(props.onAddSecondClue).toHaveBeenCalledExactlyOnceWith({ r: 0, c: 0 })
    expect(props.onCellClick).not.toHaveBeenCalled()
  })

  it.each([
    ['nothing selected', { sel: null }],
    ['a full cell', { sel: 2 }],
    ['cells edited', { sel: 0, mode: 'cells' }],
    ['a read-only board', { sel: 0, readOnly: true }],
  ])('is not there with %s', (_, over) => {
    mount(board(), over)
    resize(500)
    expect(slot()).toBeNull()
  })

  it('is not there on touch', () => {
    stubBrowser({ touch: true })
    mount(board(), { sel: 0 })
    resize(500)
    expect(slot()).toBeNull()
  })
})

describe('picture cells', () => {
  const quarters = [
    [1, 0, 'top', 'right', '100% 0%'],
    [1, 1, 'top', 'left', '0% 0%'],
    [2, 0, 'bottom', 'right', '100% 100%'],
    [2, 1, 'bottom', 'left', '0% 100%'],
  ]

  it.each(quarters)('shows its quarter at %i,%i', (r, c, row, side, position) => {
    mount(board())
    expect(kind(r, c)).toEqual(['au-cell--picture', `au-cell--picture-${row}`, `au-cell--picture-${side}`].sort())
    const { style } = cell(r, c)
    expect(style.backgroundImage).toBe('url("/img/cat.png")')
    expect(style.backgroundSize).toBe('200% 200%')
    expect(style.backgroundPosition).toBe(position)
    expect(spoken(cell(r, c))).toBe(a.picture)
    expect(seen(cell(r, c))).toBe('')
  })

  it('draws its answer’s arrow in the clue’s cell only', () => {
    mount(board())
    expect(quarters.map(([r, c]) => arrows(r, c))).toEqual([0, 0, 0, 1])
  })

  it('marks all of the selected picture', () => {
    mount(board(), { sel: 1 })
    expect(document.querySelectorAll('.au-cell--picture-active')).toHaveLength(4)
  })

  it('says a file is missing, with one mark', () => {
    mount(board(), { missingPictures: new Set(['cat.png']) })
    for (const [r, c] of quarters) {
      expect(kind(r, c)).toContain('au-cell--picture-missing')
      expect(spoken(cell(r, c))).toBe(`${a.picture}, ${a.pictureMissing}`)
    }
    expect(quarters.map(([r, c]) => seen(cell(r, c)))).toEqual(['!', '', '', ''])
  })

  it('says its clue still needs a path, in the clue’s cell', () => {
    const draft = board()
    draft.placements[1].path = []
    mount(draft)
    expect(spoken(cell(2, 1))).toBe(`${a.picture} ${a.needsPath}`)
    expect(spoken(cell(1, 0))).toBe(a.picture)
    expect(halves(2, 1)).toEqual([])
  })
})
