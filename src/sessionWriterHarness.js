// A session writer over a transport answered by hand, for the sessionWriter tests (fake timers).

import { vi } from 'vitest'
import { createSessionWriter } from './sessionWriter.js'
import { A, B, server } from './writeQueueHarness.js'

const flush = () => vi.advanceTimersByTimeAsync(0)

export const OK = { error: null, status: 204 }
export const DOWN = { error: { code: '', message: 'offline' }, status: 0 }
export const BUSY = { error: { code: 'PT429', message: 'too many requests' }, status: 429 }
const REFUSED = { error: { code: 'P0001', message: 'no' }, status: 400 }

// `initial` is the loaded session row; pass null for a writer that has not loaded yet.
export function setup(initial = {}, options = {}) {
  const calls = []
  let seen = 0
  const call = (name, request, signal) =>
    new Promise((resolve, reject) => calls.push({ name, request, signal, resolve, reject, open: true }))
  const log = vi.fn()
  const writer = createSessionWriter({
    transport: {
      read: (signal) => call('get_session', null, signal),
      write: (request, signal) => call(request.rpc, request, signal),
    },
    now: () => 'now',
    log,
    ...options,
  })
  if (initial) writer.receive(server(initial))

  const open = (name) => {
    const found = calls.find((c) => c.open && c.name === name)
    if (!found) throw new Error(`no open ${name} call`)
    found.open = false
    return found
  }
  const answer = async (name, reply) => {
    const found = open(name)
    found.resolve(reply)
    await flush()
    return found
  }

  return {
    writer,
    calls,
    log,
    open,
    answer,
    view: () => writer.getSnapshot(),
    // The calls made since the last `took()`: "set_cell 0,0 א", or just the rpc name.
    took() {
      const fresh = calls.slice(seen)
      seen = calls.length
      return fresh.map(({ name, request }) =>
        request?.args.p_key ? `${name} ${request.args.p_key} ${request.args.p_letter}`.trimEnd() : name
      )
    },
    ok: (name) => answer(name, OK),
    down: (name) => answer(name, DOWN),
    refuse: (name) => answer(name, REFUSED),
    read: (over = {}) => answer('get_session', { data: server(over), error: null, status: 200 }),
    wait: (ms) => vi.advanceTimersByTimeAsync(ms),
  }
}

// A board of two cells, A and B, for the completion stamp.
export const solvedTest = (filled) => filled[A] === 'א' && filled[B] === 'ב'
export const full = { filled_cells: { [A]: 'א', [B]: 'ב' } }
export const almost = { filled_cells: { [A]: 'א' } }

export function solving(initial = almost, options) {
  const s = setup(initial, options)
  s.writer.setSolvedTest(solvedTest)
  return s
}
