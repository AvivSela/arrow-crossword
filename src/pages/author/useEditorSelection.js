// @ts-check
// The board editor's mode, selected clue and phone sheet, and the draft as the editor last emitted it. A draft
// replaced from outside drops the selection and the undo offer. Call it before useClueCommit: that one's sweep
// reads the draft this has just taken in.

import { useEffect, useRef, useState } from 'react'
import { useEditorUndo } from './useEditorUndo'
import { useMediaQuery } from './useMediaQuery'

/** @import { Draft } from '../../types.js' */
/** @import { EditorState } from './cellClick.js' */

/** @typedef {EditorState['mode']} EditorMode */
/** @typedef {(next: Draft) => unknown} DraftChange */

/**
 * @param {Draft} draft
 * @param {DraftChange} onChange
 */
export function useEditorSelection(draft, onChange) {
  const [mode, setMode] = useState(/** @type {EditorMode} */ ('clues'))
  const [sel, setSel] = useState(/** @type {number | null} */ (null)) // index into draft.placements
  // On phones the picker is a sheet that opens on demand; selecting an empty slot is one way.
  const phone = useMediaQuery('(max-width: 640px)')
  const [sheetOpen, setSheetOpen] = useState(false)
  if (sheetOpen && !phone) setSheetOpen(false)

  const lastEmitted = useRef(draft)
  const undo = useEditorUndo(draft)
  const forgetUndo = undo.forget
  const emit = (/** @type {Draft} */ next) => {
    lastEmitted.current = next
    return onChange(next)
  }

  // The selection indexes into this draft's placements, so drop it when the draft
  // is replaced from outside (import, new board) rather than by our own edits.
  useEffect(() => {
    const replaced = draft !== lastEmitted.current
    lastEmitted.current = draft
    if (!replaced) return
    setSel(null)
    forgetUndo()
  }, [draft, forgetUndo])

  const selected = sel != null ? draft.placements[sel] : null
  const formOpen = Boolean(selected) && mode === 'clues'
  return {
    mode,
    setMode,
    sel,
    setSel,
    selected,
    formOpen,
    phone,
    sheetOpen,
    setSheetOpen,
    lastEmitted,
    emit,
    undo,
  }
}

/** @typedef {ReturnType<typeof useEditorSelection>} EditorSelection */
