import { CORS, gate, muteRealtime } from './auth.js'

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
  revealed_cells: {},
  completed_at: null,
  revision: 0,
}

// Stands in for the realtime server: accepts every join, and `push(state)` broadcasts a session state as the
// database does; `flash(payload)` and `reveal()` broadcast a Check flash and a Reveal as another player's browser does. With `holdJoin`, the session channel is joined only on `join()`. `drop()` closes the socket, so
// the client reconnects and joins again; until then `push` and `join` are null. `frames` holds the client's own
// binary broadcasts (the Check flash) as text. `joins` counts the session channel's joins, and `presence(state)`
// pushes the roster as `presence_state`; `cursor(payload)` broadcasts another player's cursor. Leaves are ignored, unless `holdLeave` is set: then each is answered
// only when its entry in `leaves` is called.
export async function stubRealtime(page, { holdJoin = false, holdLeave = false } = {}) {
  const topic = `realtime:session-${SID}`
  const server = {
    push: null,
    flash: null,
    join: null,
    drop: null,
    reveal: null,
    frames: [],
    joins: 0,
    presence: null,
    cursor: null,
    leaves: [],
  }
  await page.routeWebSocket(/realtime/, (ws) => {
    server.drop = () => {
      server.push = server.flash = server.reveal = server.join = server.cursor = null
      // Any code but 1000, which the client takes as a close it need not recover from.
      ws.close({ code: 1011 })
    }
    const send = (...frame) => ws.send(JSON.stringify(frame))
    const ok = (join, ref, to) => send(join, ref, to, 'phx_reply', { status: 'ok', response: {} })
    ws.onMessage((raw) => {
      // The client's own broadcasts (the Check flash) are binary frames; nothing here answers them.
      if (typeof raw !== 'string') return void server.frames.push(raw.toString())
      const [join, ref, to, event] = JSON.parse(raw)
      if (event === 'heartbeat') return ok(null, ref, 'phoenix')
      if (event === 'phx_leave') return holdLeave ? void server.leaves.push(() => ok(join, ref, to)) : undefined
      if (event !== 'phx_join') return
      if (to === `realtime:presence:${SID}`) {
        server.presence = (state) => send(null, null, to, 'presence_state', state)
        server.cursor = (payload) => send(null, null, to, 'broadcast', { type: 'broadcast', event: 'cursor', payload })
        return ok(join, ref, to)
      }
      if (to !== topic) return ok(join, ref, to)
      server.joins += 1
      server.push = (payload) => send(null, null, topic, 'broadcast', { type: 'broadcast', event: 'state', payload })
      server.flash = (payload) => send(null, null, topic, 'broadcast', { type: 'broadcast', event: 'flash', payload })
      server.reveal = () => send(null, null, topic, 'broadcast', { type: 'broadcast', event: 'reveal', payload: {} })
      server.join = () => ok(join, ref, to)
      if (!holdJoin) server.join()
    })
  })
  return server
}

// A board too big for a phone screen: a clue in the first cell of every row, its answer filling the rest.
// The first `skipRows` rows and the rightmost `skipCols` columns are left unused.
const bigBoard = ({ rows, cols, skipRows = 0, skipCols = 0 }) => ({
  ...board,
  rows,
  cols,
  cells: Array.from({ length: rows }, () => Array(cols).fill(open)),
  placements: Array.from({ length: rows - skipRows }, (_, i) => {
    const r = i + skipRows
    const length = cols - skipCols - 1
    return {
      id: `p${r}`,
      clueCellPos: { r, c: skipCols },
      path: Array.from({ length }, (_, j) => ({ r, c: skipCols + j + 1 })),
      snapshot: { clue: `שורה ${r + 1}`, answer: 'א'.repeat(length), length },
    }
  }),
})

const preflight = (route) => route.fulfill({ status: 204, headers: CORS })
const json = (route, status, body) =>
  route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })

// One three-letter board, or a big one of the given `size`; every other Supabase call is aborted.
async function stubBoard(page, size) {
  const served = size ? bigBoard(size) : board
  await page.route('**/*.supabase.co/**', (route) => route.abort())
  await muteRealtime(page)
  await page.route('**/rest/v1/boards*', (route) =>
    route.request().method() === 'OPTIONS' ? preflight(route) : json(route, 200, served)
  )
}

// `stubBoard` with one empty session. `readSession` returns the rows `get_session` answers with, asked again on
// each call.
export async function stubSolver(page, { completedAt = null, size, readSession } = {}) {
  await stubBoard(page, size)
  await page.route('**/rest/v1/rpc/get_session', (route) =>
    route.request().method() === 'OPTIONS'
      ? preflight(route)
      : json(route, 200, readSession ? readSession() : [{ ...session, completed_at: completedAt }])
  )
  await page.route(/\/rest\/v1\/rpc\/(set|reveal)_cell$/, (route) =>
    route.request().method() === 'OPTIONS' ? preflight(route) : json(route, 200, null)
  )
}

const CELL_KEY = /^[0-9]{1,3},[0-9]{1,3}$/

function raise(bad, message) {
  if (bad) throw new Error(message)
}

const without = (map, keys) => Object.fromEntries(Object.entries(map).filter(([k]) => !keys.includes(k)))
const withLetter = (map, key, letter) => (letter ? { ...map, [key]: letter } : without(map, [key]))

function checkLetter({ p_key, p_letter }) {
  raise(!CELL_KEY.test(p_key), `invalid cell key: ${p_key}`)
  raise([...(p_letter ?? '')].length > 1, 'letter must be a single character')
}

