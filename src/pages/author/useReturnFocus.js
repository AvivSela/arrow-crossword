// @ts-check
import { useEffect, useRef } from 'react'

// Ref for the button that opens an inline confirmation or edit field: focus goes back to it on close.
/** @param {boolean} open */
export function useReturnFocus(open) {
  const ref = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const wasOpen = useRef(open)
  useEffect(() => {
    if (wasOpen.current && !open) ref.current?.focus()
    wasOpen.current = open
  }, [open])
  return ref
}
