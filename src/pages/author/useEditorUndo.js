// The editor's one level of undo (ADR 0069): the last offer that still applies to the draft, or null.
// `{ kind: 'pick', index, pickedId, before }` or `{ kind: 'delete', index, placement, already }`.

import { useCallback, useState } from 'react'
import { restoreProblems } from './restoreFit'

// A pick stays undoable while the placement holds the picked entry. A deleted clue can come back while nothing
// new is in its way; what was already wrong when it was deleted does not count.
const applies = (undo, draft) =>
  undo.kind === 'pick'
    ? draft.placements[undo.index]?.clueId === undo.pickedId
    : restoreProblems(draft, undo.placement).every((problem) => undo.already.includes(problem))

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
    if (blank || same) return setUndo((u) => (u?.kind === 'delete' ? u : null))
    setUndo({ kind: 'pick', index, pickedId: entry.id, before: { snapshot, clueId, replacesId, pictureAt } })
  }
  const rememberDelete = (index) => {
    const placement = draft.placements[index]
    const rest = { ...draft, placements: draft.placements.filter((_, i) => i !== index) }
    setUndo({ kind: 'delete', index, placement, already: restoreProblems(rest, placement) })
  }
  const forget = useCallback(() => setUndo(null), [])
  const offered = undo && applies(undo, draft) ? undo : null
  return { offered, rememberPick, rememberDelete, forget }
}
