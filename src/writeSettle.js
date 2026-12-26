// @ts-check
// What happens to the solver's write queue while requests are out, and when they end.

import {
  applyWrite,
  put,
  cellRequest,
  checkRequest,
  pairOf,
  sentPair,
  marked,
  cellOf,
  shows,
  isPenRpc,
  isRevealed,
} from './solverState.js'

/** @typedef {import('./solverState.js').State} State */
/** @typedef {import('./solverState.js').Request} Request */
/** @typedef {{ pen?: string, pencil?: string, base: string, seen: string[], failed: boolean, held: boolean, judging?: boolean, local?: boolean, restored?: boolean, reveal?: boolean }} Letter */
/** @typedef {{ mark: boolean, letter?: string, held: boolean, judging?: boolean, owed?: boolean }} Check */
/** @typedef {{ letters: Record<string, Letter>, checks: Record<string, Check>, busy: Record<string, Request>, crossed: Record<string, boolean>, saved?: Request[], stale?: 'due' | 'judging' }} Queue */
/** @typedef {'rejected' | 'overwritten' | 'finished' | 'checkFailed'} Notice */
/** @typedef {'ok' | 'transient' | 'permanent' | 'locked'} Outcome */

// What is left of a check intent once a letter takes the cell over, or fails: a clear stays, and so does the
// one a mark had replaced (the older mark may still be on the server). Any other mark goes.
/** @param {Check | undefined} check @returns {Check | undefined} */
export function unmark(check) {
  if (!check?.mark) return check
  return check.owed ? { mark: false, held: false } : undefined
}

// The pen letter the player sees in a cell: ours while one is still to be saved.
export const penOf = (/** @type {Queue} */ queue, /** @type {State} */ confirmed, /** @type {string} */ key) =>
  queue.letters[key]?.pen ?? confirmed.filled_cells[key] ?? ''

// A mark judges one letter: it stands only while the cell shows that letter. A clear always stands.
/** @param {Queue} queue @param {State} confirmed @param {string} key */
export const stands = (queue, confirmed, key) =>
  !queue.checks[key].mark || queue.checks[key].letter === penOf(queue, confirmed, key)

// Drops, silently, the unsent marks whose letter has changed to someone else's. An owed clear stays.
/** @param {Queue} queue @param {State} confirmed @returns {Queue} */
export function dropOutdated(queue, confirmed) {
  let { checks } = queue
  for (const [key, check] of Object.entries(queue.checks)) {
    const sent = queue.busy[key]?.sent?.[key] === check
    if (!sent && !stands(queue, confirmed, key)) checks = put(checks, key, unmark(check))
  }
  return checks === queue.checks ? queue : { ...queue, checks }
}

// The requests an intent stands for, in order: a pen write goes before the pencil that follows it.
/** @param {Letter} intent @param {string} key @returns {Request[]} */
export const steps = ({ pen, pencil, reveal }, key) => [
  ...(pen === undefined ? [] : [cellRequest(reveal ? 'reveal_cell' : 'set_cell', key, pen)]),
  ...(pencil === undefined ? [] : [cellRequest('set_pencil_cell', key, pencil)]),
]

/** @param {Letter} intent @returns {Letter | undefined} */
const afterFirstStep = ({ pen, pencil, ...rest }) =>
  pen !== undefined && pencil !== undefined ? { ...rest, pencil } : undefined

// A write saved during a read is not re-applied to a cell that a newer state has changed since. That state may
// predate the write, so another read is due, even if the one out fails.
/** @param {Queue} queue @param {(key: string) => boolean} changed @returns {Queue} */
function unsave(queue, changed) {
  if (!queue.saved?.some((write) => write.keys.some(changed))) return queue
  const saved = queue.saved.flatMap((write) => without(write, write.keys.filter(changed)) ?? [])
  return { ...queue, saved, stale: 'due' }
}

