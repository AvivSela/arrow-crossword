// @ts-check
// Saves one draft: debounced and guarded by `updated_at` (optimistic concurrency, design §4.5). Zero rows updated
// means the row changed elsewhere, so autosave stops until the author reloads or overwrites. Every change is also
// mirrored to the browser copy, a safety net for failed saves and closed tabs. No React and no Supabase here: the
// transport and the copy's storage are injected. Each editor of a board has its own controller (useDraftAutosave.js).

import { sameValue, toRow } from '../../boardDrafts'
import { hasVisibleText } from '../../clueBankRules'
import { hasPendingText } from '../../localDrafts'
import { isPermanentWrite } from '../../supabaseErrors.js'
import { saveRejectedDetail } from './messages'

const SAVE_DELAY = 1500
const RETRY_BASE = 2000
const RETRY_MAX = 30000

/**
 * @typedef {'saved' | 'saving' | 'retrying' | 'error' | 'conflict' | 'deleted'} Status
 * @typedef {{ draft: any, status: Status, detail: object | null, noCopy: boolean, sessionRejected: boolean,
 *   overwriteFailed: boolean }} View
 * @typedef {{ data?: any, error?: any, status?: number }} Reply
 * @typedef {{ save: (patch: object, base: string) => PromiseLike<Reply>, reread: () => PromiseLike<Reply>,
 *   readStamp: () => PromiseLike<Reply> }} Transport
 * @typedef {{ keep: (draft: any, dirty: boolean, base: string, conflict: boolean) => boolean,
 *   removeConflict: () => void }} Storage
 * @typedef {{ id: string, updatedAt: string, draft: any, transport: Transport, storage: Storage,
 *   onState: (view: View) => void, onAccepted: () => void }} Options
 */

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms))

// Per board id, shared by editor instances: the last save of a closing editor, which the next load waits for
// so it doesn't read a row that is about to change; and the editor that may still write the draft (none
// while a board is loading).
const closing = new Map()
const owner = new Map()

/**
 * A load of board `id` starts: from here on, a closed editor's late clue-bank save is dropped, not raced.
 * Returns the closing editor's last save, to wait for.
 * @param {string} id
 */
export function releaseBoard(id) {
  owner.delete(id)
  return closing.get(id)
}

/** @param {any} draft @returns {View} */
export const initialView = (draft) => ({
  draft,
  status: 'saved',
  detail: null,
  noCopy: false,
  sessionRejected: false,
  overwriteFailed: false,
})

// True when the row already holds everything a save would write.
/** @type {(row: any, draft: any) => boolean} */
const holds = (row, draft) => Object.entries(toRow(draft)).every(([column, value]) => sameValue(row[column], value))

/** @param {Options} options */
function controller({ id, updatedAt, draft, transport, storage, onState, onAccepted }) {
  return {
    id,
    transport,
    storage,
    onState,
    onAccepted,
    view: initialView(draft),
    draftRef: { current: draft },
    closed: { current: false }, // the editor is closed: no more retries or debounce
    halted: { current: false }, // conflict: no autosave until the author decides
    loadedAt: updatedAt,
    timer: /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined),
    inFlight: false,
    failures: 0,
    dirty: false,
    gone: false, // the board was deleted elsewhere: nothing can be saved or kept
  }
}

/** @typedef {ReturnType<typeof controller>} Controller */

// Told only when something changed.
/** @type {(c: Controller, patch: Partial<View>) => void} */
function show(c, patch) {
  const keys = /** @type {(keyof View)[]} */ (Object.keys(patch))
  if (keys.every((key) => Object.is(c.view[key], patch[key]))) return
  c.view = { ...c.view, ...patch }
  c.onState(c.view)
}

// Mirrors the draft to the browser copy; a tab in conflict writes to its own copy.
/** @type {(c: Controller, dirty: boolean) => void} */
function keep(c, dirty) {
  if (c.gone) return
  show(c, { noCopy: !c.storage.keep(c.draftRef.current, dirty, c.loadedAt, c.halted.current) })
}

/** @param {Controller} c */
function markGone(c) {
  c.gone = true
  c.halted.current = true
  clearTimeout(c.timer)
  show(c, { noCopy: false, status: 'deleted' })
}

// Only one save is ever scheduled: a timer left running would save again, even after the editor closed.
/** @type {(c: Controller, delay: number) => void} */
function arm(c, delay) {
  clearTimeout(c.timer)
  c.timer = setTimeout(() => save(c), delay)
}

// The server refused it (e.g. empty title): wait for the next edit. Anything else may pass later: keep retrying.
/** @type {(c: Controller, reply: Reply) => void} */
function failed(c, reply) {
  if (isPermanentWrite(/** @type {{ error: any, status: any }} */ (reply))) {
    c.failures = 0
    show(c, { detail: saveRejectedDetail(reply.error), status: 'error' })
    return
  }
  c.failures += 1
  show(c, { status: 'retrying' })
  if (c.closed.current) return // the local copy is offered for restore on return
  arm(c, Math.min(RETRY_BASE * 2 ** (c.failures - 1), RETRY_MAX))
}

// Zero rows, and the row doesn't hold what was sent: it was changed elsewhere, or deleted.
/** @type {(c: Controller, now: Reply) => void} */
function overtaken(c, now) {
  c.halted.current = true
  keep(c, true)
  if (!now.data && !now.error) markGone(c)
  else show(c, { status: 'conflict' })
}

