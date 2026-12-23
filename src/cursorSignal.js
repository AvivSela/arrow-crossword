// @ts-check
// Where each player's cursor is. Sent as a `cursor` broadcast by their browsers, so it is checked on arrival.

import { isCellKey } from './flashKeys'
import { initial, MAX_PLAYERS } from './playerIdentity'

// At most five cursor messages a second from one player (ADR 0058).
export const CURSOR_MS = 200

/**
 * @param {any} payload
 * @returns {{ clientId: string, key: string | null } | null} null if the payload is not a cursor
 */
export function readCursor(payload) {
  const clientId = payload?.clientId
  const key = payload?.key
  if (typeof clientId !== 'string' || !clientId || clientId.length > 64) return null
  return key === null || isCellKey(key) ? { clientId, key } : null
}

/**
 * The cursors (clientId -> cell key) with one change; a null key removes it. The oldest goes when there are too many.
 * @param {Map<string, string>} cursors
 * @param {{ clientId: string, key: string | null }} cursor
 */
export function withCursor(cursors, { clientId, key }) {
  // A repeat (sent again for a newcomer) is the same map, so nothing renders again.
  if ((cursors.get(clientId) ?? null) === key) return cursors
  const next = new Map(cursors)
  next.delete(clientId)
  if (key !== null) next.set(clientId, key)
  const oldest = next.keys().next()
  if (next.size > MAX_PLAYERS && !oldest.done) next.delete(oldest.value)
  return next
}

/**
 * Who of `others` is on which cell, as `Grid` draws them: cell key -> players.
 * @param {{ clientId: string, name: string }[]} others
 * @param {Map<string, string>} cursors
 * @param {Map<string, string>} slots colours by clientId (`pickSlots`)
 */
export function peersByCell(others, cursors, slots) {
  const cells = new Map()
  for (const { clientId, name } of others) {
    const key = cursors.get(clientId)
    if (!key) continue
    const player = { clientId, name, mark: initial(name), slot: slots.get(clientId) }
    cells.set(key, [...(cells.get(key) ?? []), player])
  }
  return cells
}

/**
 * Runs `fn` at once, then at most once every `ms`: calls inside that time end in one run when it is up.
 * @param {() => void} fn
 * @param {number} ms
 */
export function throttle(fn, ms) {
  let last = -Infinity
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  const run = () => {
    timer = undefined
    last = Date.now()
    fn()
  }
  const call = () => {
    if (timer !== undefined) return
    const wait = last + ms - Date.now()
    if (wait <= 0) run()
    else timer = setTimeout(run, wait)
  }
  call.cancel = () => {
    clearTimeout(timer)
    timer = undefined
  }
  return call
}
