import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from './supabaseClient'

// The only place a session row is created (the solver page never upserts).
// Returns the new session id, or null if the insert failed.
export async function createSession(boardId) {
  const id = crypto.randomUUID()
  const { error } = await supabase.from('solver_sessions').insert({ id, board_id: boardId, filled_cells: {} })
  return error ? null : id
}

// Create a session on the board, then go to its URL. `starting` stays true
// after success so the button can't double-fire while the route changes.
export function useStartSession(boardId) {
  const navigate = useNavigate()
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
