// @ts-check
import { useEffect, useRef, useState } from 'react'

/** @import { Snapshot } from './types.js' */

// A clue's picture shown large, and where focus goes when it closes.
/** @param {import('react').RefObject<HTMLElement | null>} inputRef */
export function usePictureViewer(inputRef) {
  // The snapshot whose picture is shown large.
  const [viewing, setViewing] = useState(/** @type {Snapshot | null} */ (null))
  const opener = useRef(/** @type {HTMLElement | null} */ (null))

  // Focus moves once the modal picture has gone.
  useEffect(() => {
    if (!viewing) opener.current?.focus()
  }, [viewing])

  // Back to the grid, so typing goes on; a keyboard or screen reader user of the button stays on it.
  const enlarge = (/** @type {import('react').MouseEvent<HTMLElement>} */ e, /** @type {Snapshot} */ snapshot) => {
    const button = e.currentTarget
    const fromButton = e.detail === 0 || document.activeElement === button
    opener.current = fromButton ? button : inputRef.current
    setViewing(snapshot)
  }

  return { viewing, enlarge, close: () => setViewing(null) }
}

/** @typedef {ReturnType<typeof usePictureViewer>} PictureViewing */
