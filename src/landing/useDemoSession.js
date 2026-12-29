import { useCallback, useState } from 'react'
import { analyzeBoard } from '../boardRender'
import { DEMO_BOARD } from './demoPuzzle'

const analysis = analyzeBoard(DEMO_BOARD)
const byId = new Map(DEMO_BOARD.placements.map((p) => [p.id, p]))
const NONE = {}
const shareLetters = () => {}

// What useSolverCursor takes from a game's session, for a board that lives in this page only: letters are kept in
// state, and nothing is read, saved or sent.
export function useDemoSession() {
  const [filled, setFilled] = useState(NONE)
  // Every square the visitor has written or erased: the simulated player leaves those alone for good.
  const [touched, setTouched] = useState(NONE)

  const writeCell = useCallback((key, letter) => {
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
