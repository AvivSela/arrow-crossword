// On a phone, a focused clue field is scrolled so that the selected path's cells stay just above it, where they
// fit; where they do not, the field sits at the bottom with as much of them as there is room for. Scrolls after
// the browser's own scroll to the field, and again when the on-screen keyboard resizes the viewport.
// Returns the field's focus handler.

import { useEffect, useRef } from 'react'

const PHONE = '(max-width: 640px), (orientation: landscape) and (max-height: 500px)'
const GAP = 8

function reveal(field, cells) {
  const view = window.visualViewport
  const page = field.closest('.au-editor')
  // What the bars fixed to the screen cover (useClearOfBar.js).
  const covered = (edge) => parseFloat(page.style.getPropertyValue(`--au-clear-${edge}`)) || 0
  const top = Math.max(view.offsetTop, covered('top'))
  const bottom = Math.min(view.offsetTop + view.height, window.innerHeight - covered('bottom'))
  const box = field.getBoundingClientRect()
  const boxes = cells.map((cell) => cell.getBoundingClientRect())
  // Beside or below the field (a two-column layout), the path is not something to keep above it.
  const above = boxes.length > 0 && Math.max(...boxes.map((b) => b.bottom)) <= box.top
  // The scroll distances from `least`, which shows the field, to `most`, which still shows the whole path.
  const least = box.bottom + GAP - bottom
  const most = (above ? Math.min(...boxes.map((b) => b.top)) : box.top) - GAP - top
  const by = most >= least ? Math.min(most, Math.max(least, 0)) : least
  if (by) window.scrollBy({ top: by, behavior: 'instant' })
}

export function useFieldAbovePath(pathCells) {
  const stop = useRef(null)
  useEffect(() => () => stop.current?.(), [])

  return (field) => {
    stop.current?.()
    if (!window.matchMedia(PHONE).matches) return
    const run = () => {
      if (document.activeElement === field) reveal(field, pathCells())
    }
    const frame = requestAnimationFrame(run)
    window.visualViewport.addEventListener('resize', run)
    const end = () => {
      cancelAnimationFrame(frame)
      window.visualViewport.removeEventListener('resize', run)
      field.removeEventListener('blur', end)
    }
    field.addEventListener('blur', end)
    stop.current = end
  }
}
