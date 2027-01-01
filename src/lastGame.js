// @ts-check
// The last unfinished game started in this browser, so the site can offer a way back to it (ADR 0057).
// One entry: a new game replaces it. Only sessions.js writes it. Blocked storage means no link.
export const LAST_GAME_KEY = 'solver:last-game:v1'

// { boardId, sessionId, title }, or null.
/** @typedef {{ boardId: string, sessionId: string, title?: string }} Game */

/** @returns {Required<Game> | null} */
export function getLastGame() {
  try {
    const { boardId, sessionId, title } = JSON.parse(/** @type {string} */ (localStorage.getItem(LAST_GAME_KEY)))
    if (typeof boardId !== 'string' || typeof sessionId !== 'string') return null
    return { boardId, sessionId, title: typeof title === 'string' ? title.trim() : '' }
  } catch {
    return null // nothing kept, unreadable, or storage blocked
  }
}

/** @param {Game} game */
export function setLastGame(game) {
  try {
    localStorage.setItem(LAST_GAME_KEY, JSON.stringify(game))
  } catch {
    // storage blocked
  }
}

// Forgets the entry only if it is this game's. A link with this session's id under another board is "not found" too,
// while the game still exists.
/** @param {Game} game */
export function clearLastGame({ boardId, sessionId }) {
  const last = getLastGame()
  if (last?.sessionId !== sessionId || last.boardId !== boardId) return
  try {
    localStorage.removeItem(LAST_GAME_KEY)
  } catch {
    // storage blocked
  }
}

/** @param {Game} game */
export const gamePath = ({ boardId, sessionId }) => `/b/${boardId}/s#${sessionId}`
