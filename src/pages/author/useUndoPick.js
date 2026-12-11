// The one pick that can still be taken back: `{ index, pickedId, before }`, or null.

import { useCallback, useState } from 'react'

export function useUndoPick(placements) {
  const [undo, setUndo] = useState(null)
  // Remembers what placement `index` held, if picking `entry` replaces non-blank, different text.
  const remember = (index, entry) => {
    const { snapshot, clueId, pictureAt } = placements[index]
    const blank = !snapshot.image && !snapshot.clue.trim() && !snapshot.answer.trim()
    const same =
      snapshot.clue === entry.clue &&
      snapshot.answer === entry.answer &&
      (snapshot.image ?? null) === (entry.image ?? null)
    setUndo(blank || same ? null : { index, pickedId: entry.id, before: { snapshot, clueId, pictureAt } })
  }
  const forget = useCallback(() => setUndo(null), [])
  // Offered only while the placement still holds the picked entry.
  const offered = undo && placements[undo.index]?.clueId === undo.pickedId ? undo : null
  return { offered, remember, forget }
}
