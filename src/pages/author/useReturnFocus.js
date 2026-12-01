import { useEffect, useRef } from 'react'

// Ref for the button that opens an inline confirmation or edit field: focus goes back to it on close.
export function useReturnFocus(open) {
  const ref = useRef(null)
  const wasOpen = useRef(open)
  useEffect(() => {
    if (wasOpen.current && !open) ref.current?.focus()
    wasOpen.current = open
  }, [open])
  return ref
}
