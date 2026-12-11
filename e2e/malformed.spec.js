// A board or session row the app cannot draw must show an error message, never a blank page.
import { test, expect } from '@playwright/test'
import { CORS } from './helpers/auth.js'
import { SID, session, stubSolver } from './helpers/solver.js'

const URL = `/b/b1/s/${SID}`
const open = { role: 'open' }
// The path starts two squares from its clue.
const brokenBoard = {
  id: 'b1',
  title: 'לוח',
  status: 'published',
  rows: 1,
  cols: 4,
  cells: [[open, open, open, open]],
  placements: [
    {
      id: 'p1',
      clueCellPos: { r: 0, c: 0 },
      path: [{ r: 0, c: 2 }],
      snapshot: { clue: 'כוכב יום', answer: 'ש', length: 1 },
    },
  ],
}
const PAGE_FAILED = 'לא הצלחנו לטעון את הדף.'

const serveBoard = (page, board) =>
  page.route('**/rest/v1/boards*', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(board) })
  )

for (const [name, board] of [
  ['a path that does not start next to its clue', brokenBoard],
  ['no placements', { ...brokenBoard, placements: null }],
]) {
  test(`a board with ${name} shows the error page`, async ({ page }) => {
    await stubSolver(page)
    await serveBoard(page, board)
    await page.goto(URL)
    await expect(page.getByText(PAGE_FAILED)).toBeVisible()
  })
}

test('a session with a letter that is not text shows the error page', async ({ page }) => {
  await stubSolver(page, { readSession: () => [{ ...session, filled_cells: { '0,1': { a: 1 } } }] })
  await page.goto(URL)
  await expect(page.getByText(PAGE_FAILED)).toBeVisible()
})

test('a session without its cell maps shows the error page', async ({ page }) => {
  await stubSolver(page, {
    readSession: () => [{ ...session, filled_cells: null, pencil_cells: null, checked_cells: null }],
  })
  await page.goto(URL)
  await expect(page.getByText(PAGE_FAILED)).toBeVisible()
})
