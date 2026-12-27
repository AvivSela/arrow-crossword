// A path as long as its answer is finished: it takes no more cells unless "Extend path" is on for this selection.

import { useState } from 'react'
import { answerLetters } from '../../boardRender'

export function useExtendPath(selected, sel) {
  const letters = selected ? answerLetters(selected.snapshot.answer).length : 0
  const finished = letters > 0 && selected.path.length >= letters
  const [pressedFor, setPressedFor] = useState(null) // the selection the button was pressed for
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
