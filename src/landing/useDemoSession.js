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

  const writeCell = useCallback((key, letter) => {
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
    pencil: NONE,
    checked: NONE,
    revealedCells: NONE,
    solved: false,
    writeCell,
    shareLetters,
  }
}
