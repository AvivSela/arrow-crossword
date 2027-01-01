// @vitest-environment jsdom
// The hook over the real session writer; only Supabase is faked, by a server that keeps one session row.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { realtime } from './realtimeHarness'
import { applyWrite } from './solverState'
import { supabase } from './supabaseClient'
import { useSessionState } from './useSessionState'

vi.mock('./supabaseClient', () => ({ supabase: {} }))

// שמש across from (0,1) and מגל down from (0,2): they cross on the מ.
const board = {
  id: 'b1',
  title: 'Board',
  rows: 3,
  cols: 4,
  status: 'published',
  placements: [
    {
      id: 'across',
      clueCellPos: { r: 0, c: 0 },
      path: [
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'רמז', answer: 'שמש' },
    },
    {
      id: 'down',
      clueCellPos: { r: 1, c: 1 },
      path: [
        { r: 0, c: 2 },
        { r: 1, c: 2 },
        { r: 2, c: 2 },
      ],
      snapshot: { clue: 'רמז', answer: 'מגל' },
    },
  ],
}
const SOLUTION = { '0,1': 'ש', '0,2': 'מ', '0,3': 'ש', '1,2': 'ג', '2,2': 'ל' }
const CELLS = Object.keys(SOLUTION)

const OK = { data: null, error: null, status: 204 }
const DOWN = { data: null, error: { code: '', message: 'offline' }, status: 0 }
const REFUSED = { data: null, error: { code: 'P0001', message: 'no' }, status: 400 }

const row = (over = {}) => ({
  board_id: 'b1',
  filled_cells: {},
  pencil_cells: {},
  checked_cells: {},
  revealed_cells: {},
  completed_at: null,
  revision: 1,
  ...over,
})

function fakeServer() {
  const server = {
    ...realtime(),
    board: { data: board, error: null },
    row: row(),
    // Replaces the answer to `get_session` while set.
    readReply: null,
    // rpc name -> the reply to every call of it; nothing is applied.
    failing: {},
    reads: 0,
    writes: [],
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: () =>
          server.board instanceof Error ? Promise.reject(server.board) : Promise.resolve(server.board),
      }
      return query
    },
    rpc: (rpc, { p_session_id: _, ...args }) => {
      const run = () => {
        if (rpc === 'get_session') {
          server.reads += 1
          return Promise.resolve(server.readReply ?? { data: server.row, error: null, status: 200 })
        }
        server.writes.push([rpc, args])
        if (server.failing[rpc]) return Promise.resolve(server.failing[rpc])
        server.row = { ...applyWrite(server.row, { rpc, args }, 'now'), revision: server.row.revision + 1 }
        return Promise.resolve(OK)
      }
      const call = {
        abortSignal: () => call,
        maybeSingle: run,
        then: (resolve, reject) => run().then(resolve, reject),
      }
      return call
    },
    // Another player's change, announced as the database does.
    friend(over) {
      server.row = { ...server.row, ...over, revision: server.row.revision + 1 }
      server.latest().broadcast('state')
    },
  }
  return server
}

