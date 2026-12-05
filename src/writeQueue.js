// @ts-check
// The solver's unconfirmed writes, as data and pure transitions; src/sessionWriter.js drives them, with timers
// and a transport. The server mirror is in solverState.js, the end of a request in writeSettle.js.

import { applyWrite, put, checkRequest, pairOf, sentPair, shows } from './solverState.js'
import { dropOutdated, observe, penOf, settle, stands, steps, unmark } from './writeSettle.js'

export { applyWrite, observe, settle }

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./solverState.js').Request} Request */
/** @typedef {import('./writeSettle.js').Letter} Letter */
/** @typedef {import('./writeSettle.js').Queue} Queue */
/** @typedef {import('./writeSettle.js').Notice} Notice */

/** @returns {Queue} */
export const emptyQueue = () => ({ letters: {}, checks: {}, busy: {}, moved: {} })

// The confirmed state with every pending write applied on top: what the player sees.
/** @param {Queue} queue @param {State} confirmed */
export function overlay(queue, confirmed) {
  let state = confirmed
  for (const [key, intent] of Object.entries(queue.letters)) {
    for (const step of steps(intent, key)) state = applyWrite(state, step)
  }
  const keys = Object.keys(queue.checks).filter((k) => stands(queue, confirmed, k))
  if (!keys.length) return state
  return applyWrite(
    state,
    checkRequest(keys, (k) => queue.checks[k].mark)
  )
}

// A pencil write after a pending pen erase keeps the erase: alone, the server could ignore the pencil.
/** @param {Letter | undefined} old @param {string} letter @param {boolean} asPencil */
function mergeLetter(old, letter, asPencil) {
  if (!asPencil) return { pen: letter }
  if (old?.pen !== '') return { pencil: letter }
  return letter ? { pen: '', pencil: letter } : { pen: '' }
}

// The latest value wins. A write to a failed cell is a new decision: sendable at once, from a new base.
/** @param {Queue} queue @param {State} confirmed @param {string} key @param {string} letter @returns {Queue} */
export function enqueueLetter(queue, confirmed, key, letter, asPencil = false) {
  // A guess never overwrites a committed letter.
  if (asPencil && overlay(queue, confirmed).filled_cells[key]) return queue
  const old = queue.letters[key]
  const intent = {
    ...mergeLetter(old, letter, asPencil),
    base: !old || old.failed ? pairOf(confirmed, key) : old.base,
    seen: old?.seen ?? [],
    failed: old?.failed ?? false,
    held: false,
  }
  // A clear waits behind a pen letter, in case that letter is never saved.
  const checks = asPencil ? queue.checks : put(queue.checks, key, unmark(queue.checks[key]))
  return { ...queue, letters: put(queue.letters, key, intent), checks }
}

// The cells a Check may judge: not those whose letter has failed to save, which friends can't see.
/** @param {Queue} queue @param {string[]} keys */
export const checkableKeys = (queue, keys) => keys.filter((k) => !queue.letters[k]?.failed)

// Marks the `wrong` cells of `scope` and clears the rest; an empty `wrong` is a clear.
/** @param {Queue} queue @param {State} confirmed @param {string[]} scope @param {string[]} wrong @returns {Queue} */
export function enqueueCheck(queue, confirmed, scope, wrong) {
  const checks = { ...queue.checks }
  for (const key of scope) {
    const mark = wrong.includes(key)
    if (mark && queue.letters[key]?.failed) continue
    const old = checks[key]
    const owed = mark && old !== undefined && (!old.mark || old.owed)
    checks[key] = { mark, letter: mark ? penOf(queue, confirmed, key) : undefined, held: false, owed }
  }
  return { ...queue, checks }
}

// What may be sent now: one request per cell, and one batch for the checks of cells with no unsaved letter.
/** @param {Queue} before @param {State} confirmed @returns {{ queue: Queue, requests: Request[] }} */
export function nextRequests(before, confirmed) {
  const queue = dropOutdated(before, confirmed)
  const letters = { ...queue.letters }
  const busy = { ...queue.busy }
  /** @type {Request[]} */
  const requests = []
  for (const [key, intent] of Object.entries(letters)) {
    if (busy[key] || intent.held) continue
    const [request] = steps(intent, key)
    const pair = sentPair(request)
    letters[key] = { ...intent, seen: intent.seen.includes(pair) ? intent.seen : [...intent.seen, pair] }
    busy[key] = request
    requests.push(request)
  }
  const ready = Object.entries(queue.checks).filter(([k, c]) => !c.held && !busy[k] && !letters[k])
  if (ready.length) {
    const batch = {
      ...checkRequest(
        ready.map(([k]) => k),
        (k) => queue.checks[k].mark
      ),
      sent: Object.fromEntries(ready),
    }
    for (const k of batch.keys) busy[k] = batch
    requests.push(batch)
  }
  return { queue: { ...queue, letters, busy }, requests }
}

