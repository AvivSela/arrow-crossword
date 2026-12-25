// What this browser knows about reveals, per session, so a reload keeps the marks and the finish message
// (ADR 0061). An entry means a letter was revealed; `cells` holds the ones revealed here, none when another
// player's reveal was only heard. Blocked storage means a reload forgets.
const PREFIX = 'solver:reveals:'
// Sessions are deleted after 90 idle days (ADR 0041).
const KEEP_MS = 90 * 24 * 60 * 60 * 1000

function read(key) {
  try {
    const { cells, seen } = JSON.parse(localStorage.getItem(key))
    return Array.isArray(cells) ? { cells: cells.filter((c) => typeof c === 'string'), seen } : null
  } catch {
    return null // nothing kept, unreadable, or storage blocked
  }
}

// Adds `cells` to the entry, merged with it since another tab may have added some, and restarts its period.
export function saveReveals(sessionId, cells = []) {
  const key = PREFIX + sessionId
  const all = new Set([...(read(key)?.cells ?? []), ...cells])
  try {
    localStorage.setItem(key, JSON.stringify({ cells: [...all], seen: Date.now() }))
  } catch {
    /* storage blocked */
  }
}

// The revealed cells, or null when nothing was revealed.
export function loadReveals(sessionId) {
  const entry = read(PREFIX + sessionId)
  return entry && new Set(entry.cells)
}

// A visit restarts an entry's period.
export function touchReveals(sessionId) {
  if (read(PREFIX + sessionId)) saveReveals(sessionId)
}

export function pruneReveals(now) {
  try {
    // Collected first: removing while iterating would skip keys.
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
    for (const key of keys) {
      if (!key.startsWith(PREFIX)) continue
      if (!(now - read(key)?.seen <= KEEP_MS)) localStorage.removeItem(key)
    }
  } catch {
    /* storage unavailable: nothing was kept */
  }
}
