// @ts-check
import { useEffect, useState } from 'react'

/** @typedef {[pencilMode: boolean, toggle: () => void]} PencilMode */

// Pencil mode and its shortcut, off once the board is solved.
/** @param {boolean} solved @returns {PencilMode} */
export function usePencilMode(solved) {
  const [pencilMode, setPencilMode] = useState(false)
  const toggle = () => setPencilMode((m) => !m)

  // Window-level so Alt+P works before any cell has focus.
  useEffect(() => {
    if (solved) return
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.altKey && e.code === 'KeyP' && !e.isComposing) {
        e.preventDefault()
        setPencilMode((m) => !m)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [solved])

  return [pencilMode, toggle]
}
