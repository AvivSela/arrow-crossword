// @ts-check
import { useEffect, useRef, useState } from 'react'

// The solved dialog, then the "solved" line that takes its place. The dialog is for a game that finishes while the
// page is open; a finished one opens on the grid.
/** @param {boolean} solved @param {boolean} openedFinished */
export function useSolvedCelebration(solved, openedFinished) {
  const [dismissed, setDismissed] = useState(false)
  const solvedLineRef = useRef(/** @type {HTMLParagraphElement | null} */ (null))

  // The dialog was modal, so focus can only move once it has closed. A solved board takes no typing,
  // so focus lands on the "solved" line.
  useEffect(() => {
    if (dismissed) solvedLineRef.current?.focus()
  }, [dismissed])

  return {
    celebrate: solved && !dismissed && !openedFinished,
    dismiss: () => setDismissed(true),
    solvedLineRef,
  }
}

/** @typedef {ReturnType<typeof useSolvedCelebration>} SolvedCelebration */
