import { useCallback, useEffect, useRef, useState } from 'react'
import { scrollViewBy, visibleArea } from './viewArea'

// Rect differences, not scrollLeft values: scrollBy deltas are physical, so this is the same in RTL.
// Returns how far (in px) the view must scroll so [start, end] sits inside [min, max] with `margin` to spare.
export function scrollDelta(start, end, min, max, margin) {
  const m = Math.min(margin, Math.max(0, (max - min - (end - start)) / 2)) // never ask for the impossible
  if (start < min + m) return start - (min + m)
  if (end > max - m) return end - (max - m)
  return 0
}

// Scrolls the cursor cell (the hidden input sits exactly on it) into a comfortable part of the view after
// the player's own moves. `follow()` must be called just before such a move; taps, remote updates and
// solved boards never call it, so they never move the view.
export function useKeepCursorInView(inputRef, active, solved) {
  // Each follow() is a new request, so it is used up by its own render even when the position stays put.
  const [request, setRequest] = useState(0)
  const handled = useRef(0)
  const pid = active?.pid

  // Moves the view if the cursor cell is outside the visible area. Safe to call any time.
  const reveal = useCallback(() => {
    const input = inputRef.current
    if (solved || !input) return
    const cell = input.getBoundingClientRect()
    const scroller = input.closest('.sv-scroll')
    if (!scroller) return
    const area = visibleArea(scroller)
    const dx = scrollDelta(cell.left, cell.right, area.left, area.right, cell.width)
    const dy = scrollDelta(cell.top, cell.bottom, area.top, area.bottom, cell.height)
    if (dx || dy) scrollViewBy(scroller, dx, dy)
  }, [inputRef, solved])

  useEffect(() => {
    if (request === handled.current) return
    handled.current = request
    if (pid != null) reveal()
  }, [request, pid, reveal])

  // The keyboard opening or closing changes the visual viewport's height: keep the cell clear of it while
  // typing. A page zoom resizes it too, but changes its scale, and must not move the view.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    let { height, scale } = vv
    const onResize = () => {
      const keyboard = vv.scale === scale && vv.height !== height
      ;({ height, scale } = vv)
      if (keyboard && document.activeElement === inputRef.current) reveal()
    }
    vv.addEventListener('resize', onResize)
    return () => vv.removeEventListener('resize', onResize)
  }, [inputRef, reveal])

  return () => setRequest((n) => n + 1)
}
