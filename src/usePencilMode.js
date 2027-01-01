import { useEffect, useState } from 'react'

// Pencil mode and its shortcut, off once the board is solved.
export function usePencilMode(solved) {
  const [pencilMode, setPencilMode] = useState(false)
  const toggle = () => setPencilMode((m) => !m)

  // Window-level so Alt+P works before any cell has focus.
  useEffect(() => {
    if (solved) return
    const onKey = (e) => {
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
