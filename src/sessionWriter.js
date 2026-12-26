// @ts-check
// Owns one solver session's server state and unsaved writes: sends them, retries failures, stamps completion.
// No React and no Supabase here: the transport and the timers are injected. The rules are in writeQueue.js.

import { applyWrite } from './solverState.js'
import * as q from './writeQueue.js'
import { browserTimers } from './writerTimers.js'
import { retryRounds } from './writerRounds.js'
import { refresher } from './writerRefresh.js'
import { sender } from './writerTransport.js'
import { disposer } from './writerDisposal.js'
import { completionStamp, STAMP } from './writerStamp.js'
import { complete, isNewer, snapshotOf, takeRead, unloaded, withLost, withNotices } from './writerState.js'

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./solverState.js').Request} Request */
/** @typedef {import('./writerState.js').Notice} Notice */
/** @typedef {import('./writerTransport.js').Transport} Transport */
/** @typedef {import('./writeSettle.js').Outcome} Outcome */
/** @typedef {{ transport: Transport, timers?: import('./writerTimers.js').Timers, now?: () => string, log?: import('./writerTransport.js').Log, onUnsaved?: (unsaved: boolean) => void, onDispose?: () => void, kept?: ReturnType<typeof import('./unsavedLetters.js').unsavedLetters> }} Options */

