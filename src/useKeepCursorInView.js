import { useCallback, useEffect, useRef } from 'react'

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
  const wanted = useRef(false)
  const pid = active?.pid
  const index = active?.i

  // Moves the view if the cursor cell is outside the visible area. Safe to call any time.
  const reveal = useCallback(() => {
    const input = inputRef.current
    if (solved || !input) return
    const cell = input.getBoundingClientRect()
    const scroller = input.closest('.sv-scroll')
    if (!scroller) return
    const box = scroller.getBoundingClientRect()
    const bar = document.querySelector('.sv-cluebar')?.getBoundingClientRect()
    // Visible bottom: with an overlaid keyboard (iOS) the visual viewport is shorter than the window.
    // Its offsetTop is added because cell rects are relative to the layout viewport.
    const vv = window.visualViewport
    const top = Math.max(bar ? bar.bottom : 0, vv ? vv.offsetTop : 0, 0)
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight
    const dx = scrollDelta(
      cell.left,
      cell.right,
      Math.max(box.left, 0),
      Math.min(box.right, window.innerWidth),
      cell.width
    )
    const dy = scrollDelta(cell.top, cell.bottom, top, bottom, cell.height)
    if (!dx && !dy) return
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    if (dx) scroller.scrollBy({ left: dx, behavior })
    if (dy) window.scrollBy({ top: dy, behavior })
  }, [inputRef, solved])

  useEffect(() => {
    if (!wanted.current) return
    wanted.current = false
    if (pid != null) reveal()
  }, [pid, index, reveal])

  // The keyboard opening or closing resizes the visual viewport: keep the cell clear of it while typing.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const onResize = () => {
      if (document.activeElement === inputRef.current) reveal()
    }
    vv.addEventListener('resize', onResize)
    return () => vv.removeEventListener('resize', onResize)
  }, [inputRef, reveal])

  return () => {
    wanted.current = true
  }
}
