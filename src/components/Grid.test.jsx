// @vitest-environment jsdom
// The solver grid exposes rows and cells, each named by position, content and clue.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import en from '../copy/en'
import he from '../copy/he'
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

const pos = (r, c) => ({ r, c })
const open = { role: 'open' }
const board = {
  rows: 4,
  cols: 4,
  cells: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => open)),
  placements: [
    {
      id: 'w',
      clueCellPos: pos(2, 0),
      path: [pos(2, 1), pos(2, 2)],
      snapshot: { clue: 'שמש', answer: 'אב', length: 2 },
    },
    {
      id: 'img',
      clueCellPos: pos(1, 0),
      path: [pos(1, 1), pos(1, 2)],
      pictureAt: pos(0, 0),
      snapshot: { clue: '', answer: 'גד', length: 2, image: 'u/a.webp' },
    },
  ],
}

const renderGrid = (props = {}) => {
  const s = en.solver
  return render(
    <Grid
      board={board}
      analysis={analyzeBoard(board)}
      active={null}
      activeCell={null}
      activePathKeys={new Set()}
      filled={{ [cellKey(2, 1)]: 'א' }}
      pencil={{}}
      checked={{}}
      pendingCells={[cellKey(2, 2)]}
      pendingText={s.cellPending}
      pendingLang="en"
      pictureText={s.picture}
      gridLabel={s.grid}
      cellLabel={s.cellLabel}
      flash={{}}
      onSelectPlacement={() => {}}
      onSelectCell={() => {}}
      keepFocus={() => {}}
      {...props}
    />
  )
}

describe('solver grid roles', () => {
  it('has a named grid with a row per board row', () => {
    renderGrid()
    expect(screen.getByRole('grid', { name: en.solver.grid })).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(4)
  })

  it('makes every row child a gridcell with its column index', () => {
    renderGrid()
    for (const row of screen.getAllByRole('row')) {
      for (const child of row.children) {
        expect(child.getAttribute('role')).toBe('gridcell')
        expect(Number(child.getAttribute('aria-colindex'))).toBeGreaterThan(0)
      }
    }
    // Row 2 has all four cells; the picture rows have two cells fewer, indexed from column 3.
    const rows = screen.getAllByRole('row')
    expect(rows[2].children).toHaveLength(4)
    expect(rows[1].children[0].getAttribute('aria-colindex')).toBe('3')
  })

  it('spans the picture over 2x2 cells', () => {
    renderGrid()
    const picture = screen.getAllByRole('row')[0].children[0]
    expect(picture.getAttribute('aria-colspan')).toBe('2')
    expect(picture.getAttribute('aria-rowspan')).toBe('2')
    expect(picture.getAttribute('aria-colindex')).toBe('1')
  })

  it('names an answer cell by position, content and clue', () => {
    renderGrid()
    expect(screen.getByRole('gridcell', { name: 'Row 3, column 2, א, clue: שמש' })).toBeTruthy()
    expect(screen.getByRole('gridcell', { name: /Row 3, column 3, empty, not saved yet, clue: שמש/ })).toBeTruthy()
  })

  it.each([
    ['en', en, 'Row 3, column 3, ב, pencil, not saved yet, clue: שמש'],
    ['he', he, 'שורה 3, עמודה 3, ב בעיפרון, טרם נשמר, הגדרה: שמש'],
  ])('reads a pencil letter as the cell content (%s)', (_, copy, name) => {
    renderGrid({
      pencil: { [cellKey(2, 2)]: 'ב' },
      cellLabel: copy.solver.cellLabel,
      pendingText: copy.solver.cellPending,
    })
    expect(screen.getByRole('gridcell', { name })).toBeTruthy()
  })

  it('reads the pen letter, not in pencil, when a cell has both', () => {
    renderGrid({ pencil: { [cellKey(2, 1)]: 'ב' } })
    expect(screen.getByRole('gridcell', { name: 'Row 3, column 2, א, clue: שמש' })).toBeTruthy()
  })

  it('marks the cursor cell selected', () => {
    renderGrid({ activeCell: pos(2, 1) })
    const cell = screen.getAllByRole('row')[2].children[1]
    expect(cell.getAttribute('aria-selected')).toBe('true')
    expect(within(screen.getAllByRole('row')[2]).getAllByRole('gridcell', { selected: true })).toHaveLength(1)
  })
})

describe('other players', () => {
  const peers = new Map([
    [
      cellKey(2, 1),
      [
        { clientId: 'a', name: 'Dana', mark: 'D', slot: 'sky' },
        { clientId: 'b', name: '7', mark: '7', slot: 'pink' },
      ],
    ],
  ])

  it('marks their cell with a letter or number each and names them in its label', () => {
    renderGrid({ peers })
    const cell = screen.getByRole('gridcell', { name: 'Row 3, column 2, א, clue: שמש, also here: Dana, 7' })
    expect([...cell.querySelectorAll('.sv-peer-mark')].map((m) => m.dataset.mark)).toEqual(['D', '7'])
    expect(cell.querySelector('.sv-peer').className).toContain('sv-peer--sky')
    expect(document.querySelectorAll('.sv-peer')).toHaveLength(1)
  })

  it('marks a revealed cell and says so in its label', () => {
    const { container } = renderGrid({ revealedCells: { [cellKey(2, 1)]: true } })
    const marks = container.querySelectorAll('.sv-reveal-mark')
    expect(marks).toHaveLength(1)
    expect(marks[0].closest('[role="gridcell"]').getAttribute('aria-label')).toContain('revealed')
    expect(screen.getAllByRole('gridcell', { name: /revealed/ })).toHaveLength(1)
  })
})
