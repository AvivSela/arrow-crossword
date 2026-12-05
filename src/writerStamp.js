// @ts-check
// The completion stamp's own bookkeeping; the session writer sends the read and `mark_completed`.

import { needsRead, needsStamp, owesStamp } from './writeQueue.js'
import { isNewer } from './writerState.js'

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./writeQueue.js').Queue} Queue */
/** @typedef {import('./writeQueue.js').SolvedTest} SolvedTest */

export const STAMP = { rpc: 'mark_completed', args: {}, keys: [] }

export function completionStamp() {
  /** @type {SolvedTest} */
  let test
  let busy = false
  // The last attempt (its read, or the write) failed transiently: the next waits for the retry timer.
  let failed = false
  let rejected = false
  // The state shown when a read disagreed that the board is solved; nothing is tried until it changes.
  /** @type {State | null} */
  let blockedOn = null

  // Not stamped yet, whether or not it can be tried now: a due read changes nothing about that.
  /** @param {Queue} queue @param {State | null} confirmed */
  const owed = (queue, confirmed) =>
    confirmed !== null && !rejected && blockedOn !== confirmed && owesStamp(queue, confirmed, test)
  // Owed, with no read due that has to come first.
  const pending = (/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) =>
    !needsRead(queue) && owed(queue, confirmed)

  return {
    owed,
    /** @param {SolvedTest} solved */
    setTest(solved) {
      test = solved
      blockedOn = null
    },
    solvedTest: () => test,
    failed: () => failed,
    retrying: () => failed && !busy,
    // Ready for its first attempt, which starts with a read at once.
    due: (/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) =>
      !busy && !failed && pending(queue, confirmed),
    // Forgets a failure once there is nothing left to stamp.
    refresh(/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) {
      failed &&= owed(queue, confirmed)
    },
    readFailed(/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) {
      failed ||= pending(queue, confirmed)
    },
    // Whether to send, now that `read` is in; true marks the stamp as out. The read must agree the board is
    // solved, unless something newer is shown.
    /** @param {Queue} queue @param {State} shown @param {State} read */
    claim(queue, shown, read) {
      if (busy || rejected || !needsStamp(queue, shown, test)) return false
      const fresh = isNewer(shown, read) ? shown : read
      if (test?.(fresh.filled_cells)) return (busy = true)
      blockedOn = shown
      failed = false
      return false
    },
    /** @param {import('./writeSettle.js').Outcome} outcome */
    sent(outcome) {
      busy = false
      failed = outcome === 'transient'
      rejected = outcome === 'permanent'
    },
  }
}
