// @vitest-environment jsdom
// The solver grid's structure for screen readers: grid > row > gridcell, with each answer cell named.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { Grid } from './Grid'
import { analyzeBoard } from '../boardRender'
import en from '../copy/en'

vi.mock('../boardImages', () => ({ imageUrl: (src) => src }))

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
)

afterEach(cleanup)

const p = (r, c) => ({ r, c })
const cell = (role) => ({ role })
// 2 x 3: a clue at (0,0) with an answer along (0,1),(0,2); the second row is a block, an answer and an empty cell.
const board = {
  rows: 2,
  cols: 3,
  cells: [
    [cell('clue'), cell('answer'), cell('answer')],
    [cell('block'), cell('answer'), cell('empty')],
  ],
  placements: [
    {
      id: 'a',
      clueCellPos: p(0, 0),
      entry: 'right',
      path: [p(0, 1), p(0, 2)],
      snapshot: { clue: 'ים', answer: 'מים' },
    },
    {
      id: 'b',
      clueCellPos: p(0, 0),
      entry: 'down',
      path: [p(0, 1), p(1, 1)],
      snapshot: { clue: 'אש', answer: 'אש' },
    },
  ],
}

const renderGrid = (props = {}) =>
  render(
    <Grid
      board={board}
      analysis={analyzeBoard(board)}
      active={null}
      activeCell={null}
      activePathKeys={new Set()}
      filled={{}}
      pencil={{}}
      checked={{}}
      pendingLang="en"
      pictureText="Picture"
      labels={{ grid: en.solver.gridLabel, cell: en.solver.cellLabel }}
      flash={{}}
      onSelectPlacement={() => {}}
      onSelectCell={() => {}}
      keepFocus={() => {}}
      {...props}
    />
  )

describe('Grid roles', () => {
  it('is a named grid of rows whose children are all gridcells', () => {
    renderGrid()
    const grid = screen.getByRole('grid', { name: 'Crossword grid' })
    const rows = within(grid).getAllByRole('row')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.children).toHaveLength(3)
      for (const [i, child] of [...row.children].entries()) {
        expect(child.getAttribute('role')).toBe('gridcell')
        expect(child.getAttribute('aria-colindex')).toBe(String(i + 1))
      }
    }
  })

  it('names an answer cell by position, content and every clue through it', () => {
    renderGrid({ filled: { '0,1': 'מ' }, pencil: { '1,1': 'ש' } })
    expect(screen.getByRole('gridcell', { name: 'Row 1, column 2, מ, ים / אש' })).toBeTruthy()
    expect(screen.getByRole('gridcell', { name: 'Row 1, column 3, empty, ים' })).toBeTruthy()
    expect(screen.getByRole('gridcell', { name: 'Row 2, column 2, ש, pencil, אש' })).toBeTruthy()
  })

  it('names only the active word on a crossing, and says when it is not saved', () => {
    renderGrid({
      active: { pid: 'b', i: 0 },
      pendingCells: ['0,1'],
      filled: { '0,1': 'מ' },
    })
    expect(screen.getByRole('gridcell', { name: 'Row 1, column 2, מ, not saved yet, אש' })).toBeTruthy()
  })
})