let server
let sessions = 0

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  server = fakeServer()
  Object.assign(supabase, server)
  // The writer calls these through `supabase`, the tests change the fields on `server`.
  supabase.from = server.from
  supabase.rpc = server.rpc
})
afterEach(async () => {
  cleanup()
  await vi.runOnlyPendingTimersAsync()
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

// Writers are kept per session id, so every test gets its own.
async function mount() {
  const id = `session-${++sessions}`
  const hook = renderHook(() => useSessionState('b1', id))
  await wait()
  return { ...hook, id, state: () => hook.result.current }
}

const run = async (fn) => {
  let value
  await act(async () => {
    value = fn()
    await vi.advanceTimersByTimeAsync(0)
  })
  return value
}

const sent = (event) => server.latest().send.mock.calls.filter(([m]) => m.event === event)

describe('useSessionState loading', () => {
  it('loads the board and the row', async () => {
    server.row = row({ filled_cells: { '0,1': 'ש' }, pencil_cells: { '0,3': 'א' } })
    const id = 'first-render'
    const { result } = renderHook(() => useSessionState('b1', id))
    expect(result.current.status).toBe('loading')
    expect(result.current.analysis).toBeNull()
    await wait()
    expect(result.current).toMatchObject({
      status: 'ready',
      title: 'Board',
      filled: { '0,1': 'ש' },
      pencil: { '0,3': 'א' },
      solved: false,
      openedFinished: false,
      usedReveal: false,
    })
    expect(result.current.byId.get('down').snapshot.answer).toBe('מגל')
    expect(server.latest().name).toBe(`session-${id}`)
  })

  it.each([
    ['no-board', () => (server.board = { data: null, error: null })],
    ['no-session', () => (server.readReply = { data: null, error: null, status: 200 })],
    ['no-session', () => (server.row = row({ board_id: 'other' }))],
    ['error', () => (server.board = { data: null, error: { message: 'no' } })],
    ['error', () => (server.readReply = DOWN)],
    ['error', () => (server.board = new Error('offline'))],
  ])('reports %s', async (status, arrange) => {
    arrange()
    const { state } = await mount()
    expect(state().status).toBe(status)
    expect(state().board).toBeNull()
  })

  it('keeps the title of a missing game', async () => {
    server.row = row({ board_id: 'other' })
    const { state } = await mount()
    expect(state().title).toBe('Board')
  })

  it('reads again on retry', async () => {
    server.readReply = DOWN
    const { state } = await mount()
    server.readReply = null
    act(() => state().retry())
    expect(state().status).toBe('loading')
    await wait()
    expect(state().status).toBe('ready')
  })

  it.each([
    ['success', () => {}],
    ['failure', () => (server.board = new Error('offline'))],
  ])('ignores a %s that arrives after unmount', async (_, arrange) => {
    arrange()
    const { result, unmount } = renderHook(() => useSessionState('b1', `session-${++sessions}`))
    unmount()
    await wait()
    expect(result.current.status).toBe('loading')
  })

  it('finds a row that expired under the open page gone', async () => {
    const { state } = await mount()
    server.readReply = { data: null, error: null, status: 200 }
    await run(() => server.latest().broadcast('state'))
    expect(state().status).toBe('no-session')
  })

  it('does not celebrate a game finished before the visit', async () => {
    server.row = row({ filled_cells: SOLUTION, completed_at: 'then' })
    const { state } = await mount()
    expect(state()).toMatchObject({ solved: true, openedFinished: true })
  })
})

describe('useSessionState writing', () => {
  it('saves a letter, a pencil letter, and a shared local one', async () => {
    const { state } = await mount()
    await run(() => state().writeCell('0,1', 'ש'))
    await run(() => state().writeCell('0,3', 'א', true))
    await run(() => state().writeCell('1,2', 'ג', false, true))
    expect(state().filled).toEqual({ '0,1': 'ש', '1,2': 'ג' })
    expect(server.row.filled_cells).toEqual({ '0,1': 'ש' })
    expect(server.row.pencil_cells).toEqual({ '0,3': 'א' })
    await run(() => state().shareLetters())
    expect(server.row.filled_cells).toEqual({ '0,1': 'ש', '1,2': 'ג' })
  })

  it('is solved once the server holds every letter, then takes no more writes', async () => {
    const { state } = await mount()
    server.failing.set_cell = DOWN
    for (const key of CELLS) await run(() => state().writeCell(key, SOLUTION[key]))
    expect(state().solved).toBe(false)
    expect(state().pendingCells).toEqual(CELLS)
    expect(state().warning).toBe(true)
    server.failing = {}
    // The channel rejoining retries at once.
    await run(() => server.latest().status('SUBSCRIBED'))
    await wait(1000)
    expect(state()).toMatchObject({ solved: true, openedFinished: false, pendingCells: [] })
    const writes = server.writes.length
    await run(() => state().writeCell('0,1', 'א'))
    await run(() => state().revealKeys(['0,1']))
    expect(server.writes).toHaveLength(writes)
  })

  it('refuses to write over a revealed cell', async () => {
    server.row = row({ filled_cells: { '0,1': 'ש' }, revealed_cells: { '0,1': true } })
    const { state } = await mount()
    await run(() => state().writeCell('0,1', 'א'))
    expect(server.writes).toEqual([])
    expect(state()).toMatchObject({ usedReveal: true, revealedCells: { '0,1': true } })
  })

  it('reports a rejected letter until dismissed', async () => {
    const { state } = await mount()
    server.failing.set_cell = REFUSED
    await run(() => state().writeCell('0,1', 'ש'))
    expect(state().notices).toEqual(['rejected'])
    await run(() => state().dismissNotice('rejected'))
    expect(state().notices).toEqual([])
  })
})

describe('useSessionState check', () => {
  it('judges pen letters, marks the wrong and flashes the right', async () => {
    server.row = row({ filled_cells: { '0,1': 'ש', '0,2': 'א', '1,2': 'א' }, pencil_cells: { '0,3': 'ש' } })
    const { state } = await mount()
    const result = await run(() => state().checkKeys(CELLS))
    expect(result).toEqual({ right: 1, wrong: 2, skipped: 0, penciled: ['0,3'], firstWrong: '0,2' })
    expect(state().flash).toEqual({ '0,1': true })
    expect(state().checked).toEqual({ '0,2': true, '1,2': true })
    expect(server.row.checked_cells).toEqual({ '0,2': true, '1,2': true })
    expect(sent('flash')).toEqual([[{ type: 'broadcast', event: 'flash', payload: { keys: ['0,1'] } }]])
    await wait(4000)
    expect(state().flash).toEqual({})
  })

  it('neither flashes a letter on its way nor judges one that failed', async () => {
    const { state } = await mount()
    await run(() => state().writeCell('0,1', 'ש', false, true))
    server.failing.set_cell = DOWN
    await run(() => state().writeCell('0,2', 'מ'))
    const result = await run(() => state().checkKeys(CELLS))
    expect(result).toMatchObject({ right: 1, wrong: 0, skipped: 1 })
    expect(state().flash).toEqual({})
    expect(sent('flash')).toEqual([])
  })

  it('hides a mark that sits on a right or an empty cell', async () => {
    server.row = row({ filled_cells: { '0,1': 'ש' }, checked_cells: { '0,1': true, '0,3': true } })
    const { state } = await mount()
    expect(state().checked).toEqual({})
  })
})

describe('useSessionState reveal', () => {
  it('reveals nothing in a finished game, even into an empty cell', async () => {
    server.row = row({ completed_at: 'then' })
    const { state } = await mount()
    await run(() => state().revealKeys(CELLS))
    expect(server.writes).toEqual([])
  })

  it('reveals empty and wrong cells only, and tells the others once one is saved', async () => {
    server.row = row({ filled_cells: { '0,1': 'ש', '0,2': 'א' } })
    const { state } = await mount()
    await run(() => state().revealKeys(['0,1', '0,2', '0,3', '3,3']))
    expect(server.writes.map(([rpc, args]) => [rpc, args.p_key])).toEqual([
      ['reveal_cell', '0,2'],
      ['reveal_cell', '0,3'],
    ])
    expect(state().filled).toEqual({ '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' })
    expect(sent('reveal')).toHaveLength(1)
  })

  it('tells nobody before the save lands', async () => {
    const { state } = await mount()
    server.failing.reveal_cell = DOWN
    await run(() => state().revealKeys(['0,1']))
    expect(sent('reveal')).toEqual([])
    server.failing = {}
    await run(() => server.latest().status('SUBSCRIBED'))
    await wait(1000)
    expect(server.row.revealed_cells).toEqual({ '0,1': true })
    expect(sent('reveal')).toHaveLength(1)
  })

  it('tells nobody about a rejected reveal', async () => {
    const { state } = await mount()
    server.failing.reveal_cell = REFUSED
    await run(() => state().revealKeys(['0,1']))
    expect(state().filled).toEqual({})
    expect(sent('reveal')).toEqual([])
  })
})

describe('useSessionState broadcasts', () => {
  const emit = (event, payload) => act(() => server.latest().broadcast(event, payload))

  it('shows a flash for 4 seconds, restarted by a later one, and never on a wrong letter', async () => {
    server.row = row({ filled_cells: { '0,2': 'א' } })
    const { state } = await mount()
    emit('flash', { keys: ['0,1'] })
    await wait(3000)
    emit('flash', { keys: ['0,2', '0,3'] })
    expect(state().flash).toEqual({ '0,3': true })
    await wait(3999)
    expect(state().flash).toEqual({ '0,3': true })
    await wait(1)
    expect(state().flash).toEqual({})
  })

  it("shows another player's reveal for 4 seconds, restarted by a later one", async () => {
    const { state } = await mount()
    emit('reveal', {})
    await wait(3000)
    emit('reveal', {})
    await wait(3999)
    expect(state().revealed).toBe(true)
    await wait(1)
    expect(state().revealed).toBe(false)
  })

  it('reads the row again on a change and on joining, not on other statuses', async () => {
    const { state } = await mount()
    await run(() => server.friend({ filled_cells: { '0,1': 'ש' } }))
    expect(state().filled).toEqual({ '0,1': 'ש' })
    await wait(1000)
    const reads = server.reads
    await run(() => server.latest().status('CHANNEL_ERROR'))
    expect(server.reads).toBe(reads)
    await run(() => server.latest().status('SUBSCRIBED'))
    expect(server.reads).toBe(reads + 1)
  })

  it('leaves the channel and its timers on unmount', async () => {
    const { state, unmount } = await mount()
    const set = vi.spyOn(globalThis, 'setTimeout')
    emit('flash', { keys: ['0,1'] })
    emit('reveal', {})
    // The two 4-second timers those started.
    const timers = set.mock.calls.flatMap(([, ms], i) => (ms === 4000 ? [set.mock.results[i].value] : []))
    expect(timers).toHaveLength(2)
    const channel = server.latest()
    const cleared = vi.spyOn(globalThis, 'clearTimeout')
    const api = state()
    unmount()
    expect(server.removeChannel).toHaveBeenCalledWith(channel)
    for (const timer of timers) expect(cleared).toHaveBeenCalledWith(timer)
    // A check from a stale callback does not send on the removed channel.
    await run(() => api.checkKeys(CELLS))
    expect(channel.send).not.toHaveBeenCalled()
  })
})
