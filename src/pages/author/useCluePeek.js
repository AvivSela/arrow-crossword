// Which clue cell's full text is shown (CluePeek.jsx), and when it opens and closes. A mouse opens it after a
// short rest on a cell, the keyboard at once. Not on touch, where the clue form shows the full text.

import { useCallback, useEffect, useRef, useState } from 'react'

const OPEN_MS = 400
// Long enough to move the pointer from the cell onto the popup.
const CLOSE_MS = 150

export function useCluePeek(disabled) {
  // { cell (the element), r, c, by: 'hover' | 'focus' }
  const [peek, setPeek] = useState(null)
  const opening = useRef(null)
  const closing = useRef(null)
  // The cell the mouse is on. It starts one timer, so a popup that was closed stays closed until the mouse leaves.
  const under = useRef(null)

  const close = useCallback(() => {
    clearTimeout(opening.current)
    clearTimeout(closing.current)
    setPeek(null)
  }, [])
  useEffect(() => close, [close])

  const stay = () => clearTimeout(closing.current)
  const leave = () => {
    clearTimeout(closing.current)
    closing.current = setTimeout(() => setPeek((p) => (p?.by === 'hover' ? null : p)), CLOSE_MS)
  }

  const cellProps = (r, c) => ({
    // Movement, not entering: a scroll under a resting mouse must not take the popup from the keyboard.
    onPointerMove: (e) => {
      const cell = e.currentTarget
      if (disabled || e.pointerType !== 'mouse' || e.buttons || under.current === cell) return
      under.current = cell
      stay()
      clearTimeout(opening.current)
      opening.current = setTimeout(() => {
        // A scroll may have moved the cell away in the meantime.
        if (!cell.matches(':hover')) return
        setPeek((p) => (p?.cell === cell ? p : { cell, r, c, by: 'hover' }))
      }, OPEN_MS)
    },
    onPointerLeave: () => {
      under.current = null
      clearTimeout(opening.current)
      leave()
    },
    onFocus: (e) => {
      const cell = e.currentTarget
      if (disabled || e.target !== cell || !cell.matches(':focus-visible')) return
      clearTimeout(opening.current)
      stay()
      setPeek({ cell, r, c, by: 'focus' })
    },
    onBlur: (e) => {
      // Read now: the updater below may run after React has cleared the event's currentTarget.
      const cell = e.currentTarget
      if (cell.contains(e.relatedTarget)) return
      setPeek((p) => (p?.by === 'focus' && p.cell === cell ? null : p))
    },
  })

  return { peek, close, cellProps, popupProps: { onPointerEnter: stay, onPointerLeave: leave } }
}
