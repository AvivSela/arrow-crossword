import { useEffect, useLayoutEffect, useRef } from 'react'
import { pinchSteps } from './zoomLevels'
import { scrollViewBy } from './viewArea'

const THRESHOLD = 12 // px of finger-distance change before a two-finger touch counts as a pinch
const MIN_SCALE = 0.5
const MAX_SCALE = 2.2

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// Two-finger pinch on the grid frame changes the zoom level. While the fingers are down the frame gets a
// temporary transform for feedback; on release it is removed, the nearest level is set (`onSteps(n)`) and
// CSS lays the text out crisply. One finger is never handled here, so native scrolling and taps are intact.
// `scroller` is `.sv-scroll`; `zoom` is only watched, to restore the pinch centre after the new layout.
export function usePinchZoom(frame, scroller, { enabled, zoom, onSteps }) {
  const latest = useRef({ enabled, onSteps })
  const anchor = useRef(null)
  useLayoutEffect(() => {
    latest.current = { enabled, onSteps }
  })

  useEffect(() => {
    if (!frame) return
    const pointers = new Map()
    let start = null // { d, ratio, centre } once two fingers are down
    let pinching = false

    const reset = () => {
      frame.style.transform = ''
      frame.style.transformOrigin = ''
    }
    const centre = () => {
      const [a, b] = [...pointers.values()]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }
    const finish = (cancelled) => {
      if (!start) return
      const ratio = start.ratio
      const c = start.centre
      start = null
      if (!pinching) return
      pinching = false
      reset()
      if (cancelled) return // the browser took the gesture over: the zoom stays as it was
      const grid = frame.querySelector('.sv-grid')
      const box = grid?.getBoundingClientRect()
      if (box && latest.current.enabled) {
        // The board point under the fingers, to put back under them once the layout has changed.
        anchor.current = { fx: (c.x - box.left) / box.width, fy: (c.y - box.top) / box.height, x: c.x, y: c.y }
      }
      latest.current.onSteps(pinchSteps(ratio))
      // A level change re-renders before the next frame; if none happened, the anchor must not linger.
      requestAnimationFrame(() => {
        anchor.current = null
      })
    }
    const onMove = (e) => {
      const p = pointers.get(e.pointerId)
      if (!p) return
      // Tracked even for a lone finger, so a pinch never starts from where a finger used to be.
      p.x = e.clientX
      p.y = e.clientY
      if (!start) return
      const [a, b] = [...pointers.values()]
      const ratio = dist(a, b) / start.d
      if (!pinching && Math.abs(dist(a, b) - start.d) < THRESHOLD) return
      pinching = true
      start.ratio = ratio
      start.centre = centre()
      frame.style.transform = `scale(${Math.min(MAX_SCALE, Math.max(MIN_SCALE, ratio))})`
    }
    const onDown = (e) => {
      if (e.pointerType === 'mouse' || !latest.current.enabled) return
      if (e.target.closest?.('input')) return // never start from the hidden input
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        start = { d: dist(a, b) || 1, ratio: 1, centre: centre() }
        // The scale grows from the point between the fingers, in the frame's own (still untransformed) box.
        const box = frame.getBoundingClientRect()
        frame.style.transformOrigin = `${start.centre.x - box.left}px ${start.centre.y - box.top}px`
      }
    }
    const onEnd = (e) => {
      if (!pointers.has(e.pointerId)) return
      finish(e.type === 'pointercancel')
      pointers.delete(e.pointerId)
    }
    frame.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    return () => {
      frame.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      window.removeEventListener('pointermove', onMove)
      reset()
    }
  }, [frame])

  // After a level change caused by a pinch: scroll so the board point stays under the fingers.
  useLayoutEffect(() => {
    const a = anchor.current
    anchor.current = null
    if (!a || !frame || !scroller) return
    const box = frame.querySelector('.sv-grid')?.getBoundingClientRect()
    if (!box) return
    scrollViewBy(scroller, box.left + a.fx * box.width - a.x, box.top + a.fy * box.height - a.y, false)
  }, [zoom, frame, scroller])
}
