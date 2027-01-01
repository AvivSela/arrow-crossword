// @ts-check
// Saves the board editor's typed clues to the bank and links them. Typing unlinks a placement (it becomes pending);
// pressing Enter or "Done", or focus leaving the fields and picker, commits the pair, once the answer fits
// (`readyToSave`). The commit applies to the unlinked placements that still hold that text, and only the forms of
// clues with that text show its state. `lastEmitted` reads the draft as it is now.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { checkClueInput, readyToSave } from '../../clueBankRules'
import { entryKey, linkSaved, pendingClueIds, sweepTargets } from './clueCommit'
import { toMessage } from './messages'

/** @import { toBoardRow } from '../../boardSql' */
/** @import { AppError, BankEntry, Draft } from '../../types.js' */
/** @import { DraftChange, EditorMode } from './useEditorSelection.js' */
/** @import { UploadMessage } from './usePictureUpload.js' */

/** @typedef {{ data?: BankEntry, error?: AppError }} CommitResult */
/** @typedef {(pair: { clue: string, answer: string, image?: string }) => Promise<CommitResult>} CommitClue */
/** @typedef {(id: string) => void} DropClue */
/**
 * @typedef {{
 *   draft: Draft,
 *   board: ReturnType<typeof toBoardRow>,
 *   sel: number | null,
 *   mode: EditorMode,
 *   readOnly: boolean,
 *   lastEmitted: { current: Draft },
 *   emit: DraftChange,
 *   onCommitClue?: CommitClue,
 *   onDropClue?: DropClue,
 *   onPending?: (ids: string[]) => void,
 * }} ClueCommitOptions
 */

/** @param {ClueCommitOptions} options */
export function useClueCommit({
  draft,
  board,
  sel,
  mode,
  readOnly,
  lastEmitted,
  emit,
  onCommitClue,
  onDropClue,
  onPending,
}) {
  const [commitErrors, setCommitErrors] = useState(/** @type {Record<string, UploadMessage>} */ ({})) // by pair key
  const [committing, setCommitting] = useState(/** @type {string[]} */ ([])) // pair keys with a commit in flight
  const inFlight = useRef(/** @type {Set<string>} */ (new Set()))
  // A null key (no clue to save) names no error, so dropping it changes nothing.
  const clearError = (/** @type {string | null} */ key) =>
    setCommitErrors(({ [/** @type {string} */ (key)]: _, ...others }) => others)
  const clearErrorAt = (/** @type {number} */ i) => clearError(entryKey(draft.placements[i].snapshot))

  // Resolves to why the save failed, if it did.
  /** @param {number} i */
  async function commit(i) {
    // Not `draft`: closing the picker's sheet can commit right after a pick, before the next render.
    const { placements } = lastEmitted.current
    const p = placements[i]
    if (readOnly || !onCommitClue || !p || p.clueId != null || !readyToSave(placements, i)) return
    // readyToSave passed, so the snapshot has a key and its input checks out.
    const key = /** @type {string} */ (entryKey(p.snapshot))
    if (inFlight.current.has(key)) return
    inFlight.current.add(key)
    setCommitting([...inFlight.current])
    clearError(key)
    const { clue, answer, image } = /** @type {{ clue: string, answer: string, image?: string }} */ (
      checkClueInput(p.snapshot)
    )
    const { data, error } = await onCommitClue({ clue, answer, ...(image && { image }) })
    inFlight.current.delete(key)
    setCommitting([...inFlight.current])
    if (error) {
      const why = toMessage(error)
      setCommitErrors((all) => ({ ...all, [key]: why }))
      return why
    }
    // Edited or deleted while the save was on its way: then the draft does not change.
    const latest = lastEmitted.current
    // No error, so there is a row.
    const saved = linkSaved(latest, key, /** @type {BankEntry} */ (data))
    if (saved.draft !== latest) emit(saved.draft)
    saved.drop.forEach((id) => onDropClue?.(id))
  }

  // A clue may get its path after its fields were left, and a restored copy's fields never had focus: save every
  // pending clue that fits, except the one being edited. A failed save waits for a new text, or for "Done". A clue
  // untouched since opening is left alone: an import leaves the description of a missing picture pending, and it is
  // not a clue until the author says so.
  const opened = useRef(draft)
  useEffect(() => {
    sweepTargets(lastEmitted.current.placements, {
      editing: mode === 'clues' ? sel : null,
      opened: opened.current.placements,
      errors: commitErrors,
    }).forEach(commit)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- not a retry whenever an error or the props change
  }, [draft, sel, mode])

  // The clue in the open form and those on their way to the bank. Joined into a string, so that the list changes only
  // with its content.
  const pendingIds = pendingClueIds(draft.placements, board.placements, {
    editing: !readOnly && mode === 'clues' ? sel : null,
    committing,
    errors: commitErrors,
  }).join()
  const pending = useMemo(() => (pendingIds ? pendingIds.split(',') : []), [pendingIds])
  // Before paint: the page would otherwise show the error for a moment.
  useLayoutEffect(() => onPending?.(pending), [pending, onPending])

  return { commit, clearErrorAt, commitErrors, committing, pending }
}

/** @typedef {ReturnType<typeof useClueCommit>} ClueCommit */
