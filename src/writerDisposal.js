// @ts-check
// When a session writer may be thrown away: its last subscriber has left and it has nothing left to do.

/** @param {import('./writerTimers.js').Timers} timers @param {{ idle: () => boolean, dispose: () => void }} writer */
export function disposer(timers, { idle, dispose }) {
  let disposed = false
  // True once the last subscriber has left; a writer nobody has subscribed to yet is kept.
  let released = false
  /** @type {any} */
  let pending = null
  // Deferred by a tick, so a remount or a cleanup that still has a write to queue gets there first.
  function consider() {
    if (disposed || !released || pending !== null || !idle()) return
    pending = timers.setTimeout(() => {
      pending = null
      if (!idle()) return
      disposed = true
      dispose()
    }, 0)
  }
  return {
    consider,
    release() {
      released = true
      consider()
    },
    keep() {
      released = false
      if (pending !== null) timers.clearTimeout(pending)
      pending = null
    },
    done: () => disposed,
  }
}
