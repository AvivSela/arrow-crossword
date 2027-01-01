// @ts-check
import { useCallback, useState } from 'react'
import { analyzeBoard } from '../boardRender'
import { DEMO_BOARD } from './demoPuzzle'

/** @import { Letters } from '../solverView.js' */

const analysis = analyzeBoard(DEMO_BOARD)
const byId = new Map(DEMO_BOARD.placements.map((p) => [p.id, p]))
/** @type {Record<string, never>} */
const NONE = {}
const shareLetters = () => {}

// What useSolverCursor takes from a game's session, for a board that lives in this page only: letters are kept in
// state, and nothing is read, saved or sent.
export function useDemoSession() {
  const [filled, setFilled] = useState(/** @type {Letters} */ (NONE))
  // Every square the visitor has written or erased: the simulated player leaves those alone for good.
  const [touched, setTouched] = useState(/** @type {Record<string, true>} */ (NONE))

  const writeCell = useCallback((/** @type {string} */ key, /** @type {string} */ letter) => {
    setTouched((last) => (last[key] ? last : { ...last, [key]: true }))
    setFilled((last) => {
      const next = { ...last }
      if (letter) next[key] = letter
      else delete next[key]
      return next
    })
  }, [])

  return {
    board: DEMO_BOARD,
    analysis,
    byId,
    filled,
    touched,
    pencil: NONE,
    checked: NONE,
    revealedCells: NONE,
    solved: false,
    writeCell,
    shareLetters,
  }
}

/** @typedef {ReturnType<typeof useDemoSession>} DemoSession */
