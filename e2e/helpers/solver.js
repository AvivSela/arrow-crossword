import { CORS } from './auth.js'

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
export const session = {
  id: SID,
  board_id: 'b1',
  filled_cells: {},
  pencil_cells: {},
  checked_cells: {},
  completed_at: null,
  revision: 0,
}

// Stands in for the realtime server: accepts every join, and `push(state)` broadcasts a session state as the
// database does. With `holdJoin`, the session channel is joined only on `join()`.
export async function stubRealtime(page, { holdJoin = false } = {}) {
  const topic = `realtime:session-${SID}`
  const server = { push: null, join: null }
  await page.routeWebSocket(/realtime/, (ws) => {
    const send = (...frame) => ws.send(JSON.stringify(frame))
    const ok = (join, ref, to) => send(join, ref, to, 'phx_reply', { status: 'ok', response: {} })
    ws.onMessage((raw) => {
      const [join, ref, to, event] = JSON.parse(raw)
      if (event === 'heartbeat') return ok(null, ref, 'phoenix')
      if (event !== 'phx_join') return
      if (to !== topic) return ok(join, ref, to)
      server.push = (payload) => send(null, null, topic, 'broadcast', { type: 'broadcast', event: 'state', payload })
      server.join = () => ok(join, ref, to)
      if (!holdJoin) server.join()
    })
  })
  return server
}

// A board too big for a phone screen: a clue in the first cell of every row, its answer filling the rest.
const bigBoard = ({ rows, cols }) => ({
  ...board,
  rows,
  cols,
  cells: Array.from({ length: rows }, () => Array(cols).fill(open)),
  placements: Array.from({ length: rows }, (_, r) => ({
    id: `p${r}`,
    clueCellPos: { r, c: 0 },
    path: Array.from({ length: cols - 1 }, (_, i) => ({ r, c: i + 1 })),
    snapshot: { clue: `שורה ${r + 1}`, answer: 'א'.repeat(cols - 1), length: cols - 1 },
  })),
})

// One three-letter board and one empty session; every other Supabase call is aborted. `readSession` returns the
// rows `get_session` answers with, asked again on each call.
export async function stubSolver(page, { setCellStatus = 200, completedAt = null, size, readSession } = {}) {
  const served = size ? bigBoard(size) : board
  await page.route('**/*.supabase.co/**', (route) => route.abort())
  const json = (route, status, body) =>
    route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  await page.route('**/rest/v1/boards*', (route) =>
    route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : json(route, 200, served)
  )
  await page.route('**/rest/v1/rpc/get_session', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : json(route, 200, readSession ? readSession() : [{ ...session, completed_at: completedAt }])
  )
  await page.route('**/rest/v1/rpc/set_cell', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : json(route, setCellStatus, setCellStatus === 200 ? null : { code: 'P0001', message: 'boom' })
  )
}
