// @ts-check
// Dragging clues and pictures in the editor grid: the props that cells start and take a drag with.

import { useState } from 'react'
import { pictureAt } from '../../boardRender'

/** @import { Draft } from '../../types.js' */
/** @import { EditorActions } from './useEditorActions.js' */
/** @import { EditorMode } from './useEditorSelection.js' */
/** @typedef {import('react').DragEvent<HTMLElement>} Drag */
/** @typedef {{ index: number, dr: number, dc: number }} Held */

/**
 * @param {{
 *   draft: Draft,
 *   readOnly: boolean,
 *   mode: EditorMode,
 *   onMoveClue: (i: number, r: number, c: number) => unknown,
 *   onMovePicture: EditorActions['movePicture'],
 * }} options
 */
export function useGridDrag({ draft, readOnly, mode, onMoveClue, onMovePicture }) {
  // Drag a clue to another cell (the editor's onMoveClue decides whether it may go there).
  const [dragging, setDragging] = useState(/** @type {number | null} */ (null))
  // Drag a picture by any of its cells; `dr` and `dc` say which, so it lands where it is dropped.
  const [held, setHeld] = useState(/** @type {Held | null} */ (null))
  // Only called while a picture is held.
  const landing = (/** @type {number} */ r, /** @type {number} */ c) => ({
    r: r - /** @type {Held} */ (held).dr,
    c: c - /** @type {Held} */ (held).dc,
  })
  const dragProps = (/** @type {number} */ r, /** @type {number} */ c) => {
    const picture = !readOnly && mode !== 'cells' && pictureAt(draft.placements, r, c)
    if (!picture) return {}
    return {
      draggable: true,
      onDragStart: (/** @type {Drag} */ e) => {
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
  const dropProps = (/** @type {number} */ r, /** @type {number} */ c) =>
    readOnly || mode === 'cells'
      ? {}
      : {
          onDragOver: (/** @type {Drag} */ e) => {
            if (held || dragging != null) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
            }
          },
          onDrop: (/** @type {Drag} */ e) => {
            e.preventDefault()
            if (held) onMovePicture(held.index, landing(r, c))
            else if (dragging != null) onMoveClue(dragging, r, c)
            setHeld(null)
            setDragging(null)
          },
        }
  return { setDragging, dragProps, dropProps }
}
