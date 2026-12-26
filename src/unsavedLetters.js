// @ts-check
// Letters the server has not confirmed yet, kept per session in this browser so a reload does not lose them
// (ADR 0062). Blocked storage means a reload forgets.

/** @typedef {import('./writeSettle.js').Letter} Letter */
/** @typedef {Pick<Letter, 'pen' | 'pencil' | 'base' | 'seen' | 'reveal'>} Kept */

const PREFIX = 'solver:unsaved:'
// Sessions are deleted after 90 idle days (ADR 0041).
const KEEP_MS = 90 * 24 * 60 * 60 * 1000

/** @param {Kept} intent */
const pack = ({ pen, pencil, base, seen, reveal }) => JSON.stringify({ pen, pencil, base, seen, reveal })

const isLetter = (/** @type {unknown} */ v) => v === undefined || typeof v === 'string'

/** @param {any} v @returns {v is Kept} */
const isKept = (v) =>
  typeof v?.base === 'string' &&
  Array.isArray(v.seen) &&
  isLetter(v.pen) &&
  isLetter(v.pencil) &&
  (v.pen ?? v.pencil) !== undefined &&
  (v.reveal === undefined || v.reveal === true)

/** @param {string} key @returns {{ cells: Record<string, Kept>, saved: number } | null} */
function read(key) {
  try {
    const { cells, saved } = JSON.parse(localStorage.getItem(key) ?? 'null')
    return { cells: Object.fromEntries(Object.entries(cells).filter(([, v]) => isKept(v))), saved }
  } catch {
    return null // nothing kept, unreadable, or storage blocked
  }
}

// One writer's view of the entry. Another tab on the session shares it, so only the cells this writer changed
// are written, and only those still holding its value are removed.
/** @param {string} sessionId */
export function unsavedLetters(sessionId) {
  const key = PREFIX + sessionId
  /** @type {Record<string, string>} what this writer last loaded or stored, per cell */
  const mine = {}

  return {
    // The kept letters as writes that have failed, so a read judges them before they are sent; null when none.
    /** @returns {Record<string, Letter> | null} */
    load() {
      const found = Object.entries(read(key)?.cells ?? {})
      for (const [cell, kept] of found) mine[cell] = pack(kept)
      return found.length
        ? Object.fromEntries(found.map(([cell, kept]) => [cell, { ...kept, failed: true, held: true, restored: true }]))
        : null
    },
    /** Call with every pending letter after a change. @param {Record<string, Letter>} letters */
    save(letters) {
      const changed = [...new Set([...Object.keys(mine), ...Object.keys(letters)])].filter(
        (cell) => (letters[cell] && pack(letters[cell])) !== mine[cell]
      )
      if (!changed.length) return
      const cells = read(key)?.cells ?? {}
      for (const cell of changed) {
        if (letters[cell]) {
          mine[cell] = pack(letters[cell])
          cells[cell] = JSON.parse(mine[cell])
        } else {
          if (cells[cell] && pack(cells[cell]) === mine[cell]) delete cells[cell]
          delete mine[cell]
        }
      }
      try {
        if (Object.keys(cells).length) localStorage.setItem(key, JSON.stringify({ cells, saved: Date.now() }))
        else localStorage.removeItem(key)
      } catch {
        /* storage blocked or full */
      }
    },
  }
}

/** @param {number} now */
export function pruneUnsaved(now) {
  try {
    // Collected first: removing while iterating would skip keys.
    const keys = Array.from({ length: localStorage.length }, (_, i) => /** @type {string} */ (localStorage.key(i)))
    for (const key of keys) {
      if (!key.startsWith(PREFIX)) continue
      if (!(now - /** @type {number} */ (read(key)?.saved) <= KEEP_MS)) localStorage.removeItem(key)
    }
  } catch {
    /* storage unavailable: nothing was kept */
  }
}
