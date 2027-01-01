// @ts-check
// What the ready solver page says, worked out from the session's values.

import { boardFill, isSolved } from './boardRender'

/** @typedef {import('./types.js').Placement} Placement */
/** @typedef {Record<string, string>} Letters */
/** @typedef {import('./useSessionState.js').SessionState} SessionState */

/**
 * The session once `status` is 'ready': the board and its lookups are loaded.
 * @typedef {SessionState & { [K in 'board' | 'analysis' | 'byId']: NonNullable<SessionState[K]> }} ReadySession
 */

/**
 * Why a board with a letter in every answer square is not solved. Nothing while letters have failed to save.
 * @param {{ pencilNotCounted: string, fullNotSolved: string }} s
 * @param {{ board: import('./types.js').Board, analysis: import('./types.js').Analysis, filled: Letters, pencil: Letters, solved: boolean,
 *   pendingCells: string[] }} session
 */
export function fillNotice(s, { board, analysis, filled, pencil, solved, pendingCells }) {
  const fill = !solved && !pendingCells.length && boardFill(analysis, filled, pencil)
  // Read from the letters, not `solved`: that waits for the server and would call the winning letter a mistake.
  const mistake = fill === 'full' && !isSolved(board, filled)
  const text = (fill === 'pencil' && s.pencilNotCounted) || (mistake && s.fullNotSolved)
  return { mistake, text }
}

/**
 * The cursor's square in words, or nothing without a cursor.
 * @param {{ square: (n: number, of: number, letter: string, inPencil: boolean) => string }} s
 * @param {{ active: { i: number } | null, activePlacement: Placement | null | undefined,
 *   keyAt: (p: Placement, i: number) => string }} cursor
 * @param {{ filled: Letters, pencil: Letters }} session
 */
export function squareText(s, { active, activePlacement, keyAt }, { filled, pencil }) {
  if (!active || !activePlacement) return ''
  const here = keyAt(activePlacement, active.i)
  return s.square(active.i + 1, activePlacement.path.length, filled[here] || pencil[here], !filled[here])
}

/**
 * Pencil letters a Check passed over are said on screen for a few seconds, while one of them is still in pencil.
 * @param {{ n: number, penciled: string[] } | null} result
 * @param {number} expired the `n` of the last result whose time on screen is over
 * @param {Letters} pencil
 */
export function showsCheckLine(result, expired, pencil) {
  return !!result && result.n !== expired && result.penciled.some((k) => pencil[k])
}
