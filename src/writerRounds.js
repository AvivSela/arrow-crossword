// @ts-check
// When the session writer's retry rounds run: one read at a time, at once or after the backoff.

import { retryTimer } from './writerTimers.js'

/** @typedef {import('./solverState.js').State} State */
/**
 * @typedef {object} Hooks
 * @property {() => Promise<State | null>} read starts a round's read
 * @property {(read: State | null, overtaken: boolean) => void} finish takes the read, or null if it failed
 * @property {() => boolean} wanted something waits for the retry timer
 * @property {() => boolean} due a read should be made at once
 * @property {() => boolean} settled nothing is unconfirmed
 * @property {() => boolean} disposed
 * @property {() => void} changed
 */

/** @param {import('./writerTimers.js').Timers} timers @param {Hooks} writer */
export function retryRounds(timers, writer) {
  // Only one round runs, and a kick during it asks for another if it fails.
  let reading = false
  let kicked = false
  // A failed read waits for the timer instead of running again at once.
  let readFailed = false
  // A write of ours succeeded since the last read left, so a read still out may lack it.
  let overtaken = false
  const retry = retryTimer(timers, () => {
    run()
    writer.changed()
  })

  // A retry round, also the read before a stamp or after a skipped fold: nothing is written unless it succeeds.
  async function run() {
    reading = true
    kicked = false
    overtaken = false
    retry.cancel()
    const read = await writer.read()
    if (writer.disposed()) return
    reading = false
    readFailed = !read
    writer.finish(read, overtaken)
    if (!read && kicked) {
      retry.reset()
      run()
    }
    writer.changed()
  }

  return {
    // Call after every change: starts the next round or arms the timer for it.
    schedule() {
      // With nothing waiting for the timer, an earlier failed read must not hold back the next one.
      if (!writer.wanted()) readFailed = false
      if (!reading && !readFailed && writer.due()) run()
      if (!writer.wanted()) retry.cancel()
      else if (!reading) retry.arm()
      if (writer.settled() && !writer.wanted()) retry.reset()
    },
    // Resets the backoff and retries now.
    kick() {
      retry.cancel()
      retry.reset()
      if (reading) kicked = true
      else if (writer.wanted()) run()
    },
    /** @param {import('./writeSettle.js').Outcome} outcome of a write of ours */
    wrote(outcome) {
      overtaken ||= outcome === 'ok'
    },
    // The read now out may lack one of our writes.
    unsure: () => reading && overtaken,
    cancel: retry.cancel,
  }
}
