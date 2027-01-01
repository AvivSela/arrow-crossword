// Dragging clues and pictures in the editor grid: the props that cells start and take a drag with.

import { useState } from 'react'
import { pictureAt } from '../../boardRender'

export function useGridDrag({ draft, readOnly, mode, onMoveClue, onMovePicture }) {
  // Drag a clue to another cell (the editor's onMoveClue decides whether it may go there).
  const [dragging, setDragging] = useState(null)
  // Drag a picture by any of its cells; `dr` and `dc` say which, so it lands where it is dropped.
  const [held, setHeld] = useState(null)
  const landing = (r, c) => ({ r: r - held.dr, c: c - held.dc })
  const dragProps = (r, c) => {
    const picture = !readOnly && mode !== 'cells' && pictureAt(draft.placements, r, c)
    if (!picture) return {}
    return {
      draggable: true,
      onDragStart: (e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', picture.src)
        const index = draft.placements.indexOf(picture.placement)
        setHeld({ index, dr: r - picture.r, dc: c - picture.c })
      },
      onDragEnd: () => setHeld(null),
    }
  }
  // Every cell takes a dragged clue or picture, so that the editor can say why one cannot go there. Other drags,
  // such as files, are not accepted.
  const dropProps = (r, c) =>
    readOnly || mode === 'cells'
      ? {}
      : {
          onDragOver: (e) => {
            if (held || dragging != null) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
            }
          },
          onDrop: (e) => {
            e.preventDefault()
            if (held) onMovePicture(held.index, landing(r, c))
            else if (dragging != null) onMoveClue(dragging, r, c)
            setHeld(null)
            setDragging(null)
          },
        }
  return { setDragging, dragProps, dropProps }
}
