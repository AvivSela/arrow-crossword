import { useEffect, useRef } from 'react'
import { axesShown, revealRect } from './useKeepCursorInView'
import { visibleArea } from './viewArea'

// Unused rows or columns can leave the first view of a board with nothing but empty squares. Once per visit,
// when the grid (`scroller`) appears: unless a clue is wholly in view, or the page is already scrolled, the
// first clue (top row, then rightmost) is brought into view. It is not selected.
export function useOpenOnClue(scroller) {
  const done = useRef(false)

  useEffect(() => {
    if (!scroller || done.current) return
    const open = () => {
      done.current = true
      if (window.scrollY > 0) return
      const area = visibleArea(scroller)
      const clues = [...scroller.querySelectorAll('.sv-cell--clue, .sv-picture')]
      const shown = (el) => axesShown(el.getBoundingClientRect(), area)
      if (!clues.length || clues.some((el) => shown(el).x && shown(el).y)) return
      const first = clues[0].getBoundingClientRect()
      // The page moves only for a clue that is hidden above or below.
      revealRect(scroller, first, area, { ifHidden: true, smooth: false, lead: !axesShown(first, area).y })
    }
    // Two frames: the overview map comes a frame after the grid, and changes the clue bar's height.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(open)
    })
    return () => cancelAnimationFrame(frame)
  }, [scroller])
}
