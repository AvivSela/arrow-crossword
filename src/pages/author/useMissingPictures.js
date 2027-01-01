// @ts-check
// Which of the draft's pictures have no file (ADR 0060). Each name is asked about once: a file is never replaced,
// so a new picture has a new name.

import { useEffect, useMemo, useRef, useState } from 'react'
import { isImageMissing } from '../../boardImages'

// `checking` is true while an answer is awaited.
/** @param {import('../../types.js').Placement[]} placements */
export function useMissingPictures(placements) {
  const names = useMemo(
    () => [...new Set(placements.map((p) => p.snapshot?.image).filter((src) => typeof src === 'string'))],
    [placements]
  )
  const [answers, setAnswers] = useState(() => /** @type {Map<string, boolean>} */ (new Map())) // name -> missing
  const asked = useRef(/** @type {Set<string>} */ (new Set()))

  useEffect(() => {
    for (const src of names) {
      if (asked.current.has(src)) continue
      asked.current.add(src)
      isImageMissing(src).then((gone) => setAnswers((known) => new Map(known).set(src, gone)))
    }
  }, [names])

  const missing = useMemo(() => new Set(names.filter((src) => answers.get(src))), [names, answers])
  return { missing, checking: names.some((src) => !answers.has(src)) }
}

/** @typedef {ReturnType<typeof useMissingPictures>} MissingPictures */
