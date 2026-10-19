// Author actions shared by the boards list and the read-only editor view.

import { supabase } from '../../supabaseClient'
import { forkRow } from '../../boardDrafts'

export function insertErrorMessage(e) {
  if (e.code === '54000' || /board limit/i.test(e.message ?? '')) {
    return 'You have reached the limit of 50 boards. Delete a draft to make room.'
  }
  return e.message
}

// Reads a published board and inserts a copy as a new draft. Returns { id } or { error }.
export async function forkBoard(boardId) {
  const { data: source, error: readError } = await supabase.from('boards').select('*').eq('id', boardId).single()
  if (readError) return { error: readError.message }
  const { data, error } = await supabase.from('boards').insert(forkRow(source)).select('id').single()
  if (error) return { error: insertErrorMessage(error) }
  return { id: data.id }
}
