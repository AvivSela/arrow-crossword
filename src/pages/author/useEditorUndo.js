// The editor's one level of undo (ADR 0069): the last offer that still applies to the draft, or null.
// `{ kind: 'pick', index, pickedId, before }`, `{ kind: 'add', index, placement, previous }` (`previous` is the selection
// before the tap), `{ kind: 'delete', index, placement, already }` or
// `{ kind: 'move', index, before, after, already }`, where `before` and `after` hold what a move changes.

import { useCallback, useState } from 'react'
import { restoreProblems } from './restoreFit'

const moved = ({ clueCellPos, path, pictureAt }) => ({ clueCellPos, path, pictureAt })
const without = (draft, index) => ({ ...draft, placements: draft.placements.filter((_, i) => i !== index) })
const nothingNew = (draft, placement, already) =>
  restoreProblems(draft, placement).every((problem) => already.includes(problem))

// A pick stays undoable while the placement holds the picked entry. An added clue can be removed while untouched (an
// edit replaces the placement, so identity tells). A deleted clue can come back, and a moved one go back, while nothing
// new is in its way; what was already wrong then does not count. A move offer also needs the cells and path the move
// left (an edit replaces them, so identity tells).
const applies = (undo, draft) => {
  if (undo.kind === 'add') return draft.placements[undo.index] === undo.placement
  if (undo.kind === 'delete') return nothingNew(draft, undo.placement, undo.already)
  const p = draft.placements[undo.index]
  if (undo.kind === 'pick') return p?.clueId === undo.pickedId
  if (!p || Object.entries(undo.after).some(([key, value]) => p[key] !== value)) return false
  return nothingNew(without(draft, undo.index), { ...p, ...undo.before }, undo.already)
}

export function useEditorUndo(draft) {
  const [undo, setUndo] = useState(null)
  // Remembers what placement `index` held, if picking `entry` replaces non-blank, different text.
  const rememberPick = (index, entry) => {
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
  const rememberAdd = (placement, previous) =>
    setUndo({ kind: 'add', index: draft.placements.length, placement, previous })
  const rememberDelete = (index) => {
    const placement = draft.placements[index]
    setUndo({ kind: 'delete', index, placement, already: restoreProblems(without(draft, index), placement) })
  }
  // Called before placement `index` becomes `next`.
  const rememberMove = (index, next) => {
    const placement = draft.placements[index]
    const already = restoreProblems(without(draft, index), placement)
    setUndo({ kind: 'move', index, before: moved(placement), after: moved(next), already })
  }
  const forget = useCallback(() => setUndo(null), [])
  const offered = undo && applies(undo, draft) ? undo : null
  return { offered, rememberPick, rememberAdd, rememberDelete, rememberMove, forget }
}
