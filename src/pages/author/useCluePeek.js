// @ts-check
// Which clue cell's full text is shown (CluePeek.jsx), and when it opens and closes. A mouse opens it after a
// short rest on a cell, the keyboard at once. Not on touch, where the clue form shows the full text.

import { useCallback, useEffect, useRef, useState } from 'react'

const OPEN_MS = 400
// Long enough to move the pointer from the cell onto the popup.
const CLOSE_MS = 150

/** @typedef {{ cell: HTMLElement, r: number, c: number, by: 'hover' | 'focus' }} Peek */

/** @param {boolean} disabled */
export function useCluePeek(disabled) {
  const [peek, setPeek] = useState(/** @type {Peek | null} */ (null))
  // The casts at clearTimeout are for the initial null, which it ignores.
  const opening = useRef(/** @type {number | null} */ (null))
  const closing = useRef(/** @type {number | null} */ (null))
  // The cell the mouse is on. It starts one timer, so a popup that was closed stays closed until the mouse leaves.
  const under = useRef(/** @type {HTMLElement | null} */ (null))

  const close = useCallback(() => {
    clearTimeout(/** @type {number} */ (opening.current))
    clearTimeout(/** @type {number} */ (closing.current))
    setPeek(null)
  }, [])
  useEffect(() => close, [close])

  const stay = () => clearTimeout(/** @type {number} */ (closing.current))
  const leave = () => {
    clearTimeout(/** @type {number} */ (closing.current))
    closing.current = setTimeout(() => setPeek((p) => (p?.by === 'hover' ? null : p)), CLOSE_MS)
  }

  const cellProps = (/** @type {number} */ r, /** @type {number} */ c) => ({
    // Movement, not entering: a scroll under a resting mouse must not take the popup from the keyboard.
    onPointerMove: (/** @type {import('react').PointerEvent<HTMLElement>} */ e) => {
      const cell = e.currentTarget
      if (disabled || e.pointerType !== 'mouse' || e.buttons || under.current === cell) return
      under.current = cell
      stay()
      clearTimeout(/** @type {number} */ (opening.current))
      opening.current = setTimeout(() => {
        // A scroll may have moved the cell away in the meantime.
        if (!cell.matches(':hover')) return
        setPeek((p) => (p?.cell === cell ? p : { cell, r, c, by: 'hover' }))
      }, OPEN_MS)
    },
    onPointerLeave: () => {
      under.current = null
      clearTimeout(/** @type {number} */ (opening.current))
      leave()
    },
    onFocus: (/** @type {import('react').FocusEvent<HTMLElement>} */ e) => {
      const cell = e.currentTarget
      if (disabled || e.target !== cell || !cell.matches(':focus-visible')) return
      clearTimeout(/** @type {number} */ (opening.current))
      stay()
      setPeek({ cell, r, c, by: 'focus' })
    },
    onBlur: (/** @type {import('react').FocusEvent<HTMLElement>} */ e) => {
      // Read now: the updater below may run after React has cleared the event's currentTarget.
      const cell = e.currentTarget
      if (cell.contains(e.relatedTarget)) return
      setPeek((p) => (p?.by === 'focus' && p.cell === cell ? null : p))
    },
  })

  return { peek, close, cellProps, popupProps: { onPointerEnter: stay, onPointerLeave: leave } }
}

/** @typedef {ReturnType<typeof useCluePeek>} CluePeekState */
