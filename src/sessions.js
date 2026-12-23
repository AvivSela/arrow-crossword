import { useCallback, useState } from 'react'
import { supabase } from './supabaseClient'
import { gamePath, setLastGame } from './lastGame'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'

// crypto.randomUUID only exists in secure contexts (HTTPS/localhost), so it's
// undefined when the dev server is opened over http by LAN IP. getRandomValues
// works everywhere.
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// The only place a session row is created (the solver page never upserts).
// Returns { id }, or { failure } when the insert failed: the copy key under `board` that says why.
async function createSession(boardId) {
  const id = uuid()
  const { error, status } = await supabase.from('solver_sessions').insert({ id, board_id: boardId, filled_cells: {} })
  if (!error) return { id }
  return { failure: status === 429 ? 'startThrottled' : 'startFailed' }
}

// Create a session on the board, then go to its URL, unless the visitor has left meanwhile. `starting` stays true
// after success so the button can't double-fire while the route changes. `failed` is null or the message's copy key.
// The new game is remembered in this browser under `title` (ADR 0057).
export function useStartSession(boardId, title) {
  const navigate = useNavigateWhileMounted()
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(null)

  const start = useCallback(async () => {
    setStarting(true)
    setFailed(null)
    const { id, failure } = await createSession(boardId)
    if (failure) {
      setStarting(false)
      setFailed(failure)
      return
    }
    const game = { boardId, sessionId: id, title }
    // A game the visitor left before seeing does not replace the one they were playing.
    if (navigate(gamePath(game))) setLastGame(game)
  }, [boardId, title, navigate])

  return { start, starting, failed }
}
