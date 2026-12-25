// A queue and its confirmed state for the writeQueue tests, driven the way the writer will drive them.

import {
  beginRead,
  emptyQueue,
  enqueueCheck,
  enqueueLetter,
  nextRequests,
  observe,
  overlay,
  reconcile,
  settle,
} from './writeQueue.js'

export const A = '0,0'
export const B = '0,1'
export const C = '0,2'

export const server = (over = {}) => ({
  filled_cells: {},
  pencil_cells: {},
  checked_cells: {},
  completed_at: null,
  revision: 1,
  ...over,
})
export const done = (over = {}) => server({ completed_at: '2026-12-05T10:00:00Z', ...over })

export const cellWrite = (key, letter) => ({ rpc: 'set_cell', args: { p_key: key, p_letter: letter } })
export const pencilWrite = (key, letter) => ({ rpc: 'set_pencil_cell', args: { p_key: key, p_letter: letter } })
export const checkWrite = (scope, wrong) => ({ rpc: 'set_checked_cells', args: { p_keys: wrong, p_scope: scope } })

export function session(initial) {
  const s = {
    queue: emptyQueue(),
    confirmed: server(initial),
    notices: [],
    lost: [],
    pen: (key, letter) => (s.queue = enqueueLetter(s.queue, s.confirmed, key, letter)),
    pencil: (key, letter) => (s.queue = enqueueLetter(s.queue, s.confirmed, key, letter, true)),
    check: (scope, wrong) => (s.queue = enqueueCheck(s.queue, s.confirmed, scope, wrong)),
    send() {
      const out = nextRequests(s.queue, s.confirmed)
      s.queue = out.queue
      return out.requests
    },
    settle(request, outcome = 'ok') {
      const out = settle(s.queue, s.confirmed, request, outcome)
      s.queue = out.queue
      s.confirmed = out.confirmed
      s.notices.push(...out.notices)
    },
    // A broadcast or read applied to the confirmed state.
    receive(state) {
      s.queue = observe(s.queue, s.confirmed, state)
      s.confirmed = state
    },
    // One retry round whose read returns `state`.
    retry(state = s.confirmed) {
      s.queue = beginRead(s.queue)
      s.read(state)
    },
    read(state) {
      const out = reconcile(s.queue, state)
      s.queue = out.queue
      s.notices.push(...out.notices)
      s.lost.push(...out.lost)
    },
    view: () => overlay(s.queue, s.confirmed),
  }
  return s
}

export const wire = (requests) => requests.map(({ rpc, args }) => ({ rpc, args }))