// Call for every newer state applied to `confirmed`: notes the requests it arrived under, as `crossed`, and
// whether it changed their cell.
/** @param {Queue} queue @param {State} before @param {State} after @returns {Queue} */
export function observe(queue, before, after) {
  const changed = (/** @type {string} */ k) => cellOf(before, k) !== cellOf(after, k)
  const next = unsave(queue, changed)
  const out = Object.keys(next.busy)
  if (!out.length) return next
  const crossed = { ...next.crossed }
  for (const k of out) crossed[k] ||= changed(k)
  return { ...next, crossed }
}

/** @param {Letter} intent @param {State} confirmed @param {Request} request @param {Outcome} outcome @returns {{ intent?: Letter, notice?: Notice }} */
function settledLetter(intent, confirmed, request, outcome) {
  const key = request.keys[0]
  if (outcome === 'transient') return { intent: { ...intent, failed: true, held: true } }
  const [step] = steps(intent, key)
  // False when the player has written something else since the request left.
  const current = step.rpc === request.rpc && step.args.p_letter === request.args.p_letter
  // Another player's reveal holds the cell: the letter is given up, as one a friend typed over.
  if (outcome === 'locked') return current ? {} : { intent }
  if (outcome === 'permanent') {
    if (!current) return { intent, notice: 'rejected' }
    // A pencil waiting behind a rejected erase is still worth trying if there is no pen letter in its way.
    return { intent: confirmed.filled_cells[key] ? undefined : afterFirstStep(intent), notice: 'rejected' }
  }
  // The RPCs return void: a finished session accepts the call and ignores it.
  if (confirmed.completed_at && pairOf(confirmed, key) !== sentPair(request)) return { notice: 'finished' }
  return { intent: current ? afterFirstStep(intent) : intent }
}

/** @param {Check | undefined} now @param {Check} sent @param {Outcome} outcome @returns {Check | undefined} */
function settledCheck(now, sent, outcome) {
  // A failed mark leaves a clear to make if it may have landed, or if an older mark it had replaced may have.
  if (sent.mark && (outcome === 'transient' || (outcome === 'permanent' && sent.owed))) {
    if (!now || now === sent) return { mark: false, held: outcome === 'transient' }
    // A newer decision stands; a newer mark has to remember the clear in case it is dropped.
    return now.mark ? { ...now, owed: true } : now
  }
  if (now !== sent) return now
  return outcome === 'transient' ? { ...sent, held: true } : undefined
}

// A re-check of a mark the server already holds for this letter: its failure loses nothing, and a clear would
// erase the shared mark.
/** @param {State} confirmed @param {string} key @param {Check} sent */
const alreadyShared = (confirmed, key, sent) =>
  sent.mark && !sent.owed && marked(confirmed, key) && confirmed.filled_cells[key] === sent.letter

/** @param {Queue} queue @param {State} confirmed @param {Request} request @param {Outcome} outcome @returns {{ queue: Queue, notices: Notice[] }} */
function settleChecks(queue, confirmed, request, outcome) {
  const sent = Object.entries(request.sent ?? {})
  // A finished game takes no more checks: nothing to retry or report.
  const over = confirmed.completed_at != null
  let { checks } = queue
  let lost = false
  for (const [key, check] of sent) {
    const kept = outcome !== 'ok' && alreadyShared(confirmed, key, check)
    const left = kept ? (checks[key] === check ? undefined : checks[key]) : settledCheck(checks[key], check, outcome)
    checks = put(checks, key, over ? undefined : left)
    lost ||= !over && outcome !== 'ok' && check.mark && !kept
  }
  return { queue: { ...queue, checks }, notices: lost ? ['checkFailed'] : [] }
}

// A saved pen letter took the cell's mark with it; after a failure no mark waits behind the letter.
/** @param {Check | undefined} check @param {Request} request @param {Outcome} outcome */
function checkAfterLetter(check, request, outcome) {
  if (outcome !== 'ok') return unmark(check)
  if (!isPenRpc(request.rpc)) return check
  return check?.mark ? { ...check, owed: false } : undefined
}