/** @template {{ held: boolean }} T @param {Record<string, T>} map @returns {Record<string, T>} */
const judgeHeld = (map) =>
  Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v.held ? { ...v, judging: true } : v]))

// Call as a retry round's read starts: only what had already failed by then may be judged by it.
/** @param {Queue} queue @returns {Queue} */
export const beginRead = (queue) => ({
  ...queue,
  letters: judgeHeld(queue.letters),
  checks: judgeHeld(queue.checks),
  stale: queue.stale && 'judging',
})

const wanted = (/** @type {Letter} */ intent) => `${intent.pen ?? ''}/${intent.pencil ?? ''}`

// What a read says about a failed letter: it landed, it may be sent, or someone else changed the cell.
/** @param {Letter} intent @param {State} state @param {string} key */
function verdict(intent, state, key) {
  const found = pairOf(state, key)
  if (shows(state, key, wanted(intent), intent.pen !== undefined)) return 'done'
  // Our letter under a mark is sent again, to remove the mark.
  return found === wanted(intent) || found === intent.base || intent.seen.includes(found) ? 'send' : 'conflict'
}

/** @param {Queue} queue @param {State} state @returns {{ queue: Queue, notices: Notice[] }} */
function finish(queue, state) {
  const dropped = Object.entries(queue.letters).some(([k, intent]) => wanted(intent) !== pairOf(state, k))
  return { queue: { ...queue, letters: {}, checks: {}, stale: undefined }, notices: dropped ? ['finished'] : [] }
}

// Settles a retry round with the state it read: releases, confirms or drops what `beginRead` tagged.
/** @param {Queue} queue @param {State} state @returns {{ queue: Queue, notices: Notice[] }} */
export function reconcile(queue, state) {
  if (state.completed_at) return finish(queue, state)
  let { letters, checks } = queue
  let conflict = false
  for (const [key, intent] of Object.entries(letters)) {
    if (!intent.judging) continue
    const found = verdict(intent, state, key)
    conflict ||= found === 'conflict'
    letters = put(letters, key, found === 'send' ? { ...intent, held: false, judging: false } : undefined)
  }
  for (const [key, check] of Object.entries(checks)) {
    if (check.judging) checks = put(checks, key, { mark: check.mark, held: false })
  }
  // A read due since before this one started has now been made.
  const stale = queue.stale === 'judging' ? undefined : queue.stale
  return { queue: { ...queue, letters, checks, stale }, notices: conflict ? ['overwritten'] : [] }
}

// A write was accepted over a cell that had changed meanwhile: only a read can tell what the server holds.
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

/** @param {Queue} queue */
export const hasPendingLetters = (queue) => Object.keys(queue.letters).length > 0

/** @param {Queue} queue */
export const hasPending = (queue) => hasPendingLetters(queue) || Object.keys(queue.checks).length > 0

// The cells to show as not saved yet.
/** @param {Queue} queue */
export const failedKeys = (queue) => Object.keys(queue.letters).filter((k) => queue.letters[k].failed)

/** @typedef {((filled: Record<string, string>) => boolean) | undefined} SolvedTest */

// The server holds every letter, they solve the board, and it is not stamped. `test` is unknown until the board
// has loaded.
/** @param {Queue} queue @param {State} confirmed @param {SolvedTest} test */
export const owesStamp = (queue, confirmed, test) =>
  confirmed.completed_at == null && !hasPendingLetters(queue) && Boolean(test?.(confirmed.filled_cells))

// Whether the stamp may be tried: it is owed, and no read is due.
/** @param {Queue} queue @param {State} confirmed @param {SolvedTest} test */
export const needsStamp = (queue, confirmed, test) => !needsRead(queue) && owesStamp(queue, confirmed, test)

// A read that is merely due keeps the solved state from opening, but doesn't take it back once `open`.
/** @param {Queue} queue @param {State} confirmed @param {SolvedTest} test */
export const isSolvedView = (queue, confirmed, test, open = false) =>
  confirmed.completed_at != null || (open ? owesStamp : needsStamp)(queue, confirmed, test)
