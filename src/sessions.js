import { supabase } from './supabaseClient'

// The only place a session row is created (the solver page never upserts).
// Returns the new session id, or null if the insert failed.
export async function createSession(boardId) {
  const id = crypto.randomUUID()
  const { error } = await supabase.from('solver_sessions').insert({ id, board_id: boardId, filled_cells: {} })
  return error ? null : id
}
