// @ts-check
import { useCallback, useState } from 'react'
import { supabase } from './supabaseClient'
import { gamePath, setLastGame } from './lastGame'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'

/** @import { Game } from './lastGame.js' */

/** @typedef {'startThrottled' | 'startFailed'} StartFailure */
/** @typedef {{ id: string, failure?: undefined } | { id?: undefined, failure: StartFailure }} Created */

// crypto.randomUUID needs a secure context, so it is missing on a dev server opened over http by LAN IP.
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  return formatUuid(crypto.getRandomValues(new Uint8Array(16)))
}

function formatUuid(/** @type {Uint8Array} */ b) {
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// The id of the game that follows a finished one (ADR 0063): the same for everyone who holds the finished game's
// link, and no way back from it. Null without crypto.subtle (plain http, as on a LAN dev server).
async function nextSessionId(/** @type {string} */ sessionId) {
  if (!crypto.subtle) return null
  const bytes = new TextEncoder().encode(`play-again:${sessionId.toLowerCase()}`)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return formatUuid(new Uint8Array(hash, 0, 16))
}

// The only place a session row is created (the solver page never upserts).
// Returns { id }, or { failure } when the insert failed: the copy key under `board` that says why.
/** @param {string} boardId @returns {Promise<Created>} */
async function createSession(boardId, id = uuid()) {
  const { error, status } = await supabase.from('solver_sessions').insert({ id, board_id: boardId, filled_cells: {} })
  if (!error) return { id }
  return { failure: status === 429 ? 'startThrottled' : 'startFailed' }
}

// How many already finished games "Play again" passes over before it gives up and starts a game of its own.
const MAX_ROUNDS = 20

// Whoever asks first creates the next game; the primary key refuses the others, also when simultaneous, and they
// join it. A finished one, or one made on another board, is passed over for the one after it.
/** @param {string} boardId @param {string} previousId @returns {Promise<Created>} */
async function createNextSession(boardId, previousId) {
  /** @type {string | null} */
  let id = previousId
  for (let round = 0; round < MAX_ROUNDS; round++) {
    id = await nextSessionId(id)
    if (!id) break
    const created = await createSession(boardId, id)
    if (!created.failure) return created
    // Refused: join the game if it is there, whatever the reason was.
    const { data } = await supabase.rpc('get_session', { p_session_id: id }).maybeSingle()
    if (!data) return created
    if (data.board_id === boardId && !data.completed_at) return { id }
  }
  return createSession(boardId)
}

// `starting` stays true after success, so the button can't double-fire while the route changes. `failed` is a copy
// key or null. `title`: for the remembered game (ADR 0057). `previousId`, a finished game: all share its next one.
/**
 * @param {string | undefined} boardId unset only while the start buttons are disabled
 * @param {string} [title]
 * @param {string} [previousId]
 */
export function useStartSession(boardId, title, previousId) {
  const navigate = useNavigateWhileMounted()
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(/** @type {StartFailure | null} */ (null))

  // { invite: true } opens the game on its invite step. `start` is also a click handler, so it may get an event.
  const start = useCallback(
    /** @param {Partial<import('react').SyntheticEvent> & { invite?: boolean }} [options] */
    async (options) => {
      setStarting(true)
      setFailed(null)
      const { id, failure } = await (previousId
        ? createNextSession(/** @type {string} */ (boardId), previousId)
        : createSession(/** @type {string} */ (boardId)))
      if (failure) {
        setStarting(false)
        setFailed(failure)
        return
      }
      const game = /** @type {Game} */ ({ boardId, sessionId: id, title })
      // A game the visitor left before seeing does not replace the one they were playing.
      const state = options?.invite === true ? { state: { invite: true } } : undefined
      if (navigate(gamePath(game), state)) setLastGame(game)
    },
    [boardId, title, previousId, navigate]
  )

  return { start, starting, failed }
}

/** @typedef {ReturnType<typeof useStartSession>} StartSession */
