// @ts-check
// What a retry round's read does to the solver's write queue, and whether one is wanted.

import { applyWrite, put, pairOf, shows, isRevealed } from './solverState.js'

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./writeSettle.js').Letter} Letter */
/** @typedef {import('./writeSettle.js').Queue} Queue */
/** @typedef {import('./writeSettle.js').Notice} Notice */

/** A letter given up for a friend's change to its cell; an empty `letter` was an erase.
 * @typedef {{ key: string, letter: string, pencil: boolean }} Lost */

/** @param {string} key @param {Letter} intent @returns {Lost} */
export const lostLetter = (key, { pen, pencil }) => ({ key, letter: pencil || pen || '', pencil: Boolean(pencil) })

/** @template {{ held: boolean }} T @param {Record<string, T>} map @returns {Record<string, T>} */
const judgeHeld = (map) =>
  Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v.held ? { ...v, judging: true } : v]))

// Call as a retry round's read starts: only what had already failed by then may be judged by it, and the writes
// saved from now on are noted.
/** @param {Queue} queue @returns {Queue} */
export const beginRead = (queue) => ({
  ...queue,
  saved: [],
  letters: judgeHeld(queue.letters),
  checks: judgeHeld(queue.checks),
  stale: queue.stale && 'judging',
})

// A read that failed has no state to put the saved writes back on.
/** @param {Queue} queue @returns {Queue} */
export const abandonRead = (queue) => ({ ...queue, saved: undefined })

// A read's state may predate the writes saved while it was out: they go back on top.
/** @param {Queue} queue @param {State} state */
export const replay = (queue, state) => (queue.saved ?? []).reduce((s, write) => applyWrite(s, write), state)

export const wanted = (/** @type {Letter} */ intent) => `${intent.pen ?? ''}/${intent.pencil ?? ''}`

// What a read says about a failed letter: it landed, it may be sent, or someone else changed the cell.
/** @param {Letter} intent @param {State} state @param {string} key */
function verdict(intent, state, key) {
  const found = pairOf(state, key)
  // A reveal is done only once the cell is recorded: the same letter may have been typed.
  const recorded = isRevealed(state, key)
  if (shows(state, key, wanted(intent), intent.pen !== undefined) && (!intent.reveal || recorded)) return 'done'
  // Another player's reveal locks the cell.
  if (recorded && !intent.reveal) return 'conflict'
  // A letter kept from before a reload may have landed with its reply lost: a mark on it since then is a friend's.
  if (intent.restored && !intent.reveal && found === wanted(intent) && intent.seen.includes(found)) return 'done'
  // Our letter under a mark is sent again, to remove the mark.
  return found === wanted(intent) || found === intent.base || intent.seen.includes(found) ? 'send' : 'conflict'
}

/** @param {Queue} queue @param {State} state @returns {{ queue: Queue, notices: Notice[], lost: Lost[] }} */
function finish(queue, state) {
  const dropped = Object.entries(queue.letters).some(([k, intent]) => wanted(intent) !== pairOf(state, k))
  const cleared = { ...queue, letters: {}, checks: {}, saved: undefined, stale: undefined }
  return { queue: cleared, notices: dropped ? ['finished'] : [], lost: [] }
}

// Settles a retry round with the state it read: releases, confirms or drops what `beginRead` tagged.
/** @param {Queue} queue @param {State} state @returns {{ queue: Queue, notices: Notice[], lost: Lost[] }} */
export function reconcile(queue, state) {
  if (state.completed_at) return finish(queue, state)
  let { letters, checks } = queue
  /** @type {Lost[]} */
  const lost = []
  for (const [key, intent] of Object.entries(letters)) {
    if (!intent.judging) continue
    const found = verdict(intent, state, key)
    if (found === 'conflict') lost.push(lostLetter(key, intent))
    letters = put(letters, key, found === 'send' ? { ...intent, held: false, judging: false } : undefined)
  }
  for (const [key, check] of Object.entries(checks)) {
    if (check.judging) checks = put(checks, key, { mark: check.mark, held: false })
  }
  // A read due since before this one started has now been made.
  const stale = queue.stale === 'judging' ? undefined : queue.stale
  return {
    queue: { ...queue, letters, checks, saved: undefined, stale },
    notices: lost.length ? ['overwritten'] : [],
    lost,
  }
}

// The shown state may not be what the server holds: only a read can tell.
/** @param {Queue} queue */
export const needsRead = (queue) => queue.stale !== undefined

/** @param {Queue} queue */
export const needsRetry = (queue) =>
  needsRead(queue) || [...Object.values(queue.letters), ...Object.values(queue.checks)].some((i) => i.held)

// True when a broadcast suggests a retry round should run now. It never drops anything itself.
/** @param {Queue} queue @param {State} state */
export function disagrees(queue, state) {
  if (state.completed_at) return needsRetry(queue)
  return Object.entries(queue.letters).some(([k, i]) => i.held && verdict(i, state, k) === 'conflict')
}
