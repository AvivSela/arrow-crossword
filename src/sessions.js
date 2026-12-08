import { useCallback, useState } from 'react'
import { supabase } from './supabaseClient'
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
// Returns the new session id, or null if the insert failed.
async function createSession(boardId) {
  const id = uuid()
  const { error } = await supabase.from('solver_sessions').insert({ id, board_id: boardId, filled_cells: {} })
  return error ? null : id
}

// Create a session on the board, then go to its URL, unless the visitor has left meanwhile. `starting` stays true
// after success so the button can't double-fire while the route changes.
export function useStartSession(boardId) {
  const navigate = useNavigateWhileMounted()
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(false)

  const start = useCallback(async () => {
    setStarting(true)
    setFailed(false)
    const id = await createSession(boardId)
    if (!id) {
      setStarting(false)
      setFailed(true)
      return
    }
    navigate(`/b/${boardId}/s/${id}`)
  }, [boardId, navigate])

  return { start, starting, failed }
}
