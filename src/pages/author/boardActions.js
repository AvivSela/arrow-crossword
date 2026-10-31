// Author actions shared by the boards list and the read-only editor view.

import { supabase } from '../../supabaseClient'
import { forkRow } from '../../boardDrafts'
import { findOrCreateClues } from '../../clueBank'
import { pairKey } from '../../clueBankRules'

export function insertErrorMessage(e) {
  if (e.code === '54000' || /board limit/i.test(e.message ?? '')) {
    return 'You have reached the limit of 50 boards. Delete a draft to make room.'
  }
  return e.message
}

// Reads a published board and inserts a copy as a new draft whose placements point into the
// forker's own bank (find-or-create per distinct pair). Not atomic: if the insert fails, the
// bank rows stay (harmless; archive them). Returns { id } or { error }.
export async function forkBoard(boardId) {
  const { data: source, error: readError } = await supabase.from('boards').select('*').eq('id', boardId).single()
  if (readError) return { error: readError.message }
  const pairs = [
    ...new Map(
      source.placements.map((p) => [pairKey(p.snapshot), { clue: p.snapshot.clue, answer: p.snapshot.answer }])
    ).values(),
  ]
  const { data: rows, error: bankError } = await findOrCreateClues(pairs)
  if (bankError) return { error: bankError.message }
  const idByPair = new Map(pairs.map((pair, i) => [pairKey(pair), rows[i].id]))
  const { data, error } = await supabase.from('boards').insert(forkRow(source, idByPair)).select('id').single()
  if (error) return { error: insertErrorMessage(error) }
  return { id: data.id }
}
