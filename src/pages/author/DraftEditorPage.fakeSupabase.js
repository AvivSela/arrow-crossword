// The Supabase client the DraftEditorPage.*.test.jsx files mock in, and what it answers with. Apart from the harness,
// which imports the page: the mock's factory would otherwise wait on a module that is still loading.

export const USER = { id: 'u1' }
export const STAMP = '2026-01-01T00:00:00Z'
export const stamp = (n) => `2026-01-01T00:00:0${n}Z`

const clue = { id: 'c9', clue: 'כוכב יום', answer: 'שמש', length: 3, archived_at: null }
const cells = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({ role: 'open' })))

// Module state in the page is kept per board id, so every test gets its own board.
let boards = 0
export const makeRow = (over = {}) => ({
  id: `b${++boards}`,
  owner_id: USER.id,
  title: 'לוח',
  description: '',
  status: 'draft',
  listed: false,
  rows: 4,
  cols: 4,
  cells,
  placements: [{ clueCellPos: { r: 0, c: 0 }, path: [1, 2, 3].map((c) => ({ r: 0, c })), clueId: 'c9' }],
  updated_at: STAMP,
  ...over,
})

// `server` is what the next requests are answered with; tests replace the reply functions. A reply may be a promise.
export const server = {}
export function resetServer(row) {
  let saves = 0
  Object.assign(server, {
    row,
    bank: [clue],
    loads: 0,
    patches: [],
    rpcs: [],
    removedReads: [],
    removed: () => ({ data: [], error: null }),
    patch: () => ({ data: [{ updated_at: stamp(++saves) }], error: null, status: 200 }),
    reread: () => ({ data: server.row, error: null }),
    rpc: () => ({ data: null, error: null }),
  })
}

function answer({ table, patch, columns, filters, end, from }) {
  if (table === 'clue_bank') return { data: from ? [] : server.bank, error: null }
  if (table === 'removed_clues') {
    server.removedReads.push(filters.id)
    return server.removed()
  }
  if (patch) {
    server.patches.push({ patch, filters })
    return server.patch()
  }
  if (end === 'maybeSingle') return server.reread(columns)
  if (end === 'single') {
    server.loads++
    return { data: server.row, error: null }
  }
  return { data: [], error: null } // the author's other boards
}

function query(table) {
  const q = { table, filters: {} }
  const chain = {
    select: (columns) => ((q.columns = columns), chain),
    update: (patch) => ((q.patch = patch), chain),
    eq: (column, value) => ((q.filters[column] = value), chain),
    neq: () => chain,
    in: (column, values) => ((q.filters[column] = values), chain),
    order: () => chain,
    range: (from) => ((q.from = from), chain),
    single: () => ((q.end = 'single'), chain),
    maybeSingle: () => ((q.end = 'maybeSingle'), chain),
    then: (ok, fail) =>
      Promise.resolve()
        .then(() => answer(q))
        .then(ok, fail),
  }
  return chain
}

export const fakeSupabase = {
  from: query,
  rpc: async (name, args) => {
    server.rpcs.push({ name, args, patchesBefore: server.patches.length })
    return server.rpc()
  },
}
