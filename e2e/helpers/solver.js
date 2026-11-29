const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}
// The first cell holds the clue.
const open = { role: 'open' }
export const SID = '11111111-1111-4111-8111-111111111111'

const board = {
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
      path: [
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'כוכב יום', answer: 'שמש', length: 3 },
    },
  ],
}
const session = { id: SID, board_id: 'b1', filled_cells: {}, pencil_cells: {}, checked_cells: {}, completed_at: null }

// One three-letter board and one empty session; every other Supabase call is aborted.
export async function stubSolver(page, { setCellStatus = 200, completedAt = null } = {}) {
  await page.route('**/*.supabase.co/**', (route) => route.abort())
  const json = (route, status, body) =>
    route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  await page.route('**/rest/v1/boards*', (route) =>
    route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : json(route, 200, board)
  )
  await page.route('**/rest/v1/solver_sessions*', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : json(route, 200, { ...session, completed_at: completedAt })
  )
  await page.route('**/rest/v1/rpc/set_cell', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : json(route, setCellStatus, setCellStatus === 200 ? null : { code: 'P0001', message: 'boom' })
  )
}
