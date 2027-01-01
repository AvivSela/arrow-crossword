// @ts-check
import { useEffect, useState } from 'react'

/** @import { SessionState } from './useSessionState.js' */
/** @import { RevealScope } from './components/SolverActions.jsx' */
/** @typedef {ReturnType<typeof import('./useSolverCursor.js').useSolverCursor>} SolverCursor */
/** @typedef {ReturnType<SessionState['checkKeys']> & { n: number }} CheckResult */

// Check and Reveal on the cursor's square, word or the whole board. Letters are shared first, so that they leave
// before the mark that judges them.
/**
 * @param {Pick<SessionState, 'checkKeys' | 'revealKeys'>} session
 * @param {Pick<SolverCursor, 'share' | 'scopeKeys' | 'goToCell' | 'focusInput'>} cursor
 */
export function useCheckActions({ checkKeys, revealKeys }, cursor) {
  // The last Check's counts, for screen readers; `n` makes a repeat of the same result a new announcement.
  const [result, setResult] = useState(/** @type {CheckResult | null} */ (null))
  const [expired, setExpired] = useState(0) // the `n` of the last result whose time on screen is over

  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setExpired(result.n), 4000)
    return () => clearTimeout(timer)
  }, [result])

  // A check of the whole board takes the cursor to the first mistake, which may be off screen.
  const runCheck = (/** @type {RevealScope | 'board'} */ scope) => {
    cursor.share()
    const next = checkKeys(cursor.scopeKeys(scope))
    setResult((last) => ({ ...next, n: (last?.n ?? 0) + 1 }))
    if (scope === 'board' && next.firstWrong) cursor.goToCell(next.firstWrong)
    else cursor.focusInput()
  }

  const runReveal = (/** @type {RevealScope} */ scope) => {
    cursor.share()
    revealKeys(cursor.scopeKeys(scope))
    cursor.focusInput()
  }

  return { result, expired, runCheck, runReveal }
}

/** @typedef {ReturnType<typeof useCheckActions>} CheckActions */
