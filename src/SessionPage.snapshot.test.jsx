// @vitest-environment jsdom
// The DOM of a ready page, held while the solver is split. Temporary: deleted when the split is done.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { mocks, renderPage, reset, select } from './sessionPageHarness'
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

// A copy of the page's content. React's generated ids depend on mount order, not on the DOM, so they are levelled.
const dom = (container) => {
  const main = container.querySelector('main').cloneNode(true)
  for (const el of main.querySelectorAll('*')) {
    for (const { name, value } of [...el.attributes]) el.setAttribute(name, value.replace(/_r_\w+_/g, 'ID'))
  }
  return main
}

it('a ready page with nothing selected', async () => {
  const { container } = await renderPage()
  expect(dom(container)).toMatchSnapshot()
})

it('a busy page: picture clue, other players, notices and a Check result', async () => {
  select('img', 1)
  Object.assign(mocks.state.session, {
    filled: { '1,1': 'ג' },
    pencil: { '2,2': 'ב' },
    revealedCells: { '1,1': true },
    notices: ['rejected'],
    revealed: true,
    warning: true,
  })
  mocks.state.cursor.typing = 'tight'
  mocks.state.players.others = [{ clientId: 'a', name: 'Noa' }]
  mocks.state.players.cursors = new Map([['a', '2,1']])
  mocks.state.players.notice = { from: 'Dana', to: 'Dana 2' }
  mocks.state.checkResult.penciled = ['2,2']
  const { container } = await renderPage()
  fireEvent.click(screen.getByRole('button', { name: en.solver.check }))
  fireEvent.click(screen.getByRole('button', { name: en.solver.cell }))
  fireEvent.click(screen.getByRole('button', { name: en.solver.enlarge }))
  expect(dom(container)).toMatchSnapshot()
})

it('a solved page with the dialog, then with the solved line', async () => {
  const page = await renderPage()
  mocks.state.session.solved = true
  page.update()
  expect(dom(page.container)).toMatchSnapshot()
  fireEvent.click(screen.getByRole('button', { name: en.solver.viewGrid }))
  expect(dom(page.container)).toMatchSnapshot()
})
