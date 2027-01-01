// @ts-check
// The editor's one level of undo (ADR 0069): the last offer that still applies to the draft, or null.
// `{ kind: 'pick', index, pickedId, before }`, `{ kind: 'add', index, placement, previous }` (`previous` is the selection
// before the tap), `{ kind: 'delete', index, placement, already }` or
// `{ kind: 'move', index, before, after, already }`, where `before` and `after` hold what a move changes.

import { useCallback, useState } from 'react'
import { restoreProblems } from './restoreFit'

/** @import { BankEntry, Draft, Placement } from '../../types.js' */

/**
 * @typedef {Pick<Placement, 'clueCellPos' | 'path' | 'pictureAt'>} Moved
 * @typedef {{ kind: 'pick', index: number, pickedId: string,
 *     before: Pick<Placement, 'snapshot' | 'clueId' | 'replacesId' | 'pictureAt'> }
 *   | { kind: 'add', index: number, placement: Placement, previous: number | null }
 *   | { kind: 'delete', index: number, placement: Placement, already: string[] }
 *   | { kind: 'move', index: number, before: Moved, after: Moved, already: string[] }} UndoOffer
 */

/** @type {(placement: Placement) => Moved} */
const moved = ({ clueCellPos, path, pictureAt }) => ({ clueCellPos, path, pictureAt })
/** @type {(draft: Draft, index: number) => Draft} */
const without = (draft, index) => ({ ...draft, placements: draft.placements.filter((_, i) => i !== index) })
/** @type {(draft: Draft, placement: Placement, already: string[]) => boolean} */
const nothingNew = (draft, placement, already) =>
  restoreProblems(draft, placement).every((problem) => already.includes(problem))

// A pick stays undoable while the placement holds the picked entry. An added clue can be removed while untouched (an
// edit replaces the placement, so identity tells). A deleted clue can come back, and a moved one go back, while nothing
// new is in its way; what was already wrong then does not count. A move offer also needs the cells and path the move
// left (an edit replaces them, so identity tells).
/** @type {(undo: UndoOffer, draft: Draft) => boolean} */
const applies = (undo, draft) => {
  if (undo.kind === 'add') return draft.placements[undo.index] === undo.placement
  if (undo.kind === 'delete') return nothingNew(draft, undo.placement, undo.already)
  const p = draft.placements[undo.index]
  if (undo.kind === 'pick') return p?.clueId === undo.pickedId
  if (!p || Object.entries(undo.after).some(([key, value]) => p[/** @type {keyof Moved} */ (key)] !== value))
    return false
  return nothingNew(without(draft, undo.index), { ...p, ...undo.before }, undo.already)
}

/** @param {Draft} draft */
export function useEditorUndo(draft) {
  const [undo, setUndo] = useState(/** @type {UndoOffer | null} */ (null))
  // Remembers what placement `index` held, if picking `entry` replaces non-blank, different text.
  const rememberPick = (/** @type {number} */ index, /** @type {BankEntry} */ entry) => {
    const { snapshot, clueId, replacesId, pictureAt } = draft.placements[index]
    const blank = !snapshot.image && !snapshot.clue.trim() && !snapshot.answer.trim()
    const same =
      snapshot.clue === entry.clue &&
      snapshot.answer === entry.answer &&
      (snapshot.image ?? null) === (entry.image ?? null)
    // With nothing to take back, a deleted clue can still be brought back.
    if (blank || same) return setUndo((u) => (u?.kind === 'pick' ? null : u))
    setUndo({ kind: 'pick', index, pickedId: entry.id, before: { snapshot, clueId, replacesId, pictureAt } })
  }
  // Called before `placement` is appended to the draft.
  const rememberAdd = (/** @type {Placement} */ placement, /** @type {number | null} */ previous) =>
    setUndo({ kind: 'add', index: draft.placements.length, placement, previous })
  const rememberDelete = (/** @type {number} */ index) => {
    const placement = draft.placements[index]
    setUndo({ kind: 'delete', index, placement, already: restoreProblems(without(draft, index), placement) })
  }
  // Called before placement `index` becomes `next`.
  const rememberMove = (/** @type {number} */ index, /** @type {Placement} */ next) => {
    const placement = draft.placements[index]
    const already = restoreProblems(without(draft, index), placement)
    setUndo({ kind: 'move', index, before: moved(placement), after: moved(next), already })
  }
  const forget = useCallback(() => setUndo(null), [])
  const offered = undo && applies(undo, draft) ? undo : null
  return { offered, rememberPick, rememberAdd, rememberDelete, rememberMove, forget }
}

/** @typedef {ReturnType<typeof useEditorUndo>} EditorUndo */
