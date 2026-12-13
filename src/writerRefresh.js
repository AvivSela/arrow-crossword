// @ts-check
// The session read that follows a `state` broadcast or a channel join. One read at a time, started at least
// `GAP` ms apart; whatever asks meanwhile is served by one more read. A failed read is retried, since the
// message that asked for it does not come again.

import { retryTimer } from './writerTimers.js'

/** @typedef {import('./solverState.js').State} State */
/**
 * @typedef {object} Hooks
 * @property {() => Promise<State | null>} read resolves to null if the read failed, and never rejects
 * @property {(state: State) => void} take
 * @property {() => boolean} disposed
 */

const GAP = 250

/** @param {import('./writerTimers.js').Timers} timers @param {Hooks} writer */
export function refresher(timers, writer) {
  let wanted = false
  let reading = false
  /** @type {any} */
  let gap = null
  const retry = retryTimer(timers, request)

  async function start() {
    if (!wanted || reading || gap !== null || writer.disposed()) return
    wanted = false
    reading = true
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
    } else if (!wanted) retry.arm()
    start()
  }

  function request() {
    wanted = true
    start()
  }

  return {
    request,
    cancel() {
      wanted = false
      retry.cancel()
      if (gap !== null) timers.clearTimeout(gap)
      gap = null
    },
  }
}
