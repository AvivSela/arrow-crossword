// @ts-check
// The session writer's timers, injected, and the backoff between its retry rounds.

/** @typedef {{ setTimeout: (fn: () => void, ms: number) => any, clearTimeout: (id: any) => void }} Timers */

const DELAYS = [1000, 2000, 4000, 8000, 16_000, 30_000]

// Called through the globals: a browser rejects its timer functions with any other `this`.
/** @type {Timers} */
export const browserTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
}

// One pending retry at most. Each one armed waits longer, until `reset`.
/** @param {Timers} timers @param {() => void} fire */
export function retryTimer(timers, fire) {
  /** @type {any} */
  let pending = null
  let tries = 0
  return {
    arm() {
      if (pending !== null) return
      const delay = DELAYS[Math.min(tries++, DELAYS.length - 1)]
      pending = timers.setTimeout(() => {
        pending = null
        fire()
      }, delay)
    },
    cancel() {
      if (pending !== null) timers.clearTimeout(pending)
      pending = null
    },
    reset() {
      tries = 0
    },
  }
}
