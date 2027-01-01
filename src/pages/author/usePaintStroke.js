// @ts-check
// A paint stroke in the editor grid: the pointer and click props of a cell.

import { useEffect, useRef } from 'react'
import { cellsBetween } from './boardCells'

/** @import { Draft, Pos } from '../../types.js' */
/** @import { EditorActions } from './useEditorActions.js' */
/** @import { EditorMode } from './useEditorSelection.js' */
/** @typedef {{ from: Pos, last: Pos, role: 'open' | 'block', down: boolean, painted: boolean }} Stroke */
/** @typedef {import('react').PointerEvent<HTMLElement>} Pointer */

/**
 * @param {{
 *   draft: Draft,
 *   readOnly: boolean,
 *   mode: EditorMode,
 *   canPaint: EditorActions['canPaint'],
 *   onPaint: EditorActions['paintCells'],
 *   onCellClick: EditorActions['clickCell'],
 * }} options
 */
export function usePaintStroke({ draft, readOnly, mode, canPaint, onPaint, onCellClick }) {
  // A paint stroke. It gives every cell the role its first one does not have, once the pointer reaches a
  // second cell, so a plain click still toggles. Mouse only: a finger drag scrolls the grid.
  const stroke = useRef(/** @type {Stroke | null} */ (null))
  useEffect(() => {
    const end = () => {
      if (stroke.current) stroke.current.down = false
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [])
  return (/** @type {number} */ r, /** @type {number} */ c) => {
    if (readOnly) return {}
    return {
      onPointerDown: (/** @type {Pointer} */ e) => {
        stroke.current = null
        if (mode !== 'cells' || e.pointerType !== 'mouse' || e.button !== 0 || !canPaint(r, c)) return
        const role = draft.cells[r][c].role === 'block' ? 'open' : 'block'
        stroke.current = { from: { r, c }, last: { r, c }, role, down: true, painted: false }
      },
      onPointerEnter: (/** @type {Pointer} */ e) => {
        const s = stroke.current
        if (mode !== 'cells' || !s?.down || !(e.buttons & 1)) return
        const crossed = cellsBetween(s.last, { r, c })
        onPaint(s.painted ? crossed : [s.from, ...crossed], s.role)
        s.last = { r, c }
        s.painted = true
      },
      // A drag back to its first cell ends in a click there, which would undo the paint.
      onClick: () => {
        const s = stroke.current
        stroke.current = null
        if (s?.painted && s.from.r === r && s.from.c === c) return
        onCellClick(r, c)
      },
    }
  }
}
