// What the bar at the top reports (SaveProblemBar.jsx), or null. It stays until a save is accepted: a retry, or
// the next keystroke, puts `status` back to 'saving', and the bar must not blink.

import { useCallback, useState } from 'react'

function current(status, sessionRejected) {
  if (status === 'conflict' || status === 'deleted') return status
  if (sessionRejected && (status === 'saving' || status === 'retrying')) return 'sessionRejected'
  return status === 'retrying' || status === 'error' ? status : null
}

export function useSaveProblem(status, sessionRejected) {
  const [problem, setProblem] = useState(null)
  const now = current(status, sessionRejected)
  if (now !== problem && (now || status === 'saved')) setProblem(now)
  // For an accepted save, which can leave `status` at 'saving' when an edit was made meanwhile.
  const accepted = useCallback(() => setProblem(null), [])
  return [problem, accepted]
}
