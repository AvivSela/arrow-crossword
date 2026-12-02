import { useCallback, useEffect, useState } from 'react'
import { jumpDelta, overflows, visibleFraction } from './overviewMath'

// Which part of the grid the player can see, as fractions, plus a `jump` that scrolls the view to a board
// point. `scroller` is the `.sv-scroll` element (state, so the effect re-runs once it exists).
// Rect maths and scrollBy deltas only, so it is the same in RTL. Reads only; never touches the cursor.
export function useGridViewport(scroller, enabled) {
  const [state, setState] = useState({ viewport: null, overflowing: false })

  const measure = useCallback(() => {
    const grid = scroller?.querySelector('.sv-grid')
    if (!grid) return
    const box = scroller.getBoundingClientRect()
    const bar = document.querySelector('.sv-cluebar')?.getBoundingClientRect()
    const vis = {
      left: Math.max(box.left, 0),
      right: Math.min(box.right, window.innerWidth),
      top: Math.max(bar ? bar.bottom : 0, 0),
      bottom: window.innerHeight,
    }
    const viewport = visibleFraction(grid.getBoundingClientRect(), vis)
    const next = { viewport, overflowing: overflows(viewport) }
    setState((s) =>
      s.overflowing === next.overflowing &&
      s.viewport?.x === viewport?.x &&
      s.viewport?.y === viewport?.y &&
      s.viewport?.w === viewport?.w &&
      s.viewport?.h === viewport?.h
        ? s
        : next
    )
  }, [scroller])

  useEffect(() => {
    if (!scroller || !enabled) return
    let frame = 0
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0
          measure()
        })
      }
    }
    schedule()
    scroller.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    const grid = scroller.querySelector('.sv-grid')
    const observer = grid ? new ResizeObserver(schedule) : null
    observer?.observe(grid)
    return () => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', schedule)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
    }
  }, [scroller, enabled, measure])

  const jump = useCallback(
    (fx, fy, smooth = true) => {
      const grid = scroller?.querySelector('.sv-grid')
      if (!grid) return
      const g = grid.getBoundingClientRect()
      const box = scroller.getBoundingClientRect()
      const bar = document.querySelector('.sv-cluebar')?.getBoundingClientRect()
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const behavior = smooth && !reduce ? 'smooth' : 'auto'
      const dx = jumpDelta(fx, g.left, g.width, Math.max(box.left, 0), Math.min(box.right, window.innerWidth))
      const dy = jumpDelta(fy, g.top, g.height, Math.max(bar ? bar.bottom : 0, 0), window.innerHeight)
      if (Math.abs(dx) >= 1) scroller.scrollBy({ left: dx, behavior })
      if (Math.abs(dy) >= 1) window.scrollBy({ top: dy, behavior })
    },
    [scroller]
  )

  return { ...state, jump }
}
