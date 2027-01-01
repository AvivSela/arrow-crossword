// @ts-check
// Author actions shared by the boards list and the read-only editor view.

import { supabase } from '../../supabaseClient'
import { forkRow, toRow } from '../../boardDrafts'
import { findOrCreateClues } from '../../clueBank'
import { checkClueInput, pairKey } from '../../clueBankRules'
import { bankPairs } from '../../ipuz'
import { hasPendingText, writeLocal } from '../../localDrafts'
import { insertMessage, toMessage } from './messages'

/** @import { ClueBankRow } from '../../dbTypes.js' */
/** @import { Draft, PublishedRow, Snapshot } from '../../types.js' */
/** @import { Preview } from './ImportBoard' */

// Reads a published board and inserts a copy as a new draft whose placements point into the
// forker's own bank (find-or-create per distinct pair). Not atomic: if the insert fails, the
// bank rows stay (harmless; archive them). Returns { id } or { error: message descriptor }.
/** @param {string} boardId */
export async function forkBoard(boardId) {
  const { data: source, error: readError } = await supabase.from('boards').select('*').eq('id', boardId).single()
  if (readError) return { error: toMessage(readError) }
  const pairs = [
    ...new Map(
      // Only published boards are forked, so every placement has its snapshot.
      /** @type {PublishedRow} */ (source).placements.map((p) => {
        const { clue, answer, image } = p.snapshot
        return [pairKey(p.snapshot), { clue, answer, ...(image && { image }) }]
      })
    ).values(),
  ]
  const { data: rows, error: bankError } = await findOrCreateClues(pairs)
  if (bankError) return { error: toMessage(bankError) }
  // findOrCreateClues returns `data` whenever it returns no error.
  const idByPair = new Map(pairs.map((pair, i) => [pairKey(pair), /** @type {ClueBankRow[]} */ (rows)[i].id]))
  const { data, error } = await supabase
    .from('boards')
    .insert(forkRow(/** @type {PublishedRow} */ (source), idByPair))
    .select('id')
    .single()
  if (error) return { error: insertMessage(error) }
  return { id: data.id }
}

// Saves a parsed file (ipuz.js) as a new draft, clues first. Not atomic, like forkBoard. Clues that can't go to the
// bank stay unlinked, and only the browser copy keeps their text.
// Returns { id, textKept } (false when that copy could not be written) or { error: message descriptor }.
/** @param {Preview['draft']} draft @param {string} title @param {number[]} leftOutPictures */
export async function importBoard(draft, title, leftOutPictures) {
  const pairs = bankPairs(draft.placements, leftOutPictures)
  const { data: rows, error: bankError } = await findOrCreateClues(pairs)
  if (bankError) return { error: toMessage(bankError) }
  const idByPair = new Map(pairs.map((pair, i) => [pairKey(pair), /** @type {ClueBankRow[]} */ (rows)[i].id]))
  const skip = new Set(leftOutPictures)
  const placements = draft.placements.map((p, i) => {
    const { error, clue, answer, image } = checkClueInput(p.snapshot)
    if (error || skip.has(i + 1)) return p
    // With no error both are strings, which the truthiness test does not narrow.
    const snapshot = /** @type {Snapshot} */ ({ clue, answer, ...(image && { image }) })
    return { ...p, snapshot, clueId: idByPair.get(pairKey(snapshot)) }
  })
  const full = { ...draft, title, placements }
  // toRow reads no id.
  const { data, error } = await supabase
    .from('boards')
    .insert(toRow(/** @type {Draft} */ (full)))
    .select('id, updated_at')
    .single()
  if (error) return { error: insertMessage(error) }
  const { id, updated_at } = data
  const textKept = !hasPendingText(full) || writeLocal(id, { ...full, id }, true, updated_at)
  return { id, textKept }
}
