// @vitest-environment jsdom
// What the ready page shows around the grid: heading, layout classes, legend and the order of the clue bar.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { board, mocks, renderPage, reset } from './sessionPageHarness'
import en from './copy/en'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
)

beforeEach(reset)
afterEach(cleanup)

describe('the ready page', () => {
  it('shows the title and the size, and no header for a blank title', async () => {
    const page = await renderPage()
    expect(screen.getByRole('heading', { name: board.title })).toBeTruthy()
    expect(page.container.querySelector('.sv-rule').textContent).toBe('4×4')
    mocks.state.session.board = { ...board, title: '  ' }
    page.update()
    expect(page.container.querySelector('.sv-header')).toBeNull()
  })

  it.each([
    [false, 'sv-page'],
    ['roomy', 'sv-page sv-page--typing'],
    ['tight', 'sv-page sv-page--typing sv-page--tight'],
  ])('lays out for typing %s', async (typing, classes) => {
    mocks.state.cursor.typing = typing
    const { container } = await renderPage()
    expect(container.querySelector('.sv-page').className).toBe(classes)
  })

  it('shows the legend once a cell was revealed', async () => {
    const page = await renderPage()
    const legend = () => page.container.querySelector('.sv-legend')
    expect(legend().classList.contains('sv-legend--none')).toBe(true)
    mocks.state.session.revealedCells = { '2,1': true }
    page.update()
    expect(legend().classList.contains('sv-legend--none')).toBe(false)
    expect(legend().textContent).toBe(en.solver.revealedLegend)
  })

  it('keeps the order of the clue bar', async () => {
    const { container } = await renderPage()
    const names = [...container.querySelector('.sv-cluebar').children].map((el) => el.classList[0])
    expect(names.slice(0, 3)).toEqual(['sv-btn', 'sv-cluebar-text', 'sv-btn'])
    expect(names.indexOf('sv-fill')).toBeGreaterThan(2)
  })
})