/** @type {(c: Controller, sent: any, saved: { updated_at: string }) => void} */
function accepted(c, sent, saved) {
  c.failures = 0
  c.onAccepted()
  c.loadedAt = saved.updated_at
  const edited = c.draftRef.current !== sent // while saving
  c.dirty = edited
  // Stays offered for restore while it holds anything the row doesn't, such as a clue not yet in the bank.
  keep(c, edited || hasPendingText(sent))
  show(c, { status: edited ? 'saving' : 'saved' })
  if (edited && !c.closed.current) arm(c, SAVE_DELAY)
}

// A network or server failure says nothing about the session: only an accepted save clears the warning.
/** @type {(c: Controller, reply: Reply) => void} */
function noteSession(c, reply) {
  if (reply.status === 401) show(c, { sessionRejected: true })
  else if (!reply.error) show(c, { sessionRejected: false })
}

// The row a save left behind, or null when nothing of it is there. A save whose reply was lost with the page can land
// after the next load read the row: zero rows, yet nothing to overwrite.
/** @type {(reply: Reply, now: Reply | null, sent: any) => { updated_at: string } | null} */
const savedRow = (reply, now, sent) => reply.data?.[0] ?? (now?.data && holds(now.data, sent) ? now.data : null)

/** @param {Controller} c */
async function save(c) {
  clearTimeout(c.timer)
  if (c.inFlight || c.halted.current) return
  const sent = c.draftRef.current
  // Not sent: the database would refuse it with a message the author can't read. The next edit saves again.
  if (!hasVisibleText(sent.title)) {
    show(c, { detail: { key: 'titleRequired' }, status: 'error' })
    return
  }
  c.inFlight = true
  show(c, { status: 'saving' })
  const reply = await c.transport.save(toRow(sent), c.loadedAt)
  const { data, error } = reply
  // Zero rows from a guarded save: the row as it is now. `data` is null without an `error` when the board is gone.
  const now = !error && !data?.length ? await c.transport.reread() : null
  c.inFlight = false
  const saved = savedRow(reply, now, sent)
  noteSession(c, reply)
  if (c.halted.current) return // an older local copy was restored meanwhile: the author decides what to save

  if (error) failed(c, reply)
  else if (!saved) overtaken(c, /** @type {Reply} */ (now))
  else accepted(c, sent, saved)
}

// As the editor closes: wait out a save in flight, then try once to send what is left.
/** @param {Controller} c */
async function sendRest(c) {
  while (c.inFlight) await sleep(50)
  if (c.dirty) await save(c)
}

// `revive` puts archived bank entries that the draft holds again back in the bank. Returns false when dropped.
/** @type {(c: Controller, next: any, revive: (placements: any[]) => void) => false | undefined} */
function change(c, next, revive) {
  // A clue can finish saving to the bank after this editor closed; a newer editor of the board wins.
  if (owner.get(c.id) !== c.closed) return false
  c.draftRef.current = next
  revive(next.placements)
  c.dirty = true
  show(c, { draft: next })
  keep(c, true)
  if (c.halted.current) return
  show(c, { status: c.view.status === 'retrying' ? 'retrying' : 'saving' })
  if (c.closed.current) closing.set(c.id, sendRest(c))
  else arm(c, SAVE_DELAY)
}

// Resolves true once nothing is left unsaved. Cancels the debounce, waits out an in-flight
// save, and saves again if the draft changed meanwhile.
/** @param {Controller} c */
async function flush(c) {
  for (let i = 0; i < 5; i++) {
    clearTimeout(c.timer)
    while (c.inFlight) await sleep(50)
    if (c.halted.current) return false
    if (!c.dirty) return true
    await save(c)
    if (c.failures) return false // leave the retry to its backoff
  }
  return !c.dirty && !c.halted.current
}

// Resolves true once the edits are on their way over the row as it is now.
/** @param {Controller} c */
async function overwrite(c) {
  const { data, error } = await c.transport.readStamp()
  if (!error && !data) {
    markGone(c) // deleted after the warning appeared
    return false
  }
  show(c, { overwriteFailed: !!error })
  if (error) return false
  c.loadedAt = data.updated_at
  c.halted.current = false
  // Until this save lands the edits stay in the shared copy; the conflict copy is no longer needed.
  keep(c, true)
  c.storage.removeConflict()
  save(c)
  return true
}

// The row moved on since the restored copy was made: no autosave until the author decides.
/** @type {(c: Controller, base: string) => void} */
function holdAt(c, base) {
  c.halted.current = true
  c.loadedAt = base
  show(c, { status: 'conflict' })
}

/** @param {Options} options */
export function createDraftAutosave(options) {
  const c = controller(options)
  return {
    draftRef: c.draftRef,
    closed: c.closed,
    halted: c.halted,
    change: (/** @type {any} */ next, /** @type {(placements: any[]) => void} */ revive) => change(c, next, revive),
    flush: () => flush(c),
    overwrite: () => overwrite(c),
    holdAt: (/** @type {string} */ base) => holdAt(c, base),
    online() {
      if (c.dirty && !c.halted.current && !c.inFlight) save(c)
    },
    // sendRest, not save: with a save in flight, the newer edits go as soon as it returns.
    hidden() {
      sendRest(c)
    },
    open() {
      c.closed.current = false
      owner.set(c.id, c.closed)
    },
    close() {
      c.closed.current = true
      clearTimeout(c.timer)
      closing.set(c.id, sendRest(c)) // don't drop an edit still waiting out the debounce
    },
  }
}
