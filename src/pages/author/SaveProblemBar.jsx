// A short line fixed to the top of the screen while a save problem's warning is scrolled out of view. The
// warning itself keeps announcing, so the bar has no live region.

import { useEffect, useState } from 'react'
import { useAuthorCopy } from './authorCopy'
import { useClearOfBar } from './useClearOfBar'
import { BTN_GHOST } from './ui'

export default function SaveProblemBar({ problem, warning }) {
  // The warning element changes with the state, so what was seen is kept with the element it was seen of.
  const [seen, setSeen] = useState(null)
  useEffect(() => {
    if (!warning) return
    const observer = new IntersectionObserver((entries) => setSeen(entries.at(-1)))
    observer.observe(warning)
    return () => observer.disconnect()
  }, [warning])

  const e = useAuthorCopy().editor
  const [bar, setBar] = useState(null)
  useClearOfBar(bar, 'top', problem)

  function show() {
    warning.scrollIntoView({ block: 'center', behavior: 'instant' })
    warning.focus({ preventScroll: true })
  }
  if (seen?.target !== warning || seen.isIntersecting) return null
  return (
    <div ref={setBar} className="au-problem">
      <span>{e.problem[problem]}</span>
      <button type="button" onClick={show} className={BTN_GHOST}>
        {e.showProblem}
      </button>
    </div>
  )
}
