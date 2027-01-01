import { useEffect, useRef, useState } from 'react'

// A clue's picture shown large, and where focus goes when it closes.
export function usePictureViewer(inputRef) {
  const [viewing, setViewing] = useState(null) // the snapshot whose picture is shown large
  const opener = useRef(null)

  // Focus moves once the modal picture has gone.
  useEffect(() => {
    if (!viewing) opener.current?.focus()
  }, [viewing])

  // Back to the grid, so typing goes on; a keyboard or screen reader user of the button stays on it.
  const enlarge = (e, snapshot) => {
    const button = e.currentTarget
    const fromButton = e.detail === 0 || document.activeElement === button
    opener.current = fromButton ? button : inputRef.current
    setViewing(snapshot)
  }

  return { viewing, enlarge, close: () => setViewing(null) }
}
