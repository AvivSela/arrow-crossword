// @ts-check
// What the bar at the top reports (SaveProblemBar.jsx), or null. It stays until a save is accepted: a retry, or
// the next keystroke, puts `status` back to 'saving', and the bar must not blink.

import { useCallback, useState } from 'react'

/** @import { Status } from './draftAutosave.js' */

/** @typedef {'conflict' | 'deleted' | 'sessionRejected' | 'retrying' | 'error'} SaveProblem */

/** @type {(status: Status, sessionRejected: boolean) => SaveProblem | null} */
function current(status, sessionRejected) {
  if (status === 'conflict' || status === 'deleted') return status
  if (sessionRejected && (status === 'saving' || status === 'retrying')) return 'sessionRejected'
  return status === 'retrying' || status === 'error' ? status : null
}

/**
 * @param {Status} status
 * @param {boolean} sessionRejected
 * @returns {[SaveProblem | null, () => void]}
 */
export function useSaveProblem(status, sessionRejected) {
  const [problem, setProblem] = useState(/** @type {SaveProblem | null} */ (null))
  const now = current(status, sessionRejected)
  if (now !== problem && (now || status === 'saved')) setProblem(now)
  // For an accepted save, which can leave `status` at 'saving' when an edit was made meanwhile.
  const accepted = useCallback(() => setProblem(null), [])
  return [problem, accepted]
}

/** @typedef {ReturnType<typeof useSaveProblem>} SaveProblemState */
