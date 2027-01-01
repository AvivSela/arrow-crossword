// @ts-check
// The draft page's autosave: one controller (draftAutosave.js) over Supabase and the browser copy, its state as React
// state, and the window events it listens to.

import { useEffect, useState } from 'react'
import { hasPendingText, removeConflictCopy, writeLocal } from '../../localDrafts'
import { supabase } from '../../supabaseClient'
import { createDraftAutosave, initialView } from './draftAutosave'
import { useSaveProblem } from './useSaveProblem'

/** @import { BoardsInsert, BoardsRow } from '../../dbTypes.js' */
/** @import { Draft } from '../../types.js' */
/** @import { Storage as CopyStorage, Transport } from './draftAutosave.js' */

/** @param {string} id @returns {Transport} */
function transportFor(id) {
  const boards = () => supabase.from('boards')
  return {
    save: (patch, base) =>
      boards()
        .update(/** @type {Partial<BoardsInsert>} */ (patch)) // the controller sends toRow's columns
        .eq('id', id)
        .eq('updated_at', base)
        .select('updated_at'),
    async reread() {
      try {
        return await boards().select('*').eq('id', id).maybeSingle()
      } catch (error) {
        return { data: null, error }
      }
    },
    readStamp: () => boards().select('updated_at').eq('id', id).maybeSingle(),
  }
}

/** @type {(id: string) => CopyStorage} */
const storageFor = (id) => ({
  keep: (draft, dirty, base, conflict) => writeLocal(id, draft, dirty, base, conflict),
  removeConflict: () => removeConflictCopy(id),
})

// `row` and `initialDraft` are read once: the editor is remounted for another board or a reload.
/**
 * @param {Pick<BoardsRow, 'id' | 'updated_at' | 'status'>} row
 * @param {Draft} initialDraft
 */
export function useDraftAutosave(row, initialDraft) {
  const [view, setView] = useState(() => initialView(initialDraft))
  const [problem, saveAccepted] = useSaveProblem(view.status, view.sessionRejected)
  const [autosave] = useState(() =>
    createDraftAutosave({
      id: row.id,
      updatedAt: row.updated_at,
      draft: initialDraft,
      transport: transportFor(row.id),
      storage: storageFor(row.id),
      onState: setView,
      onAccepted: saveAccepted,
    })
  )

  useEffect(() => {
    autosave.open()
    window.addEventListener('online', autosave.online)
    // A page unload skips the flush on close, and iOS Safari shows no leave warning: send as the page is hidden.
    // Best effort: the browser copy stays the safety net.
    const hidden = () => {
      if (document.visibilityState === 'hidden') autosave.hidden()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('online', autosave.online)
      document.removeEventListener('visibilitychange', hidden)
      autosave.close()
    }
  }, [autosave])

  // Leaving now would leave edits out of the row: not saved yet, or text it cannot hold.
  const unsaved = row.status === 'draft' && (view.status !== 'saved' || hasPendingText(view.draft))
  useEffect(() => {
    if (!unsaved) return
    const warn = (/** @type {Event} */ ev) => ev.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  return { ...view, problem, autosave }
}
