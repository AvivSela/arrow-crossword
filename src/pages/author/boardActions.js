// Author actions shared by the boards list and the read-only editor view.

import { supabase } from '../../supabaseClient'
import { forkRow } from '../../boardDrafts'
import { findOrCreateClues } from '../../clueBank'
import { pairKey } from '../../clueBankRules'
import { insertMessage, toMessage } from './messages'

// Reads a published board and inserts a copy as a new draft whose placements point into the
// forker's own bank (find-or-create per distinct pair). Not atomic: if the insert fails, the
// bank rows stay (harmless; archive them). Returns { id } or { error: message descriptor }.
export async function forkBoard(boardId) {
  const { data: source, error: readError } = await supabase.from('boards').select('*').eq('id', boardId).single()
  if (readError) return { error: toMessage(readError) }
  const pairs = [
    ...new Map(
      source.placements.map((p) => {
        const { clue, answer, image } = p.snapshot
        return [pairKey(p.snapshot), { clue, answer, ...(image && { image }) }]
      })
    ).values(),
  ]
  const { data: rows, error: bankError } = await findOrCreateClues(pairs)
  if (bankError) return { error: toMessage(bankError) }
  const idByPair = new Map(pairs.map((pair, i) => [pairKey(pair), rows[i].id]))
  const { data, error } = await supabase.from('boards').insert(forkRow(source, idByPair)).select('id').single()
  if (error) return { error: insertMessage(error) }
  return { id: data.id }
}
