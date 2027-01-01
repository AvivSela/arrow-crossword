// A paint stroke in the editor grid: the pointer and click props of a cell.

import { useEffect, useRef } from 'react'
import { cellsBetween } from './boardCells'

export function usePaintStroke({ draft, readOnly, mode, canPaint, onPaint, onCellClick }) {
  // A paint stroke. It gives every cell the role its first one does not have, once the pointer reaches a
  // second cell, so a plain click still toggles. Mouse only: a finger drag scrolls the grid.
  const stroke = useRef(null) // { from, last, role, down, painted }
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
  return (r, c) => {
    if (readOnly) return {}
    return {
      onPointerDown: (e) => {
        stroke.current = null
        if (mode !== 'cells' || e.pointerType !== 'mouse' || e.button !== 0 || !canPaint(r, c)) return
        const role = draft.cells[r][c].role === 'block' ? 'open' : 'block'
        stroke.current = { from: { r, c }, last: { r, c }, role, down: true, painted: false }
      },
      onPointerEnter: (e) => {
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
