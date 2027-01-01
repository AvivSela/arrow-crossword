// @ts-check
// A path as long as its answer is finished: it takes no more cells unless "Extend path" is on for this selection.

import { useState } from 'react'
import { answerLetters } from '../../boardRender'

/**
 * @param {import('../../types.js').Placement | null | undefined} selected
 * @param {number | null} sel
 */
export function useExtendPath(selected, sel) {
  const letters = selected ? answerLetters(selected.snapshot.answer).length : 0
  const finished = letters > 0 && /** @type {import('../../types.js').Placement} */ (selected).path.length >= letters
  const [pressedFor, setPressedFor] = useState(/** @type {number | null} */ (null)) // the selection the button was pressed for
  if (pressedFor != null && pressedFor !== sel) setPressedFor(null)
  const extending = pressedFor != null && pressedFor === sel
  return {
    finished,
    extending,
    closed: finished && !extending,
    toggle: () => setPressedFor(extending ? null : sel),
    reset: () => setPressedFor(null),
  }
}

/** @typedef {ReturnType<typeof useExtendPath>} ExtendPath */
