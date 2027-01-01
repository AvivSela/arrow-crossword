// @ts-check
import { useCallback, useEffect, useState } from 'react'
import { jumpDelta, visibleFraction } from './overviewMath'
import { scrollViewBy, visibleArea } from './viewArea'

/** @typedef {NonNullable<ReturnType<typeof visibleFraction>>} Viewport */

/** @typedef {(fx: number, fy: number, smooth?: boolean) => void} Jump */

const same = (/** @type {Viewport | null} */ a, /** @type {Viewport | null} */ b) =>
  a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)

// Which part of the grid the player can see, as fractions, plus a `jump` that scrolls the view to a board
// point. `scroller` is the `.sv-scroll` element. Reads only; never touches the cursor.
/** @param {Element} scroller @returns {{ viewport: Viewport | null, jump: Jump }} */
export function useGridViewport(scroller) {
  const [viewport, setViewport] = useState(/** @type {Viewport | null} */ (null))

  useEffect(() => {
    const grid = scroller.querySelector('.sv-grid')
    if (!grid) return
    let frame = 0
    const measure = () => {
      frame = 0
      const next = visibleFraction(grid.getBoundingClientRect(), visibleArea(scroller))
      setViewport((v) => (same(v, next) ? v : next))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    schedule()
    scroller.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    // An overlaid keyboard or a pinch-pan changes the visible area without any of the events above.
    const vv = window.visualViewport
    vv?.addEventListener('resize', schedule)
    vv?.addEventListener('scroll', schedule)
    const observer = new ResizeObserver(schedule)
    observer.observe(grid)
    // The clue bar bounds the visible top; a page that changes height may have moved the grid.
    for (const el of [scroller.closest('.sv-page'), document.querySelector('.sv-cluebar')]) {
      if (el) observer.observe(el)
    }
    return () => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', schedule)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      vv?.removeEventListener('resize', schedule)
      vv?.removeEventListener('scroll', schedule)
      observer.disconnect()
    }
  }, [scroller])

  const jump = useCallback(
    /** @type {Jump} */
    (fx, fy, smooth = true) => {
      // Only the map calls this, and it is drawn from a measured grid.
      const g = /** @type {Element} */ (scroller.querySelector('.sv-grid')).getBoundingClientRect()
      const v = visibleArea(scroller)
      const dx = jumpDelta(fx, g.left, g.width, v.left, v.right)
      const dy = jumpDelta(fy, g.top, g.height, v.top, v.bottom)
      scrollViewBy(scroller, Math.abs(dx) >= 1 ? dx : 0, Math.abs(dy) >= 1 ? dy : 0, smooth)
    },
    [scroller]
  )

  return { viewport, jump }
}
