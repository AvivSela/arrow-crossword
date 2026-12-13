// @ts-check
// The session read that follows a `state` broadcast or a channel join. One read at a time, started at least
// `GAP` ms apart; whatever asks meanwhile is served by one more read. A failed read is retried, since the
// message that asked for it does not come again; not before the session has loaded, when there may be no such row
// and the page's own load reports it.

import { retryTimer } from './writerTimers.js'

/** @typedef {import('./solverState.js').State} State */
/**
 * @typedef {object} Hooks
 * @property {() => Promise<State | null>} read resolves to null if the read failed, and never rejects
 * @property {(state: State) => void} take
 * @property {() => boolean} disposed
 * @property {() => boolean} loaded the writer holds a session state
 */

const GAP = 250

/** @param {import('./writerTimers.js').Timers} timers @param {Hooks} writer */
export function refresher(timers, writer) {
  let wanted = false
  let reading = false
  // The last read failed and none has started since.
  let failed = false
  /** @type {any} */
  let gap = null
  const retry = retryTimer(timers, request)

  async function start() {
    if (!wanted || reading || gap !== null || writer.disposed()) return
    wanted = false
    reading = true
    failed = false
    retry.cancel()
    gap = timers.setTimeout(() => {
      gap = null
      start()
    }, GAP)
    const state = await writer.read()
    reading = false
    if (writer.disposed()) return
    if (state) {
      retry.reset()
      writer.take(state)
    } else {
      failed = true
      if (!wanted && writer.loaded()) retry.arm()
    }
    start()
  }

  function request() {
    wanted = true
    start()
  }

  return {
    request,
    // The network is probably back: a failed read need not wait for its retry.
    kick() {
      if (!failed) return
      retry.reset()
      request()
    },
    cancel() {
      wanted = false
      retry.cancel()
      if (gap !== null) timers.clearTimeout(gap)
      gap = null
    },
  }
}
