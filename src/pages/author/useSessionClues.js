// @ts-check
// The editor's copy of the clue bank, and the entries this editor session added to it, so that a correction archives
// the attempt it replaced (ADR 0070). Entries from before the session are never archived. `draft` reads the draft as
// it is now; `left` is set once the editor closed.

import { useCallback, useRef, useState } from 'react'
import { heldClueId } from '../../boardDrafts'
import { archiveClue, findOrCreateClue, restoreClue } from '../../clueBank'

/** @import { BankEntry, Draft, Placement } from '../../types.js' */

/**
 * @param {BankEntry[]} initialBank
 * @param {{ current: Draft }} draft
 * @param {{ current: boolean }} left
 */
export function useSessionClues(initialBank, draft, left) {
  // The whole bank (archived too) resolves clueIds; it grows as clues are committed here.
  const [bank, setBank] = useState(initialBank)
  const inserted = useRef(/** @type {Set<string>} */ (new Set()))
  const archived = useRef(/** @type {Set<string>} */ (new Set()))
  // Archiving and restoring go one at a time, and a save waits for them: it must not reuse a row about to change.
  const writes = useRef(Promise.resolve())

  // Shown at once; a write that fails is taken back, so that a later change tries again.
  const setArchived = useCallback((/** @type {string} */ id, /** @type {boolean} */ on) => {
    const show = (/** @type {boolean} */ value) => {
      if (value) archived.current.add(id)
      else archived.current.delete(id)
      const at = value ? new Date().toISOString() : null
      setBank((b) => b.map((c) => (c.id === id ? { ...c, archived_at: at } : c)))
    }
    show(on)
    writes.current = writes.current.then(async () => {
      const { error } = await (on ? archiveClue(id) : restoreClue(id))
      if (error) show(!on)
    })
  }, [])

  const commitClue = useCallback(async (/** @type {Parameters<typeof findOrCreateClue>[0]} */ pair) => {
    await writes.current
    const result = await findOrCreateClue(pair)
    const { data } = result
    if (data) {
      if (result.inserted) inserted.current.add(data.id)
      setBank((b) => [data, ...b.filter((c) => c.id !== data.id)])
    }
    return result
  }, [])

  // A commit or a pick replaced entry `id`.
  const dropClue = useCallback(
    (/** @type {string} */ id) => {
      if (left.current || !inserted.current.has(id)) return
      if (!draft.current.placements.some((p) => heldClueId(p) === id)) setArchived(id, true)
    },
    [draft, left, setArchived]
  )

  // Undo, or a save that was on its way, can put an archived entry back on the board.
  const reviveClues = useCallback(
    (/** @type {Placement[]} */ placements) => {
      // Only a string can be in the set, so what passes `has` is one.
      for (const id of /** @type {string[]} */ (placements.map(heldClueId)))
        if (archived.current.has(id)) setArchived(id, false)
    },
    [setArchived]
  )

  return { bank, commitClue, dropClue, reviveClues }
}

/** @typedef {ReturnType<typeof useSessionClues>} SessionClues */