// The solver's write RPCs as supabase/migrations/0000_base_schema.sql has them (`get_session`, `revision` and the
// broadcast are from 0017_session_rpc_broadcast.sql, `reveal_cell` and the lock from 0036_shared_reveals.sql). Each returns the columns its update sets, or null when the
// update matches no row, and throws what the function raises. Deliberately not the app's own mirror
// (src/solverState.js), so the specs can catch it being wrong.
const WRITES = {
  set_cell(row, args) {
    checkLetter(args)
    if (row.completed_at) return null
    if (args.p_key in row.revealed_cells && row.filled_cells[args.p_key] !== args.p_letter)
      throw Object.assign(new Error('cell is revealed'), { status: 409, code: 'PT409' })
    return {
      filled_cells: withLetter(row.filled_cells, args.p_key, args.p_letter),
      pencil_cells: without(row.pencil_cells, [args.p_key]),
      checked_cells: without(row.checked_cells, [args.p_key]),
    }
  },
  reveal_cell(row, args) {
    checkLetter(args)
    if (row.completed_at) return null
    return {
      filled_cells: withLetter(row.filled_cells, args.p_key, args.p_letter),
      pencil_cells: without(row.pencil_cells, [args.p_key]),
      checked_cells: without(row.checked_cells, [args.p_key]),
      revealed_cells: { ...row.revealed_cells, [args.p_key]: true },
    }
  },
  set_pencil_cell(row, args) {
    checkLetter(args)
    if (row.completed_at || args.p_key in row.filled_cells) return null
    return { pencil_cells: withLetter(row.pencil_cells, args.p_key, args.p_letter) }
  },
  set_checked_cells(row, { p_keys, p_scope }) {
    for (const k of [...p_keys, ...p_scope]) raise(!CELL_KEY.test(k), `invalid cell key: ${k}`)
    if (row.completed_at) return null
    return {
      checked_cells: { ...without(row.checked_cells, p_scope), ...Object.fromEntries(p_keys.map((k) => [k, true])) },
    }
  },
  mark_completed: (row) => (row.completed_at ? null : { completed_at: new Date().toISOString() }),
}

// `stubBoard` with a session server behind it: one row, written by the solver RPCs as the database does, read by
// `get_session` and broadcast after every applied write. `row` overrides the starting row.
// Returns:
// - `row`: the stored row now.
// - `calls`: every RPC the page sent, as `{ rpc, args }`, in order of arrival.
// - `realtime`: the `stubRealtime` server.
// - `fail(rpc, { status, code, times, applied })`: the next `times` calls get this error (status 0: a network
//   failure). With `applied` the write still lands, as when only the response is lost. Replaces the rule for
//   that RPC; `times: 0` lifts it.
// - `hold(rpc, { times })`: the next `times` calls (all by default) wait unapplied until `release(rpc)`.
// - `friend({ rpc, args })`: another player's write.
// - `drop()`: closes the realtime socket, to force a rejoin.
// - `remove()`: deletes the session row, as expiry does.
export async function stubSessionServer(page, { row: initial, size, holdJoin, holdLeave } = {}) {
  await stubBoard(page, size)
  const realtime = await stubRealtime(page, { holdJoin, holdLeave })
  let row = { ...session, ...initial }
  const calls = []
  const faults = {}
  const holds = {}

  function write(rpc, args) {
    const changes = WRITES[rpc](row, args)
    if (!changes || args.p_session_id !== row.id) return
    row = { ...row, ...changes, revision: row.revision + 1 }
    const { filled_cells, pencil_cells, checked_cells, completed_at, revision } = row
    realtime.push?.({ filled_cells, pencil_cells, checked_cells, completed_at, revision })
  }

  // What the database answers to one call, as `{ status, body }`.
  function run(rpc, args) {
    if (rpc === 'get_session') return { status: 200, body: args.p_session_id === row.id ? [row] : [] }
    try {
      write(rpc, args)
      return { status: 200, body: null }
    } catch (error) {
      return { status: error.status ?? 400, body: { code: error.code ?? 'P0001', message: error.message } }
    }
  }

  // The rule for this RPC if it still covers a call, which this one then uses up.
  function take(rules, rpc) {
    const rule = rules[rpc]
    if (!(rule?.times > 0)) return null
    rule.times -= 1
    return rule
  }

  function answer(rpc, args) {
    const fault = take(faults, rpc)
    if (!fault) return run(rpc, args)
    if (fault.applied) run(rpc, args)
    return { status: fault.status, body: { code: fault.code, message: 'stubbed failure' } }
  }

  // Registered after stubBoard's catch-all, so it takes priority over it.
  await page.route('**/rest/v1/rpc/*', async (route) => {
    const request = route.request()
    const rpc = new URL(request.url()).pathname.split('/').pop()
    if (rpc !== 'get_session' && !(rpc in WRITES)) return route.fallback()
    if (request.method() === 'OPTIONS') return preflight(route)
    const args = request.postDataJSON()
    calls.push({ rpc, args })
    await take(holds, rpc)?.gate.handler()
    const { status, body } = answer(rpc, args)
    return status === 0 ? route.abort() : json(route, status, body)
  })

  return {
    get row() {
      return row
    },
    calls,
    realtime,
    fail(rpc, { status = 500, code = 'P0001', times = 1, applied = false } = {}) {
      faults[rpc] = { status, code, times, applied }
    },
    hold(rpc, { times = Infinity } = {}) {
      // One gate per RPC until released, so `release` frees the calls held under an earlier rule too.
      holds[rpc] = { times, gate: holds[rpc]?.gate ?? gate(() => {}) }
    },
    release(rpc) {
      holds[rpc]?.gate.release()
      delete holds[rpc]
    },
    friend: ({ rpc, args }) => write(rpc, { p_session_id: row.id, ...args }),
    drop: () => realtime.drop(),
    remove() {
      row = { ...row, id: 'removed' }
    },
  }
}
