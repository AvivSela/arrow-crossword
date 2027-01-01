// @ts-check
// A bar docked at the bottom, below the desktop layout, while the selected clue's field is off screen. It has no live
// region: it comes and goes with scrolling. The editor keys it by the field, so what was seen is never of another.

import { useEffect, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

/**
 * @param {{
 *   barRef: import('react').Ref<HTMLDivElement>,
 *   fieldRef: import('react').RefObject<HTMLElement | null>,
 *   index: number,
 * }} props
 */
export default function ClueDock({ barRef, fieldRef, index }) {
  const { form: a } = useAuthorCopy()
  const narrow = useMediaQuery('(max-width: 1099.98px)')
  const [off, setOff] = useState(false)
  useEffect(() => {
    // A sliver of the field does not count as on screen.
    const observer = new IntersectionObserver(
      // An observer never reports an empty list.
      (entries) => setOff(/** @type {IntersectionObserverEntry} */ (entries.at(-1)).intersectionRatio < 0.5),
      { threshold: 0.5 }
    )
    observer.observe(/** @type {HTMLElement} */ (fieldRef.current))
    return () => observer.disconnect()
  }, [fieldRef])

  if (!narrow || !off) return null
  return (
    <div ref={barRef} className="au-dock">
      {/* Keeps focus where it is, so a pair half typed is not saved on the way. */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => /** @type {HTMLElement} */ (fieldRef.current).focus()}
        className={BTN_GHOST}
      >
        {a.dock(a.legend(index + 1))}
      </button>
    </div>
  )
}