// A confirmed write is where the cell's later intent now starts from: older values are no longer ours.
/** @param {Letter | undefined} intent @param {Outcome} outcome @param {string} landed */
const rebase = (intent, outcome, landed) =>
  intent && outcome === 'ok' ? { ...intent, base: landed, seen: [] } : intent

/** @param {Queue} queue @param {State} confirmed @param {Request} request @param {Outcome} outcome @param {string} landed @returns {{ queue: Queue, notices: Notice[] }} */
function settleLetter(queue, confirmed, request, outcome, landed) {
  const key = request.keys[0]
  if (!queue.letters[key]) return { queue, notices: [] }
  const { intent, notice } = settledLetter(queue.letters[key], confirmed, request, outcome)
  /** @type {Notice[]} */
  const notices = notice ? [notice] : []
  if (outcome !== 'ok' && !confirmed.completed_at && queue.checks[key]?.mark) notices.push('checkFailed')
  const checks = put(queue.checks, key, checkAfterLetter(queue.checks[key], request, outcome))
  return { queue: { ...queue, letters: put(queue.letters, key, rebase(intent, outcome, landed)), checks }, notices }
}

// What is left of a request without the `moved` cells, which a state has changed since it left: which write came
// last is unknown there.
/** @param {Request} request @param {string[]} moved @returns {Request | undefined} */
function without(request, moved) {
  if (!moved.length) return request
  if (request.rpc !== 'set_checked_cells') return undefined
  const still = request.keys.filter((k) => !moved.includes(k))
  return checkRequest(still, (k) => request.args.p_keys.includes(k))
}

// Whether `state` already shows what the request did to the cell.
/** @param {State} state @param {Request} request @param {string} key */
function reflects(state, request, key) {
  if (request.rpc === 'set_checked_cells') return marked(state, key) === request.args.p_keys.includes(key)
  if (request.rpc === 'reveal_cell' && !isRevealed(state, key)) return false
  return shows(state, key, sentPair(request), isPenRpc(request.rpc))
}

/** A copy of `map` without `keys`. @template T @param {Record<string, T>} map @param {string[]} keys */
function omit(map, keys) {
  const next = { ...map }
  for (const k of keys) delete next[k]
  return next
}

// The end of a request. A success is folded into `confirmed`, so it shows even with Realtime down.
/** @param {Queue} queue @param {State} confirmed @param {Request} request @param {Outcome} outcome @returns {{ queue: Queue, confirmed: State, notices: Notice[] }} */
export function settle(queue, confirmed, request, outcome) {
  if (queue.busy[request.keys[0]] !== request) return { queue, confirmed, notices: [] }
  const crossed = request.keys.filter((k) => k in queue.crossed)
  const moved = crossed.filter((k) => queue.crossed[k])
  const folded = outcome === 'ok' ? without(request, moved) : undefined
  const next = folded ? applyWrite(confirmed, folded) : confirmed
  // A newer state that doesn't show the write may predate it, or follow it and a later change: only a read tells.
  const unsure = outcome === 'ok' && !next.completed_at && crossed.some((k) => !reflects(confirmed, request, k))
  const rest = {
    ...queue,
    busy: omit(queue.busy, request.keys),
    crossed: omit(queue.crossed, request.keys),
    saved: folded ? queue.saved?.concat(folded) : queue.saved,
    // A locked cell means the shown state lacks a reveal, and no broadcast may come: read it.
    stale: unsure || outcome === 'locked' ? /** @type {const} */ ('due') : queue.stale,
  }
  if (request.rpc === 'set_checked_cells')
    return { ...settleChecks(rest, confirmed, request, outcome), confirmed: next }
  const landed = moved.length ? sentPair(request) : pairOf(next, request.keys[0])
  return { ...settleLetter(rest, confirmed, request, outcome, landed), confirmed: next }
}
