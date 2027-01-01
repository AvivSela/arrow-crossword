// @vitest-environment jsdom
// The solver grid's input: clue keys, pointer shortcuts and the colour of another player's letter.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import en from '../copy/en'
import { analyzeBoard, cellKey } from '../boardRender'
import { Grid } from './Grid'

vi.mock('../boardImages', () => ({ imageUrl: (src) => `/img/${src}` }))

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
)

afterEach(cleanup)

const at = (r, c) => ({ r, c })
const placement = {
  id: 'w',
  clueCellPos: at(0, 0),
  path: [at(0, 1), at(0, 2), at(0, 3)],
  snapshot: { clue: 'שמש', answer: 'אבג' },
}
const board = {
  rows: 1,
  cols: 4,
  cells: [Array.from({ length: 4 }, () => ({ role: 'open' }))],
  placements: [placement],
}

const renderGrid = (props = {}) => {
  const s = en.solver
  const handlers = { onSelectPlacement: vi.fn(), onSelectCell: vi.fn(), keepFocus: vi.fn() }
  const view = render(
    <Grid
      board={board}
      analysis={analyzeBoard(board)}
      active={null}
      activeCell={null}
      activePathKeys={new Set()}
      filled={{}}
      pencil={{}}
      checked={{}}
      flash={{}}
      gridLabel={s.grid}
      cellLabel={s.cellLabel}
      {...handlers}
      {...props}
    />
  )
  return { ...view, ...handlers }
}

const clueButton = () => screen.getByRole('button', { name: 'שמש' })

describe('a clue button', () => {
  it('is in the tab order', () => {
    renderGrid()
    expect(clueButton().getAttribute('tabindex')).toBe('0')
  })

  it.each([
    ['Enter', 'Enter'],
    ['Space', ' '],
  ])('selects its answer on %s, without the default action', (_, key) => {
    const { onSelectPlacement } = renderGrid()
    expect(fireEvent.keyDown(clueButton(), { key })).toBe(false) // false: preventDefault was called
    expect(onSelectPlacement.mock.calls).toEqual([[placement]])
  })

  it.each(['a', 'Tab', 'Escape', 'ArrowLeft'])('leaves %s alone', (key) => {
    const { onSelectPlacement } = renderGrid()
    expect(fireEvent.keyDown(clueButton(), { key })).toBe(true)
    expect(onSelectPlacement).not.toHaveBeenCalled()
  })

  it('selects its answer on a click, keeping focus on mouse down', () => {
    const { onSelectPlacement, keepFocus } = renderGrid()
    fireEvent.mouseDown(clueButton())
    expect(keepFocus).toHaveBeenCalledTimes(1)
    fireEvent.click(clueButton())
    expect(onSelectPlacement.mock.calls).toEqual([[placement]])
  })
})

describe('an answer cell', () => {
  it('selects itself by row and column on a click, keeping focus on mouse down', () => {
    const { container, onSelectCell, keepFocus } = renderGrid()
    const cell = container.querySelector('#sv-cell-0-2')
    fireEvent.mouseDown(cell)
    expect(keepFocus).toHaveBeenCalledTimes(1)
    fireEvent.click(cell)
    expect(onSelectCell.mock.calls).toEqual([[0, 2]])
  })
})

describe('letterSlots', () => {
  const filled = { [cellKey(0, 1)]: 'א', [cellKey(0, 2)]: 'ב' }

  it("colours a letter in its player's slot and leaves the others plain", () => {
    const { container } = renderGrid({ filled, letterSlots: { [cellKey(0, 2)]: 'sky' } })
    expect([...container.querySelectorAll('.sv-letter')].map((el) => [el.textContent, el.className])).toEqual([
      ['א', 'sv-letter'],
      ['ב', 'sv-letter sv-letter--theirs sv-peer--sky'],
    ])
  })

  it('does not colour an empty square or a pencil letter', () => {
    const { container } = renderGrid({
      pencil: { [cellKey(0, 1)]: 'א' },
      letterSlots: { [cellKey(0, 1)]: 'sky', [cellKey(0, 2)]: 'pink' },
    })
    expect(container.querySelector('.sv-pencil').className).toBe('sv-pencil')
    expect(container.querySelector('.sv-letter, .sv-letter--theirs, [class*="sv-peer"]')).toBeNull()
  })
})
