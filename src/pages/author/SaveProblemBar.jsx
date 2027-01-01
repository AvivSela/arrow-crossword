// @ts-check
// A short line fixed to the top of the screen while a save problem's warning is scrolled out of view. The
// warning itself keeps announcing, so the bar has no live region.

import { useEffect, useState } from 'react'
import { useAuthorCopy } from './authorCopy'
import { useClearOfBar } from './useClearOfBar'
import { BTN_GHOST } from './ui'

/** @import { SaveProblem } from './useSaveProblem' */

/** @param {{ problem: SaveProblem, warning: HTMLElement | null }} props */
export default function SaveProblemBar({ problem, warning }) {
  // The warning element changes with the state, so what was seen is kept with the element it was seen of.
  const [seen, setSeen] = useState(/** @type {IntersectionObserverEntry | null} */ (null))
  useEffect(() => {
    if (!warning) return
    // An observer never reports an empty list.
    const observer = new IntersectionObserver((entries) =>
      setSeen(/** @type {IntersectionObserverEntry} */ (entries.at(-1)))
    )
    observer.observe(warning)
    return () => observer.disconnect()
  }, [warning])

  const e = useAuthorCopy().editor
  const [bar, setBar] = useState(/** @type {HTMLDivElement | null} */ (null))
  useClearOfBar(bar, 'top', problem)

  function show() {
    ;/** @type {HTMLElement} */ (warning).scrollIntoView({ block: 'center', behavior: 'instant' })
    ;/** @type {HTMLElement} */ (warning).focus({ preventScroll: true })
  }
  if (seen?.target !== warning || /** @type {IntersectionObserverEntry} */ (seen).isIntersecting) return null
  return (
    <div ref={setBar} className="au-problem">
      <span>{e.problem[problem]}</span>
      <button type="button" onClick={show} className={BTN_GHOST}>
        {e.showProblem}
      </button>
    </div>
  )
}
