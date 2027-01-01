// @ts-check
// The session read after a `state` broadcast or channel join: one at a time, at least `GAP` ms apart.
// A failed read is retried, as that message does not come again. Not before the session has loaded:
// there may be no such row, and the page's own load reports it.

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
  // Cleared when the next read starts.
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
