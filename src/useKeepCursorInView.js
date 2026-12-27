import { useCallback, useEffect, useRef, useState } from 'react'
import { useTypingLayout } from './useTypingLayout'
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

// How far the page must scroll to bring the clue bar to the top of the view, and the bar's bottom edge then.
function barLead() {
  const el = document.querySelector('.sv-cluebar')
  if (!el) return null
  const bar = el.getBoundingClientRect()
  // Where the sticky bar sits once stuck: its `top` in solver.css.
  const top = (window.visualViewport?.offsetTop ?? 0) + (parseFloat(getComputedStyle(el).top) || 0)
  return bar.top > top ? { up: bar.top - top, barBottom: top + bar.height } : null
}

// Like scrollDelta, but with `ifHidden` a span that is already wholly visible stays put, margin or not.
function axisDelta(start, end, min, max, margin, ifHidden) {
  if (ifHidden && !scrollDelta(start, end, min, max, 0)) return 0
  return scrollDelta(start, end, min, max, margin)
}

// Which axes show the rect wholly, give or take a pixel of rounding.
export function axesShown(rect, area) {
  return {
    x: !scrollDelta(rect.left, rect.right, area.left - 1, area.right + 1, 0),
    y: !scrollDelta(rect.top, rect.bottom, area.top - 1, area.bottom + 1, 0),
  }
}

// Moves the view if `rect`, inside `scroller`, is outside the visible `area`, with about its own size to spare.
// With `lead`, the page first scrolls the clue bar to the top, and further only if the rect is still hidden.
export function revealRect(
  scroller,
  rect,
  area,
  { ifHidden = false, smooth = true, vertical = true, lead = false } = {}
) {
  const dx = axisDelta(rect.left, rect.right, area.left, area.right, rect.width, ifHidden)
  const { up, barBottom } = (lead && barLead()) || { up: 0, barBottom: area.top }
  const [top, bottom] = [rect.top - up, rect.bottom - up]
  const dy = vertical ? up + axisDelta(top, bottom, barBottom, area.bottom, rect.height, ifHidden || up > 0) : 0
  if (dx || dy) scrollViewBy(scroller, dx, dy, smooth)
}

// A zoom level or a turned phone lays the board out again: a cell that was wholly visible stays visible.
// One that was only visible sideways (scrolled past, or the board mostly below the screen) is kept sideways, with no page scroll.
// Returns `keepThroughZoom`, to call before the level changes. Pinch has its own anchor (usePinchZoom),
// and pinch zoom, the URL bar and the keyboard leave the layout width alone, so none of them move the view.
function useKeepThroughLayout(measureSeen, reveal) {
  const seen = useRef(null) // { x, y } visible at the last look; a resize arrives after the layout has changed
  const width = useRef(document.documentElement.clientWidth)
  const frame = useRef(0) // the pending reveal

  const look = useCallback(() => {
    if (!frame.current && document.documentElement.clientWidth === width.current) seen.current = measureSeen()
  }, [measureSeen])

  // Two frames: the overview map comes or goes a frame after the layout, and changes the clue bar's height.
  // Instant, so a second tap finds the cell already there.
  const revealSettled = useCallback(
    ({ x, y }) => {
      cancelAnimationFrame(frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = requestAnimationFrame(() => {
          frame.current = 0
          reveal({ ifHidden: true, smooth: false, vertical: x && y })
          look()
        })
      })
    },
    [reveal, look]
  )

  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  useEffect(() => look()) // the cursor may have moved

  useEffect(() => {
    const onResize = () => {
      const next = document.documentElement.clientWidth
      if (next === width.current) return look()
      width.current = next
      if (seen.current?.x) revealSettled(seen.current)
    }
    // A scrollbar coming or going changes the width with no resize event. A turned phone still reads as a
    // change above: resize events are delivered before observers.
    const observer = new ResizeObserver(() => {
      width.current = document.documentElement.clientWidth
      look()
    })
    observer.observe(document.documentElement)
    window.addEventListener('scroll', look, { capture: true, passive: true }) // capture: the grid's own too
    window.addEventListener('resize', onResize)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', look, { capture: true })
      window.removeEventListener('resize', onResize)
    }
  }, [look, revealSettled])

  return () => {
    if (frame.current) return // a second tap: the pending reveal already covers it
    const now = measureSeen()
    if (now?.x) revealSettled(now)
  }
}

// Scrolls the cursor cell (the hidden input sits exactly on it) into a comfortable part of the view after
// the player's own moves. `follow()` must be called with such a move; `follow({ ifHidden: true })` (a clue
// tap) moves only when the cell is out of view. Answer-cell taps, remote updates and solved boards never
// call it, so they never move the view. Zoom and rotation only keep a visible cell visible (above).
export function useKeepCursorInView(inputRef, active, solved) {
  // Each follow() is a new request, so it is used up by its own render even when the position stays put.
  const [request, setRequest] = useState({ n: 0, ifHidden: false })
  const handled = useRef(0)
  const pid = active?.pid

  // The cursor cell and the part of the screen the player can see; null on a solved board.
  const measure = useCallback(() => {
    const input = inputRef.current
    const scroller = input?.closest('.sv-scroll')
    if (solved || !scroller) return null
    return { cell: input.getBoundingClientRect(), area: visibleArea(scroller), scroller }
  }, [inputRef, solved])

  // Moves the view if the cursor cell is outside the visible area (`revealRect`). Safe to call any time.
  const reveal = useCallback(
    (options) => {
      const view = measure()
      if (view) revealRect(view.scroller, view.cell, view.area, options)
    },
    [measure]
  )

  const measureSeen = useCallback(() => {
    const view = pid != null && measure()
    return view ? axesShown(view.cell, view.area) : null
  }, [measure, pid])

  useEffect(() => {
    if (request.n === handled.current) return
    handled.current = request.n
    if (pid != null) reveal({ ifHidden: request.ifHidden })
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

  // The page makes room for the grid while the player types on a phone. Two frames: the clue bar has shrunk by then.
  const typing = useTypingLayout(inputRef, solved)
  const wasTyping = useRef(typing)
  useEffect(() => {
    // A keyboard that shrinks from tight gives room back: the view stays where the player put it.
    const loosened = wasTyping.current === 'tight' && typing === 'typing'
    wasTyping.current = typing
    if (!typing || loosened) return
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => reveal({ lead: true }))
    })
    return () => cancelAnimationFrame(frame)
  }, [typing, reveal])

  const keepThroughZoom = useKeepThroughLayout(measureSeen, reveal)
  const follow = ({ ifHidden = false } = {}) => setRequest(({ n }) => ({ n: n + 1, ifHidden }))
  return { follow, keepThroughZoom, typing }
}
