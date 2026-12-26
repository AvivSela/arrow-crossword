// @ts-check
// The session writer's pure side: server states, notices, and the snapshot it shows.

import * as q from './writeQueue.js'

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./writeQueue.js').Notice | 'finishRejected'} Notice */
/** @typedef {import('./writeReads.js').Lost} Lost */
/**
 * @typedef {object} Snapshot
 * @property {boolean} ready false until the first server state
 * @property {boolean} gone a later read found no row: the session was deleted
 * @property {State} cells what the grid shows: the server state with unsaved writes on top
 * @property {string | null} completedAt
 * @property {boolean} solved
 * @property {string[]} pendingCells letters that failed to save and are not confirmed yet
 * @property {boolean} warning saves are failing
 * @property {boolean} throttled they fail because the server is limiting writes
 * @property {Notice[]} notices unread, each kind once
 * @property {Lost[]} lost the letters the unread 'overwritten' notice is about, one per cell
 */

/** @returns {Snapshot} */
export const unloaded = () => ({
  ready: false,
  gone: false,
  cells: { filled_cells: {}, pencil_cells: {}, checked_cells: {}, revealed_cells: {}, completed_at: null },
  completedAt: null,
  solved: false,
  pendingCells: [],
  warning: false,
  throttled: false,
  notices: [],
  lost: [],
})

/** @param {q.Queue} queue @param {State} confirmed @param {q.SolvedTest} test @param {boolean} warning @param {boolean} throttled @param {Notice[]} notices @param {boolean} open whether it is shown as solved now @param {Lost[]} lost @returns {Snapshot} */
export const snapshotOf = (queue, confirmed, test, warning, throttled, notices, open, lost) => ({
  ready: true,
  gone: false,
  cells: q.overlay(queue, confirmed),
  completedAt: confirmed.completed_at,
  solved: q.isSolvedView(queue, confirmed, test, open),
  pendingCells: q.failedKeys(queue),
  warning,
  throttled: warning && throttled,
  notices,
  lost,
})

// An incoming server state replaces the shown one only if it is newer; the first always does.
/** @param {State} state @param {State | null} shown */
export const isNewer = (state, shown) => !shown || Number(state.revision) > Number(shown.revision)

// A server state with every field present. The server never reopens a finished game, so a state without the
// completion `shown` was taken before it.
/** @param {State} state @param {State | null} shown @returns {State} */
export const complete = (state, shown) => ({
  ...state,
  completed_at: state.completed_at ?? shown?.completed_at ?? null,
  pencil_cells: state.pencil_cells ?? {},
  checked_cells: state.checked_cells ?? {},
  revealed_cells: state.revealed_cells ?? {},
})

// Takes a retry round's read, under the writes saved while it was out, and judges the failed writes by what is
// then shown. `overtaken`: a write of ours succeeded meanwhile.
/** @param {q.Queue} queue @param {State} shown @param {State} read @param {boolean} overtaken @returns {{ queue: q.Queue, confirmed: State, notices: Notice[], lost: Lost[] }} */
export function takeRead(queue, shown, read, overtaken) {
  let taken = queue
  let confirmed = shown
  // At the shown revision the read applies only if no write of ours overtook it: it then corrects a write folded
  // over a state which had already followed that write.
  if (overtaken ? isNewer(read, shown) : !isNewer(shown, read)) {
    confirmed = q.replay(queue, complete(read, shown))
    // One at the shown revision predates every request now out, so it crosses none of them.
    if (isNewer(read, shown)) taken = q.observe(queue, shown, confirmed)
  }
  const judged = q.reconcile(taken, confirmed)
  // The read may predate a write saved while it was out, or follow it and a later change: read again.
  const again = overtaken && !read.completed_at
  return { ...judged, queue: again ? { ...judged.queue, stale: 'due' } : judged.queue, confirmed }
}

// The same list when nothing is new in `added`: each kind of notice shows once.
/** @param {Notice[]} notices @param {Notice[]} added @returns {Notice[]} */
export function withNotices(notices, added) {
  const fresh = added.filter((n) => !notices.includes(n))
  return fresh.length ? [...notices, ...fresh] : notices
}

// A cell lost again is listed once, with the newer letter.
/** @param {Lost[]} lost @param {Lost[]} added @returns {Lost[]} */
export function withLost(lost, added) {
  if (!added.length) return lost
  const keys = new Set(added.map((l) => l.key))
  return [...lost.filter((l) => !keys.has(l.key)), ...added]
}
