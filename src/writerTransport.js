// @ts-check
// The session writer's requests: each under a time limit, its reply classified, every failure logged.
// The transport is injected; its replies are shaped like supabase-js's `{ data, error, status }`.

import { isPermanentWrite } from './supabaseErrors.js'

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./solverState.js').Request} Request */
/** @typedef {{ data?: any, error: any, status: number }} Reply */
/**
 * @typedef {object} Transport
 * @property {(signal: AbortSignal) => PromiseLike<Reply>} read the session row, as `data`
 * @property {(request: Request, signal: AbortSignal) => PromiseLike<Reply>} write the sender adds the session id
 */
/** @typedef {(message: string, error: unknown) => void} Log */

const LIMIT = 10_000

// Runs one request under a time limit of its own: the abort signal alone misses supabase-js's wait for the auth
// token. Never rejects; a timeout or a throw reads as status 0, and a reply after the limit is ignored.
/** @param {import('./writerTimers.js').Timers} timers @param {(signal: AbortSignal) => PromiseLike<Reply>} run @returns {Promise<Reply>} */
function limited(timers, run) {
  return new Promise((resolve) => {
    const abort = new AbortController()
    const end = (/** @type {Reply} */ reply) => {
      timers.clearTimeout(limit)
      resolve(reply)
    }
    const fail = (/** @type {unknown} */ error) => end({ error, status: 0 })
    const limit = timers.setTimeout(() => {
      abort.abort()
      fail(new Error('timed out'))
    }, LIMIT)
    // The async wrapper turns a synchronous throw into a rejection.
    ;(async () => run(abort.signal))().then(end, fail)
  })
}

/** @param {Reply} reply @returns {import('./writeSettle.js').Outcome} */
function outcomeOf(reply) {
  if (!reply.error) return 'ok'
  // set_cell on a letter another player revealed (SQL 0036).
  if (reply.error.code === 'PT409') return 'locked'
  return isPermanentWrite(reply) ? 'permanent' : 'transient'
}

/** @param {Transport} transport @param {import('./writerTimers.js').Timers} timers @param {Log} log @param {() => void} onGone the server has no such row */
export function sender(transport, timers, log, onGone) {
  // Whether the latest answer to a write was "too many requests" (429, a transient failure).
  let throttled = false
  return {
    throttled: () => throttled,
    // The session state, or null if the read failed, timed out or found no row.
    /** @returns {Promise<State | null>} */
    async read() {
      const reply = await limited(timers, (signal) => transport.read(signal))
      if (!reply.error && reply.data) return reply.data
      log('get_session failed', reply.error ?? 'no session')
      if (!reply.error && reply.data === null) onGone()
      return null
    },
    /** @param {Request} request */
    async write(request) {
      const reply = await limited(timers, (signal) => transport.write(request, signal))
      const outcome = outcomeOf(reply)
      throttled = reply.status === 429
      if (outcome !== 'ok') log(`${request.rpc} failed`, reply.error)
      return outcome
    },
  }
}
