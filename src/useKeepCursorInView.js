import { useEffect, useRef } from 'react'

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

  useEffect(() => {
    if (!wanted.current) return
    wanted.current = false
    const input = inputRef.current
    if (solved || !input || pid == null) return
    const cell = input.getBoundingClientRect()
    const scroller = input.closest('.sv-scroll')
    if (!scroller) return
    const box = scroller.getBoundingClientRect()
    const bar = document.querySelector('.sv-cluebar')?.getBoundingClientRect()
    const dx = scrollDelta(
      cell.left,
      cell.right,
      Math.max(box.left, 0),
      Math.min(box.right, window.innerWidth),
      cell.width
    )
    const dy = scrollDelta(cell.top, cell.bottom, Math.max(bar ? bar.bottom : 0, 0), window.innerHeight, cell.height)
    if (!dx && !dy) return
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    if (dx) scroller.scrollBy({ left: dx, behavior })
    if (dy) window.scrollBy({ top: dy, behavior })
  }, [pid, index, solved, inputRef])

  return () => {
    wanted.current = true
  }
}
