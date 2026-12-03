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

// An on-screen keyboard takes far more than this; a mobile URL bar collapsing or returning takes less.
const KEYBOARD_MIN = 120

// Like scrollDelta, but with `ifHidden` a span that is already wholly visible stays put, margin or not.
function axisDelta(start, end, min, max, margin, ifHidden) {
  if (ifHidden && !scrollDelta(start, end, min, max, 0)) return 0
  return scrollDelta(start, end, min, max, margin)
}

// Scrolls the cursor cell (the hidden input sits exactly on it) into a comfortable part of the view after
// the player's own moves. `follow()` must be called with such a move; `follow({ ifHidden: true })` (a clue
// tap) moves only when the cell is out of view. Answer-cell taps, remote updates and solved boards never
// call it, so they never move the view.
export function useKeepCursorInView(inputRef, active, solved) {
  // Each follow() is a new request, so it is used up by its own render even when the position stays put.
  const [request, setRequest] = useState({ n: 0, ifHidden: false })
  const handled = useRef(0)
  const pid = active?.pid

  // Moves the view if the cursor cell is outside the visible area. Safe to call any time.
  const reveal = useCallback(
    (ifHidden = false) => {
      const input = inputRef.current
      if (solved || !input) return
      const cell = input.getBoundingClientRect()
      const scroller = input.closest('.sv-scroll')
      if (!scroller) return
      const area = visibleArea(scroller)
      const dx = axisDelta(cell.left, cell.right, area.left, area.right, cell.width, ifHidden)
      const dy = axisDelta(cell.top, cell.bottom, area.top, area.bottom, cell.height, ifHidden)
      if (dx || dy) scrollViewBy(scroller, dx, dy)
    },
    [inputRef, solved]
  )

  useEffect(() => {
    if (request.n === handled.current) return
    handled.current = request.n
    if (pid != null) reveal(request.ifHidden)
  }, [request, pid, reveal])

  // The keyboard opening shrinks the visual viewport: keep the cell clear of it while typing. Smaller
  // changes (the URL bar), the keyboard closing and page zoom (a new scale) must not move the view.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    // The height to compare against. It only follows growth and zoom, so a keyboard that opens in several
    // small steps still adds up.
    let { height, scale } = vv
    const onResize = () => {
      const keyboard = vv.scale === scale && height - vv.height > KEYBOARD_MIN
      if (keyboard || vv.scale !== scale || vv.height > height) ({ height, scale } = vv)
      if (keyboard && document.activeElement === inputRef.current) reveal()
    }
    vv.addEventListener('resize', onResize)
    return () => vv.removeEventListener('resize', onResize)
  }, [inputRef, reveal])

  return ({ ifHidden = false } = {}) => setRequest(({ n }) => ({ n: n + 1, ifHidden }))
}
