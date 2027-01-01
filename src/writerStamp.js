// @ts-check
// The completion stamp's own bookkeeping; the session writer sends the read and `mark_completed`.

import { needsRead, owesStamp } from './writeQueue.js'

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

  // Not stamped yet, even while a due read keeps it from being tried.
  /** @param {Queue} queue @param {State | null} confirmed */
  const owed = (queue, confirmed) => confirmed !== null && !rejected && owesStamp(queue, confirmed, test)
  const pending = (/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) =>
    !needsRead(queue) && owed(queue, confirmed)

  return {
    owed,
    /** @param {SolvedTest} solved */
    setTest(solved) {
      test = solved
    },
    solvedTest: () => test,
    failed: () => failed,
    retrying: () => failed && !busy,
    // Ready for its first attempt, which starts with a read at once.
    due: (/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) =>
      !busy && !failed && pending(queue, confirmed),
    refresh(/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) {
      failed &&= owed(queue, confirmed)
    },
    // A read still due counts too: while it fails, the full board can be neither shown as solved nor stamped.
    readFailed(/** @type {Queue} */ queue, /** @type {State | null} */ confirmed) {
      failed ||= owed(queue, confirmed)
    },
    // Whether to send, now that a read is in; true marks the stamp as out.
    /** @param {Queue} queue @param {State} shown */
    claim(queue, shown) {
      if (busy || !pending(queue, shown)) return false
      busy = true
      return true
    },
    /** @param {import('./writeSettle.js').Outcome} outcome */
    sent(outcome) {
      busy = false
      failed = outcome === 'transient'
      rejected = outcome === 'permanent'
    },
  }
}
