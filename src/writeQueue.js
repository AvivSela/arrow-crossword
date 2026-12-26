// @ts-check
// The solver's unconfirmed writes, as data and pure transitions; src/sessionWriter.js drives them, with timers
// and a transport. The server mirror is in solverState.js, the end of a request in writeSettle.js,
// the reads of a retry round in writeReads.js.

import { applyWrite, put, checkRequest, pairOf, sentPair } from './solverState.js'
import { dropOutdated, observe, penOf, settle, stands, steps, unmark } from './writeSettle.js'
import { lostLetter, needsRead, wanted } from './writeReads.js'

export { applyWrite, observe, settle }
export { abandonRead, beginRead, disagrees, needsRead, needsRetry, reconcile, replay } from './writeReads.js'

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./solverState.js').Request} Request */
/** @typedef {import('./writeSettle.js').Letter} Letter */
/** @typedef {import('./writeSettle.js').Queue} Queue */
/** @typedef {import('./writeSettle.js').Notice} Notice */
/** @typedef {import('./writeReads.js').Lost} Lost */

/** @returns {Queue} */
export const emptyQueue = () => ({ letters: {}, checks: {}, busy: {}, crossed: {} })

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
/** @param {Letter | undefined} old @param {string} letter @param {boolean} asPencil @param {boolean} reveal */
function mergeLetter(old, letter, asPencil, reveal) {
  if (!asPencil) return reveal ? { pen: letter, reveal } : { pen: letter }
  if (old?.pen !== '') return { pencil: letter }
  return letter ? { pen: '', pencil: letter } : { pen: '' }
}

// The latest value wins. A write to a failed cell is a new decision: sendable at once, from a new base.
// A `local` letter is shown but not sent until `shareLetters`: it may yet move to another cell.
/** @param {Queue} queue @param {State} confirmed @param {string} key @param {string} letter @returns {Queue} */
export function enqueueLetter(queue, confirmed, key, letter, asPencil = false, local = false, reveal = false) {
  // A guess never overwrites a committed letter.
  if (asPencil && overlay(queue, confirmed).filled_cells[key]) return queue
  const old = queue.letters[key]
  // Erasing a letter nobody was sent leaves nothing to tell, and a friend may have written there since.
  if (!letter && old?.local && !old.seen.length && old.base === '/')
    return { ...queue, letters: put(queue.letters, key, undefined) }
  const intent = {
    ...mergeLetter(old, letter, asPencil, reveal),
    base: !old || old.failed ? pairOf(confirmed, key) : old.base,
    seen: old?.seen ?? [],
    failed: old?.failed ?? false,
    held: false,
    ...(local && { local }),
  }
  // A clear waits behind a pen letter, in case that letter is never saved.
  const checks = asPencil ? queue.checks : put(queue.checks, key, unmark(queue.checks[key]))
  return { ...queue, letters: put(queue.letters, key, intent), checks }
}

// Lets every `local` letter be sent. One whose cell a friend has changed meanwhile gives way to theirs. The same
// queue if there is none.
/** @param {Queue} queue @param {State} confirmed @returns {{ queue: Queue, notices: Notice[], lost: Lost[] }} */
export function shareLetters(queue, confirmed) {
  let { letters } = queue
  /** @type {Lost[]} */
  const lost = []
  for (const [key, intent] of Object.entries(letters)) {
    if (!intent.local) continue
    const found = pairOf(confirmed, key)
    const ours = found === intent.base || intent.seen.includes(found)
    // A friend who wrote the very same letter cost the player nothing.
    if (!ours && found !== wanted(intent)) lost.push(lostLetter(key, intent))
    letters = put(letters, key, ours ? { ...intent, local: false } : undefined)
  }
  return {
    queue: letters === queue.letters ? queue : { ...queue, letters },
    notices: lost.length ? ['overwritten'] : [],
    lost,
  }
}

// The cells a Check may judge: not those whose letter has failed to save, which friends can't see.
/** @param {Queue} queue @param {string[]} keys */
export const checkableKeys = (queue, keys) => keys.filter((k) => !queue.letters[k]?.failed)

// The cells with a letter not yet saved (queued, in flight or failed): friends may not see it yet.
/** @param {Queue} queue @param {string[]} keys */
export const unsavedKeys = (queue, keys) => keys.filter((k) => queue.letters[k])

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
    if (busy[key] || intent.held || intent.local) continue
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
