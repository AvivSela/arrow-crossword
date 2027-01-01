// @ts-check
// The full text of a clue cell's clue, or both of them, for a cell too small to show it. It is fixed to the screen
// beside its cell, outside the grid's scroll box. Hidden from screen readers: the cell's name already holds the text.

import { useEffect, useLayoutEffect, useRef } from 'react'

/** @import { CluePeekState, Peek } from './useCluePeek' */

// Distance kept from the screen's edges.
const EDGE = 8

/**
 * @param {Pick<Peek, 'cell' | 'by'> & CluePeekState['popupProps'] & { texts: string[], onClose: () => void }} props
 */
export function CluePeek({ cell, by, texts, onClose, ...pointerProps }) {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null))

  const place = () => {
    const to = cell.getBoundingClientRect()
    const { offsetWidth: width, offsetHeight: height } = /** @type {HTMLDivElement} */ (box.current)
    const room = cell.ownerDocument.documentElement.clientWidth - width - EDGE
    const above = to.top - height
    ;/** @type {HTMLDivElement} */ (box.current).style.left =
      `${Math.max(EDGE, Math.min(room, to.left + (to.width - width) / 2))}px`
    ;/** @type {HTMLDivElement} */ (box.current).style.top = `${above >= EDGE ? above : to.bottom}px`
  }
  // After every render: the text or the cell's size may have changed.
  useLayoutEffect(place)

  useEffect(() => {
    // A scroll closes a popup that the mouse opened. The keyboard's moves with its cell, as moving to a cell is
    // itself what scrolls it into view.
    const onScroll = (/** @type {Event} */ e) => {
      if (e.target === box.current) return
      if (by === 'hover') onClose()
      else place()
    }
    const onKeyDown = (/** @type {KeyboardEvent} */ e) => {
      if (e.key !== 'Escape') return
      // Used up here, so that the clue form does not also act on it.
      e.preventDefault()
      onClose()
    }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', place)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', place)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  })

  return (
    <div ref={box} className="au-peek" dir="rtl" aria-hidden="true" {...pointerProps}>
      {texts.map((text, i) => (
        <p key={i}>{text}</p>
      ))}
    </div>
  )
}