/** @param {Options} options */
export function createSessionWriter(options) {
  const { timers = browserTimers, now = () => new Date().toISOString() } = options
  let gone = false
  const server = sender(options.transport, timers, options.log ?? console.error, () => {
    gone = true
    publish()
  })
  /** @type {State | null} */
  let confirmed = null
  let queue = q.emptyQueue()
  /** @type {Notice[]} */
  let notices = []
  /** @type {import('./writerState.js').Lost[]} */
  let lost = []
  const stamp = completionStamp()
  // Latched by the first failure, until nothing is pending.
  let failing = false
  let unsaved = false
  let snapshot = unloaded()
  const listeners = new Set()

  const settled = () => !q.hasPending(queue) && !stamp.owed(queue, confirmed)

  const rounds = retryRounds(timers, {
    read() {
      queue = q.beginRead(queue)
      return server.read()
    },
    finish(read, overtaken) {
      if (read) return judge(read, overtaken)
      queue = q.abandonRead(queue)
      stamp.readFailed(queue, confirmed)
    },
    wanted: () => q.needsRetry(queue) || stamp.retrying(),
    due: () => queue.stale === 'due' || stamp.due(queue, confirmed),
    settled,
    disposed: () => disposal.done(),
    changed: () => update(),
  })
  const disposal = disposer(timers, {
    idle: () => settled() && !q.needsRead(queue) && !notices.length,
    dispose: () => {
      rounds.cancel()
      refresh.cancel()
      options.onDispose?.()
    },
  })

  function publish() {
    // No new dialog that the read now out could take back; one already open stays.
    const open = snapshot.solved
    const test = !open && rounds.unsure() ? undefined : stamp.solvedTest()
    const warning = failing || stamp.failed()
    if (confirmed)
      snapshot = { ...snapshotOf(queue, confirmed, test, warning, server.throttled(), notices, open, lost), gone }
    const blocking = q.hasPendingLetters(queue) || stamp.owed(queue, confirmed)
    if (blocking !== unsaved) {
      unsaved = blocking
      options.onUnsaved?.(blocking)
    }
    for (const listener of listeners) listener()
  }

  function pump() {
    if (!confirmed) return
    const next = q.nextRequests(queue, confirmed)
    queue = next.queue
    next.requests.forEach(send)
  }

  // Everything that follows from a change: send what may go, start or arm the next round, tell subscribers.
  function update() {
    if (disposal.done()) return
    pump()
    options.kept?.save(queue.letters)
    stamp.refresh(queue, confirmed)
    rounds.schedule()
    if (settled()) failing = false
    publish()
    disposal.consider()
  }

  // Takes a server state if it is newer than the one shown.
  /** @param {State} state */
  function accept(state) {
    if (!isNewer(state, confirmed)) return false
    const next = complete(state, confirmed)
    if (confirmed) queue = q.observe(queue, confirmed, next)
    confirmed = next
    return true
  }

  // Sends a write, and applies how it ended unless the writer is gone by then.
  /** @param {Request} request @param {(outcome: Outcome) => void} apply */
  async function transmit(request, apply) {
    const outcome = await server.write(request)
    if (disposal.done()) return
    rounds.wrote(outcome)
    apply(outcome)
    update()
  }

  /** @param {Request} request */
  const send = (request) =>
    transmit(request, (outcome) => {
      const next = q.settle(queue, /** @type {State} */ (confirmed), request, outcome)
      queue = next.queue
      confirmed = next.confirmed
      notices = withNotices(notices, next.notices)
      if (outcome === 'transient' && q.hasPending(queue)) failing = true
    })

  const sendStamp = () =>
    transmit(STAMP, (outcome) => {
      if (outcome === 'ok') confirmed = applyWrite(/** @type {State} */ (confirmed), STAMP, now())
      if (outcome === 'permanent') notices = withNotices(notices, ['finishRejected'])
      stamp.sent(outcome)
    })

  // What a successful read allows: judging the failed writes, then the stamp, unless another read is due.
  /** @param {State} read @param {boolean} overtaken */
  function judge(read, overtaken) {
    const next = takeRead(queue, /** @type {State} */ (confirmed), read, overtaken)
    queue = next.queue
    confirmed = next.confirmed
    notices = withNotices(notices, next.notices)
    lost = withLost(lost, next.lost)
    if (stamp.claim(queue, confirmed)) sendStamp()
  }

  // Reset the backoff and retry now: the network is probably back, or the server disagrees with us.
  function kick() {
    if (disposal.done()) return
    rounds.kick()
    refresh.kick()
    update()
  }

  /** A session row from a load or a read. @param {State} state */
  function receive(state) {
    const first = !confirmed
    if (disposal.done() || !accept(state)) return
    // Letters kept from before a reload are failed writes: judged by a read now, then sent.
    const restored = first && options.kept?.load()
    if (restored) {
      queue = { ...queue, letters: restored }
      failing = true
      kick()
    } else if (q.disagrees(queue, /** @type {State} */ (confirmed))) kick()
    else update()
  }

  const refresh = refresher(timers, {
    read: server.read,
    take: receive,
    disposed: disposal.done,
    loaded: () => confirmed !== null,
  })

  return {
    /** @param {() => void} listener */
    subscribe(listener) {
      listeners.add(listener)
      disposal.keep()
      return () => {
        listeners.delete(listener)
        if (!listeners.size) disposal.release()
      }
    },
    getSnapshot: () => snapshot,
    receive,
    /** Reads the session again: it may have changed. */
    refresh: refresh.request,
    /** Whether the filled cells solve the board; nothing is stamped without it. @param {q.SolvedTest} solved */
    setSolvedTest(solved) {
      stamp.setTest(solved)
      update()
    },
    /** @param {string} key @param {string} letter an empty letter erases; `local` waits for `shareLetters` */
    writeLetter(key, letter, asPencil = false, local = false) {
      if (!confirmed || snapshot.solved) return
      queue = q.enqueueLetter(queue, confirmed, key, letter, asPencil, local)
      update()
    },
    /** Writes a revealed letter, which locks the cell for everyone. @param {string} key @param {string} letter */
    revealLetter(key, letter) {
      if (!confirmed || snapshot.solved) return
      queue = q.enqueueLetter(queue, confirmed, key, letter, false, false, true)
      update()
    },
    /** Sends the `local` letters. */
    shareLetters() {
      if (!confirmed) return
      const shared = q.shareLetters(queue, confirmed)
      if (shared.queue === queue) return
      queue = shared.queue
      notices = withNotices(notices, shared.notices)
      lost = withLost(lost, shared.lost)
      update()
    },
    /** Marks the `wrong` cells of `scope` and clears the rest. @param {string[]} scope @param {string[]} wrong */
    check(scope, wrong) {
      if (!confirmed) return
      queue = q.enqueueCheck(queue, confirmed, scope, wrong)
      update()
    },
    /** @param {string[]} keys */
    checkable: (keys) => q.checkableKeys(queue, keys),
    /** @param {string[]} keys */
    unsaved: (keys) => q.unsavedKeys(queue, keys),
    kick,
    /** @param {Notice} notice */
    dismiss(notice) {
      notices = notices.filter((n) => n !== notice)
      if (notice === 'overwritten') lost = []
      update()
    },
  }
}
