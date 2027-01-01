// The width of the editor grid's frame, from the element the returned ref is put on.

import { useLayoutEffect, useRef, useState } from 'react'

export function useGridWidth() {
  const frame = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [])
  return [frame, width]
}
